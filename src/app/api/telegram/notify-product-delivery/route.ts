import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { notifyOwnerNewOrder, getPaymentMethodLabel } from '@/lib/notify-owner';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type AccountDetails = {
  email: string;
  password: string;
  notes?: string | null;
};

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

const nowIso = (): string => new Date().toISOString();

export async function POST(request: NextRequest) {
  try {
    const {
      telegram_user_id,
      order_id,
      product_id,
      variant_id,
      product_name,
      quantity,
      total_amount,
      account_details,
      account_details_list
    } = await request.json();

    logger.dev('[ProductDelivery] Sending notification for order:', order_id);
    logger.dev('[ProductDelivery] Received parameters:', {
      telegram_user_id,
      order_id,
      product_id,
      variant_id,
      product_name,
      quantity,
      total_amount,
      has_product_id: !!product_id,
      has_variant_id: !!variant_id,
      account_details_list_count: account_details_list?.length || 0,
      has_account_details: !!account_details
    });

    if (!telegram_user_id) {
      return NextResponse.json({ success: false, error: 'Missing telegram_user_id' }, { status: 400 });
    }

    let order = null;
    let finalAccountDetailsList: AccountDetails[] = account_details_list || (account_details ? [account_details] : []);

    logger.dev('[ProductDelivery] Initial account list:', {
      from_request: finalAccountDetailsList.length,
      has_account_details_list: !!account_details_list,
      has_account_details: !!account_details
    });

    const supabase = createServiceRoleSupabase();
    const orderMetadataCache = new Map<string, JsonObject>();

    const getOrderMetadata = async (orderId: string, forceRefresh = false): Promise<JsonObject> => {
      if (!forceRefresh && orderMetadataCache.has(orderId)) {
        return orderMetadataCache.get(orderId) || {};
      }

      const { data } = await supabase.from('orders').select('metadata').eq('id', orderId).single();
      const metadata = toObject(data?.metadata);
      orderMetadataCache.set(orderId, metadata);
      return metadata;
    };

    const setOrderMetadata = (orderId: string, metadata: JsonObject): void => {
      orderMetadataCache.set(orderId, metadata);
    };

    logger.dev('[ProductDelivery] Created Supabase client with service role');

    if (order_id) {
      logger.dev('[ProductDelivery] Looking up order:', order_id);

      const { data: orderData, error: orderError } = await supabase.from('orders').select('*').eq('id', order_id).single();

      logger.dev('[ProductDelivery] Order query result:', { orderData, orderError });

      if (orderError || !orderData) {
        logger.error(' [ProductDelivery] Order not found:', { order_id, orderError });
        return NextResponse.json({ success: false, error: 'Order not found', details: `No order found with id: ${order_id}` }, { status: 404 });
      }

      logger.dev('[ProductDelivery] Validating order ownership...');

      if (String(orderData.telegram_user_id) !== String(telegram_user_id)) {
        logger.error(' [ProductDelivery] SECURITY VIOLATION: Order does not belong to telegram user!', {
          order_id,
          order_telegram_user_id: orderData.telegram_user_id,
          request_telegram_user_id: telegram_user_id
        });
        return NextResponse.json({ success: false, error: 'Unauthorized: Order does not belong to this user' }, { status: 403 });
      }

      logger.dev('[ProductDelivery] Order ownership validated');

      const orderMetadata = toObject(orderData.metadata);
      setOrderMetadata(String(order_id), orderMetadata);
      if (orderMetadata?.notification_sent === true) {
        logger.dev(' [ProductDelivery] Notification already sent for order, skipping:', order_id);
        return NextResponse.json({
          success: true,
          message: 'Notification already sent',
          order_id: order_id,
          skipped: true
        });
      }

      const { data: claimedOrder, error: claimError } = await supabase
        .from('orders')
        .update({
          metadata: {
            ...(orderMetadata || {}),
            notification_sent: true,
            notification_claimed_at: nowIso(),
            notification_claimed_by: 'notify-product-delivery'
          },
          updated_at: nowIso()
        })
        .eq('id', order_id)
        .not('metadata->>notification_sent', 'eq', 'true')
        .select('id')
        .maybeSingle();

      if (claimError) {
        logger.warn(' [ProductDelivery] Claim update error (proceeding with caution):', claimError);
      } else if (!claimedOrder) {
        logger.dev(' [ProductDelivery] Notification already claimed by another process, skipping:', order_id);
        return NextResponse.json({
          success: true,
          message: 'Notification already claimed by another process',
          order_id: order_id,
          skipped: true
        });
      } else {
        logger.dev(' [ProductDelivery] Notification claim acquired for order:', order_id);
      }

      logger.dev('[ProductDelivery] Order found, getting product details');

      let productData = null;
      if (orderData.product_id) {
        const { data: product, error: productError } = await supabase.from('products').select('*').eq('id', orderData.product_id).single();

        if (!productError && product) {
          productData = product;
          logger.dev('[ProductDelivery] Product found:', product.name);
        } else {
          logger.dev(' [ProductDelivery] Product not found:', productError);
        }
      }

      let customerData = null;
      if (orderData.customer_id) {
        const { data: customer, error: customerError } = await supabase.from('customers').select('telegram_id, first_name').eq('id', orderData.customer_id).single();

        if (!customerError && customer) {
          customerData = customer;
          logger.dev('[ProductDelivery] Customer found');
        } else {
          logger.dev(' [ProductDelivery] Customer not found:', customerError);
        }
      }

      let variantData = null;
      const orderVariantId = orderData.metadata?.variant_id || orderData.variant_id || variant_id;
      logger.dev('[ProductDelivery] Variant ID lookup:', {
        from_metadata: orderData.metadata?.variant_id,
        from_column: orderData.variant_id,
        from_request: variant_id,
        resolved: orderVariantId
      });
      if (orderVariantId) {
        const { data: variant, error: variantError } = await supabase.from('product_variants').select('id, name, description, metadata').eq('id', orderVariantId).single();

        if (!variantError && variant) {
          variantData = variant;
          logger.dev('[ProductDelivery] Variant found:', variant.name, 'metadata:', JSON.stringify(variant.metadata));
        } else {
          logger.dev(' [ProductDelivery] Variant not found:', variantError);
        }
      }

      order = {
        ...orderData,
        products: productData,
        customers: customerData,
        variant: variantData
      };

      const isDigitalProduct = order.products?.product_type === 'digital' || orderData.product_type === 'digital';

      if (finalAccountDetailsList.length === 0 && isDigitalProduct) {
        logger.dev('[ProductDelivery] Looking for assigned accounts for order:', order_id);

        const { data: productAccounts, error: accountError } = await supabase.from('product_accounts').select('id, email, password, notes').eq('order_id', order_id).eq('status', 'used');

        logger.dev('[ProductDelivery] Account query result:', {
          found: productAccounts?.length || 0,
          error: accountError
        });

        if (!accountError && productAccounts && productAccounts.length > 0) {
          finalAccountDetailsList = productAccounts.map(acc => ({
            email: acc.email,
            password: acc.password,
            notes: acc.notes || null
          }));
          logger.dev(`[ProductDelivery] Found ${finalAccountDetailsList.length} accounts assigned to order`);
        } else {
          logger.error(' [ProductDelivery] No accounts assigned to this order yet:', { order_id, error: accountError });
        }
      }
    }

    let botToken = null;
    let botTokenSource = 'NONE';

    const storeId = order?.store_id || order?.products?.store_id;

    logger.dev('[ProductDelivery] === BOT TOKEN SELECTION DEBUG START ===');
    logger.dev('[ProductDelivery] Order details:', {
      order_id: order_id,
      has_order: !!order,
      order_store_id: order?.store_id,
      product_store_id: order?.products?.store_id,
      resolved_store_id: storeId
    });

    if (storeId) {
      logger.dev('[ProductDelivery] Looking for store bot token for store:', storeId);

      const { data: storeWithBot, error: storeError } = await supabase
        .from('stores')
        .select(
          `
          id,
          name,
          bot_id,
          bots!inner (
            id,
            telegram_token
          )
        `
        )
        .eq('id', storeId)
        .single();

      logger.dev('[ProductDelivery] Store query result:', { storeWithBot, storeError });

      const storeWithBotObj = toObject(storeWithBot);
      const botsObj = toObject(storeWithBotObj.bots);
      if (!storeError && typeof botsObj.telegram_token === 'string') {
        botToken = botsObj.telegram_token;
        botTokenSource = `STORE_BOT (${storeId})`;
        logger.dev('[ProductDelivery] Found store-specific bot token for store:', storeId);
        logger.dev('[ProductDelivery] Bot Token Source:', botTokenSource);
        logger.dev('[ProductDelivery] Bot Token Preview:', botToken ? `${botToken.substring(0, 10)}...${botToken.substring(-10)}` : 'NULL');
      } else {
        logger.error(' [ProductDelivery] Store or bot not found for store:', storeId, storeError);
        logger.dev(' [ProductDelivery] Store details:', {
          storeId,
          store: storeWithBot,
          error: storeError
        });
      }
    } else {
      logger.error(' [ProductDelivery] No store_id found in order - cannot determine bot owner');
    }

    if (!botToken && process.env.TELEGRAM_BOT_TOKEN) {
      botToken = process.env.TELEGRAM_BOT_TOKEN;
      botTokenSource = 'ENV_DEFAULT (NOT RECOMMENDED)';
      logger.dev(' [ProductDelivery] Using DEFAULT bot token (NOT recommended for multi-store)');
      logger.dev('[ProductDelivery] Bot Token Source:', botTokenSource);
      logger.dev('[ProductDelivery] Bot Token Preview:', botToken ? `${botToken.substring(0, 10)}...${botToken.substring(-10)}` : 'NULL');
    }

    logger.dev('[ProductDelivery] === BOT TOKEN SELECTION DEBUG END ===');
    logger.dev('[ProductDelivery] FINAL BOT CONFIG:', {
      source: botTokenSource,
      token_preview: botToken ? `${botToken.substring(0, 10)}...${botToken.substring(-10)}` : 'NULL'
    });

    if (!botToken) {
      logger.error(' [ProductDelivery] No bot token available - order must be associated with a store that has a bot');
      return NextResponse.json({ success: false, error: 'Bot configuration error - order has no store or store has no bot assigned' }, { status: 404 });
    }

    let resolvedProductName = product_name;
    if (!resolvedProductName && order) {
      const { data: orderItems } = await supabase
        .from('order_items')
        .select(
          `
          products (
            name
          )
        `
        )
        .eq('order_id', order.id)
        .limit(1)
        .single();

      const orderItemsObj = toObject(orderItems);
      const productFromItem = toObject(orderItemsObj.products);
      resolvedProductName = (typeof productFromItem.name === 'string' ? productFromItem.name : undefined) || 'Unknown Product';
      logger.dev('[ProductDelivery] Resolved product name:', resolvedProductName);
    }

    let finalProductName = resolvedProductName || 'Unknown Product';

    if (order?.variant?.name) {
      finalProductName = `${finalProductName} - ${order.variant.name}`;
      logger.dev('[ProductDelivery] Added variant name to product:', finalProductName);
    }

    const finalQuantity = quantity || order?.quantity || 1;
    const finalTotalAmount = total_amount || order?.total_amount || 0;
    const finalOrderId = order_id || order?.id || 'Unknown';

    let variantNotes: string | null = null;
    try {
      let variantMetadata = order?.variant?.metadata;

      if (typeof variantMetadata === 'string') {
        variantMetadata = JSON.parse(variantMetadata);
      }

      variantNotes = variantMetadata?.telegram_note || variantMetadata?.notes || null;
    } catch (e) {
      logger.warn('[ProductDelivery] Failed to parse variant metadata:', e);
    }

    const customerFee = order?.metadata?.customer_fee || 0;

    logger.dev('[ProductDelivery] Variant Notes Check:', {
      has_variant: !!order?.variant,
      variant_id: order?.variant?.id,
      has_metadata: !!order?.variant?.metadata,
      metadata_type: typeof order?.variant?.metadata,
      notes: variantNotes,
      full_variant_metadata: order?.variant?.metadata
    });

    logger.dev('[ProductDelivery] Notification data:', {
      order_id: finalOrderId,
      product_name: finalProductName,
      quantity: finalQuantity,
      total_amount: finalTotalAmount,
      accounts_count: finalAccountDetailsList.length
    });

    logger.dev('[ProductDelivery] Sending product delivery message to user:', telegram_user_id, 'with', finalAccountDetailsList.length, 'accounts');

    const shouldSendFile = finalAccountDetailsList.length > 5;

    const currentDate = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    let message = `<blockquote>PEMBELIAN BERHASIL\n</blockquote>`;
    message += `\n<b>Order ID:</b> ${finalOrderId}\n`;
    message += `<b>Produk:</b> ${finalProductName}\n`;
    message += `<b>Jumlah:</b> x${finalQuantity}\n\n`;
    if (customerFee > 0) {
      const baseAmount = finalTotalAmount;
      const totalPaid = finalTotalAmount + customerFee;
      message += `<b>Harga:</b> Rp. ${baseAmount.toLocaleString('id-ID')}\n`;
      message += `<b>Biaya Admin:</b> Rp ${customerFee.toLocaleString('id-ID')}\n`;
      message += `<b>Total:</b> Rp. ${totalPaid.toLocaleString('id-ID')}\n`;
    } else {
      message += `<b>Total:</b> Rp. ${finalTotalAmount.toLocaleString('id-ID')}\n`;
    }
    message += `<b>Date:</b> ${currentDate}\n`;

    if (finalAccountDetailsList.length > 0 && !shouldSendFile) {
      message += `\n〔 PRODUCT DETAIL 〕\n\n`;
      finalAccountDetailsList.forEach((account) => {
        if (account.password) {
          message += `<code>Email: ${account.email} - Password: ${account.password}</code>\n`;
        } else {
          message += `<code>${account.email}</code>\n`;
        }
      });
    }

    message += `\n<blockquote>Terimakasih telah berbelanja</blockquote>`;

    if (shouldSendFile && finalAccountDetailsList.length > 0) {
      try {
        logger.dev('[ProductDelivery] Preparing .txt file with', finalAccountDetailsList.length, 'accounts');

        let fileContent = `=== DETAIL AKUN - ORDER ${finalOrderId} ===\n`;
        fileContent += `Produk: ${finalProductName}\n`;
        fileContent += `Jumlah: ${finalQuantity} akun\n`;
        if (customerFee > 0) {
          fileContent += `Harga: Rp. ${finalTotalAmount.toLocaleString('id-ID')}\n`;
          fileContent += `Biaya Admin: Rp. ${customerFee.toLocaleString('id-ID')}\n`;
          fileContent += `Total: Rp. ${(finalTotalAmount + customerFee).toLocaleString('id-ID')}\n`;
        } else {
          fileContent += `Total: Rp. ${finalTotalAmount.toLocaleString('id-ID')}\n`;
        }
        fileContent += `Tanggal: ${new Date().toLocaleString('id-ID')}\n`;
        if (variantNotes) {
          fileContent += `Info: ${variantNotes}\n`;
        }
        fileContent += `\n`;

        finalAccountDetailsList.forEach((account) => {
          if (account.password) {
            fileContent += `Email: ${account.email} - Password: ${account.password}\n`;
          } else {
            fileContent += `${account.email}\n`;
          }
          if (account.notes) {
            fileContent += `Catatan: ${account.notes}\n`;
          }
        });

        const formData = new FormData();
        formData.append('chat_id', telegram_user_id.toString());
        formData.append('document', new Blob([fileContent], { type: 'text/plain' }), `akun_${finalOrderId.slice(-8)}.txt`);
        formData.append('caption', message);
        formData.append('parse_mode', 'HTML');

        const fileResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
          method: 'POST',
          body: formData
        });

        if (fileResponse.ok) {
          logger.dev('[ProductDelivery] File with caption sent successfully');
        } else {
          const fileError = await fileResponse.text();
          logger.error(' [ProductDelivery] Failed to send file:', fileError);
        }
      } catch (fileError) {
        logger.error(' [ProductDelivery] Error sending file:', fileError);
      }

      logger.dev('[ProductDelivery] Skipping text message, sent as file caption');
    } else {
      logger.dev('[ProductDelivery] === SENDING MESSAGE DEBUG ===');
      logger.dev('[ProductDelivery] Using bot token:', {
        source: botTokenSource,
        token_preview: botToken ? `${botToken.substring(0, 10)}...${botToken.substring(-10)}` : 'NULL',
        chat_id: telegram_user_id,
        message_length: message.length
      });
      logger.dev('[ProductDelivery] Sending message to Telegram API...');

      const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: telegram_user_id,
          text: message,
          parse_mode: 'HTML',
          reply_markup: {
            keyboard: [['Belanja Lagi', 'Riwayat Transaksi'], ['Kembali ke Menu']],
            resize_keyboard: true,
            one_time_keyboard: false
          }
        })
      });

      if (!telegramResponse.ok) {
        const errorData = await telegramResponse.text();
        logger.error(' [ProductDelivery] Telegram API error:', errorData);
        throw new Error(`Telegram API error: ${errorData}`);
      }

      logger.dev('[ProductDelivery] Telegram notification sent successfully');
    }

    if (variantNotes) {
      try {
        logger.dev('[ProductDelivery] Sending variant notes as separate message');
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            chat_id: telegram_user_id,
            text: `*Informasi*\n\n${variantNotes}`,
            parse_mode: 'Markdown'
          })
        });
        logger.dev('[ProductDelivery] Variant notes sent successfully');
      } catch (notesError) {
        logger.error(' [ProductDelivery] Failed to send variant notes:', notesError);
      }
    }

    if (order_id && order) {
      try {
        const freshMetaForFlag = await getOrderMetadata(String(order_id), true);
        const nextFlagMetadata = {
          ...freshMetaForFlag,
          notification_sent: true,
          notification_sent_at: nowIso(),
          notification_delivered: true
        };

        const { error: notificationFlagError } = await supabase
          .from('orders')
          .update({
            metadata: nextFlagMetadata,
            updated_at: nowIso()
          })
          .eq('id', order_id);

        setOrderMetadata(String(order_id), nextFlagMetadata);

        if (notificationFlagError) {
          logger.error(' [ProductDelivery] Failed to update notification_sent_at:', notificationFlagError);
        } else {
          logger.dev('[ProductDelivery] notification_sent_at updated for order:', order_id);
        }
      } catch (flagError) {
        logger.error(' [ProductDelivery] Exception updating notification_sent_at:', flagError);
      }
    }

    try {
      const { data: botData, error: botError } = await supabase.from('bots').select('id, user_id').eq('telegram_token', botToken).single();

      if (!botError && botData) {
        const { data: profile, error: profileError } = await supabase.from('profiles').select('id').eq('user_id', botData.user_id).single();

        if (!profileError && profile) {
          await fetch(getInternalApiUrl('/api/bot-usage/track'), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              bot_id: botData.id,
              user_id: profile.id,
              usage_type: 'product_delivered',
              quantity: 1,
              metadata: {
                order_id,
                product_name,
                quantity,
                total_amount,
                telegram_user_id,
                delivery_method: 'telegram_message'
              }
            })
          });
          logger.dev('[ProductDelivery] Usage tracked successfully');
        } else {
          logger.warn('[ProductDelivery] Profile not found for bot user:', botData.user_id);
        }
      } else {
        logger.warn('[ProductDelivery] Bot not found for token tracking');
      }
    } catch (trackingError) {
      logger.warn('[ProductDelivery] Failed to track usage:', trackingError);
    }

    logger.dev('[ProductDelivery] Product delivery message sent successfully');

    if (order_id && order) {
      try {
        const isDigitalProduct = order.products?.product_type === 'digital' || order.product_type === 'digital';
        const finalStatus = isDigitalProduct ? 'delivered' : 'confirmed';
        logger.dev('[ProductDelivery] Updating order status to:', finalStatus, '(product_type:', isDigitalProduct ? 'digital' : 'physical', ')');

        const { error: updateStatusError } = await supabase
          .from('orders')
          .update({
            status: finalStatus,
            updated_at: nowIso()
          })
          .eq('id', order_id);

        if (updateStatusError) {
          logger.error('[ProductDelivery] Failed to update order status:', updateStatusError);
        } else {
          logger.dev('[ProductDelivery] Order status updated to', finalStatus);
        }

        logger.dev('[ProductDelivery] Sending notification to store owner...');

        const isOwnerNotificationSent = order.metadata?.owner_notification_sent === true;

        if (isOwnerNotificationSent) {
          logger.dev('[ProductDelivery] Owner notification already sent, skipping duplicate');
        } else {
          logger.dev('[ProductDelivery] Order data for owner notification:', {
            order_id: order_id,
            customer_telegram_id: telegram_user_id,
            product_name: finalProductName,
            payment_method: order.payment_method,
            total_amount: finalTotalAmount
          });

          let variantName: string | null = null;
          if (variant_id) {
            const { data: variantData } = await supabase.from('product_variants').select('name').eq('id', variant_id).single();
            variantName = variantData?.name || null;
          }

          logger.dev('[ProductDelivery] Getting customer details from order.customer_id:', order.customer_id);
          let customerData = null;
          let customerName = undefined;
          let customerUsername = undefined;

          if (order.customer_id) {
            const { data: customerResult, error: customerError } = await supabase.from('customers').select('first_name, last_name, username').eq('id', order.customer_id).single();

            customerData = customerResult;
            logger.dev('[ProductDelivery] Customer query result:', { customerResult, customerError });
          } else {
            logger.dev('[ProductDelivery] No customer_id, trying telegram_id + bot_id fallback...');

            let botId = null;
            if (storeId) {
              const { data: storeData } = await supabase.from('stores').select('bot_id').eq('id', storeId).single();
              botId = storeData?.bot_id;
            }
            logger.dev('[ProductDelivery] Using bot_id for customer lookup:', botId);

            if (botId) {
              const { data: customerResult, error: customerError } = await supabase.from('customers').select('first_name, last_name, username').eq('telegram_id', telegram_user_id).eq('bot_id', botId).single();

              customerData = customerResult;
              logger.dev('[ProductDelivery] Customer fallback query result:', { customerResult, customerError });
            } else {
              logger.dev('[ProductDelivery] No bot_id available for customer lookup');
            }
          }

          if (customerData) {
            customerName = `${customerData.first_name || ''} ${customerData.last_name || ''}`.trim() || undefined;
            customerUsername = customerData.username || undefined;
            logger.dev('[ProductDelivery] Processed customer info:', { customerName, customerUsername });
          } else {
            logger.dev('[ProductDelivery] No customer data found');
          }

          logger.dev('[ProductDelivery] Calling notifyOwnerNewOrder...');
          await notifyOwnerNewOrder({
            order_id: order_id,
            customer_telegram_id: telegram_user_id,
            customer_name: customerName || undefined,
            customer_username: customerUsername || undefined,
            product_name: finalProductName,
            variant_name: variantName,
            quantity: finalQuantity,
            payment_method: getPaymentMethodLabel(order.payment_method || 'unknown'),
            total_amount: finalTotalAmount,
            order_status: isDigitalProduct ? 'delivered' : 'confirmed',
            created_at: order.created_at
          });

          const freshMetaForOwner = await getOrderMetadata(String(order_id), true);
          const nextOwnerMetadata = {
            ...freshMetaForOwner,
            notification_sent: true,
            owner_notification_sent: true,
            owner_notification_sent_at: nowIso()
          };

          await supabase
            .from('orders')
            .update({
              metadata: nextOwnerMetadata,
              updated_at: nowIso()
            })
            .eq('id', order_id);

          setOrderMetadata(String(order_id), nextOwnerMetadata);

          logger.dev('[ProductDelivery] Owner notification sent successfully');
        }
      } catch (ownerNotifError) {
        logger.error('[ProductDelivery] Failed to send owner notification:', ownerNotifError);
      }
    }

    logger.dev('[ProductDelivery] Notification sent successfully');

    return NextResponse.json({
      success: true,
      message: 'Product delivery notification sent',
      order_id: finalOrderId,
      product_name: finalProductName,
      has_account_details: finalAccountDetailsList.length > 0,
      accounts_count: finalAccountDetailsList.length,
      file_sent: finalAccountDetailsList.length > 5,
      telegram_user_id: telegram_user_id,
      notification_sent: true
    });
  } catch (error) {
    logger.error(' [ProductDelivery] Notification error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
