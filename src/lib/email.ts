import { logger } from './logger';
import nodemailer from 'nodemailer';

const mailHost = process.env.SMTP_HOST || process.env.MAIL_HOST || '';
const mailPort = Number.parseInt(process.env.SMTP_PORT || process.env.MAIL_PORT || '587', 10);
const mailUser = process.env.SMTP_USER || process.env.MAIL_USERNAME || '';
const mailPass = process.env.SMTP_PASSWORD || process.env.MAIL_PASSWORD || '';
const mailSecure = process.env.SMTP_SECURE === 'true' || process.env.MAIL_ENCRYPTION === 'ssl';
const defaultFromName = process.env.SMTP_FROM_NAME || process.env.MAIL_FROM_NAME || '';
const defaultFromAddress = process.env.SMTP_FROM_EMAIL || process.env.MAIL_FROM_ADDRESS || '';

logger.dev('[Email Setup] Configuring transport:', {
  host: mailHost,
  port: mailPort,
  user: mailUser ? '(set)' : '(missing)',
  from: defaultFromAddress
});

const transporter = nodemailer.createTransport({
  host: mailHost,
  port: mailPort,
  secure: mailSecure,
  auth: {
    user: mailUser,
    pass: mailPass
  },
  tls: {
    rejectUnauthorized: false
  }
});

const simpleEmailStyles = `
        body { 
          font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
          line-height: 1.6; 
          color: #333333; 
          margin: 0; 
          padding: 0; 
          background-color: #f9f9f9;
        }
        .container { 
          max-width: 600px; 
          margin: 40px auto; 
          background-color: #ffffff; 
          border: 1px solid #e0e0e0; 
          border-radius: 4px; 
          overflow: hidden;
        }
        .header { 
          padding: 30px 40px; 
          border-bottom: 1px solid #eeeeee; 
          text-align: center;
        }
        .header h1 {
          margin: 0;
          font-size: 24px;
          color: #111111;
          font-weight: 500;
        }
        .content { 
          padding: 40px; 
        }
        .button-container {
          text-align: center;
          margin: 30px 0;
        }
        .button { 
          display: inline-block; 
          padding: 14px 28px; 
          background-color: #000000; 
          color: #ffffff !important; 
          text-decoration: none; 
          border-radius: 4px; 
          font-weight: bold; 
          font-size: 16px;
        }
        .footer { 
          padding: 20px 40px; 
          background-color: #f5f5f5; 
          font-size: 12px; 
          color: #888888; 
          text-align: center; 
          border-top: 1px solid #eeeeee;
        }
        .link-text {
          color: #666666;
          font-size: 12px;
          margin-top: 20px;
          word-break: break-all;
        }
`;

function formatCurrencyIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
  }).format(amount);
}

function buildSimpleActionEmailHtml(options: {
  year: number;
  appName: string;
  title: string;
  greeting: string;
  intro: string;
  buttonLabel: string;
  actionLink: string;
  actionHint: string;
  closing: string;
}): string {
  const { year, appName, title, greeting, intro, buttonLabel, actionLink, actionHint, closing } = options;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
      <style>
${simpleEmailStyles}
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>${appName}</h1>
        </div>
        <div class="content">
          <p>${greeting}</p>
          <p>${intro}</p>

          <div class="button-container">
            <a href="${actionLink}" class="button">${buttonLabel}</a>
          </div>

          <p>${actionHint}</p>
          <p class="link-text"><a href="${actionLink}" style="color: #666;">${actionLink}</a></p>

          <p>${closing}</p>
        </div>
        <div class="footer">
          &copy; ${year} ${appName}. All rights reserved.<br>
          This is an automated message, please do not reply.
        </div>
      </div>
    </body>
    </html>
  `;
}

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  fromName?: string;
  fromAddress?: string;
}

export async function sendEmail({ to, subject, html, fromName, fromAddress }: EmailOptions) {
  const finalFromName = fromName || defaultFromName;
  const finalFromAddress = fromAddress || defaultFromAddress;

  const info = await transporter.sendMail({
    from: `"${finalFromName}" <${finalFromAddress}>`,
    to,
    subject,
    html
  });

  logger.dev('[Email] Message sent: %s', info.messageId);
  return info;
}

interface OrderItem {
  name: string;
  quantity: number;
  price: number;
}

export async function sendOrderPinEmail(options: { to: string; storeName: string; orderNumber: string; pin: string; orderLink: string; items: OrderItem[]; subtotal: number; fee: number; total: number }) {
  const { to, storeName, orderNumber, pin, orderLink, items, subtotal, fee, total } = options;
  const year = new Date().getFullYear();

  const itemsHtml = items
    .map(
      item => `
    <tr>
      <td style="padding: 8px 0; border-bottom: 1px solid #e0e0e0;">${item.name}</td>
      <td style="padding: 8px 0; border-bottom: 1px solid #e0e0e0; text-align: center;">${item.quantity}</td>
      <td style="padding: 8px 0; border-bottom: 1px solid #e0e0e0; text-align: right;">${formatCurrencyIdr(item.price * item.quantity)}</td>
    </tr>
  `
    )
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Pesanan Berhasil</title>
      <style>
        body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; line-height: 1.6; color: #333333; margin: 0; padding: 0; background-color: #f9f9f9; }
        .container { max-width: 600px; margin: 40px auto; background-color: #ffffff; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden; }
        .header { padding: 30px 40px; background-color: #2563eb; text-align: center; }
        .header h1 { margin: 0; font-size: 24px; color: #ffffff; font-weight: 600; }
        .content { padding: 40px; }
        .pin-box { background-color: #f0f9ff; border: 2px solid #2563eb; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0; }
        .pin-code { font-size: 36px; font-weight: bold; color: #2563eb; letter-spacing: 8px; margin: 12px 0; }
        .pin-label { font-size: 14px; color: #666666; }
        .button-container { text-align: center; margin: 30px 0; }
        .button { display: inline-block; padding: 14px 28px; background-color: #2563eb; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px; }
        .order-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        .order-table th { text-align: left; padding: 12px 0; border-bottom: 2px solid #e0e0e0; color: #666; font-size: 12px; text-transform: uppercase; }
        .order-table th:last-child { text-align: right; }
        .order-table th:nth-child(2) { text-align: center; }
        .total-row td { padding-top: 16px; font-weight: bold; }
        .footer { padding: 20px 40px; background-color: #f5f5f5; font-size: 12px; color: #888888; text-align: center; border-top: 1px solid #eeeeee; }
        .warning { background-color: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 12px 16px; margin: 20px 0; font-size: 14px; color: #92400e; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Pembayaran Berhasil!</h1>
        </div>
        <div class="content">
          <p>Terima kasih telah berbelanja di <strong>${storeName}</strong>!</p>
          <p>Pesanan Anda dengan nomor <strong>${orderNumber}</strong> telah berhasil dibayar.</p>
          
          <div class="pin-box">
            <div class="pin-label">PIN Akses Pesanan Anda</div>
            <div class="pin-code">${pin}</div>
            <div class="pin-label">Gunakan PIN ini untuk melihat detail pesanan</div>
          </div>
          
          <div class="warning">
            <strong>Simpan PIN ini!</strong> Anda akan membutuhkan PIN ini untuk mengakses detail pesanan dan produk digital Anda.
          </div>
          
          <h3 style="margin-top: 32px;">Ringkasan Pesanan</h3>
          <table class="order-table">
            <thead>
              <tr>
                <th>Produk</th>
                <th>Qty</th>
                <th>Harga</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
              <tr>
                <td colspan="2" style="padding: 8px 0; text-align: right;">Subtotal</td>
                <td style="padding: 8px 0; text-align: right;">${formatCurrencyIdr(subtotal)}</td>
              </tr>
              <tr>
                <td colspan="2" style="padding: 8px 0; text-align: right;">Biaya Admin</td>
                <td style="padding: 8px 0; text-align: right;">${formatCurrencyIdr(fee)}</td>
              </tr>
              <tr class="total-row">
                <td colspan="2" style="text-align: right; border-top: 2px solid #e0e0e0;">Total Dibayar</td>
                <td style="text-align: right; border-top: 2px solid #e0e0e0; color: #2563eb;">${formatCurrencyIdr(total)}</td>
              </tr>
            </tbody>
          </table>
          
          <div class="button-container">
            <a href="${orderLink}" class="button">Lihat Detail Pesanan</a>
          </div>
          
          <p style="font-size: 14px; color: #666;">Jika tombol tidak berfungsi, salin dan tempel link berikut di browser Anda:</p>
          <p style="font-size: 12px; color: #999; word-break: break-all;">${orderLink}</p>
        </div>
        <div class="footer">
          &copy; ${year} ${storeName}. Terima kasih telah berbelanja.
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({
    to,
    subject: `Pesanan ${orderNumber} Berhasil - ${storeName}`,
    html: htmlContent,
    fromName: storeName
  });
}

export async function sendVerificationEmail(email: string, actionLink: string, name: string, appName: string = 'SekaliPay') {
  const year = new Date().getFullYear();
  const htmlContent = buildSimpleActionEmailHtml({
    year,
    appName,
    title: 'Verify your email',
    greeting: `Hi ${name},`,
    intro: `Welcome to ${appName}. To complete your registration and start using your account, please verify your email address by clicking the button below.`,
    buttonLabel: 'Verify Email Address',
    actionLink,
    actionHint: `If the button above doesn't work, verify your account by verifying this link:`,
    closing: `If you didn't creating this account, you can safely ignore this email.`
  });

  return sendEmail({
    to: email,
    subject: `Verify your email for ${appName}`,
    html: htmlContent,
    fromName: appName
  });
}

export async function sendRecoveryEmail(email: string, actionLink: string, appName: string = 'SekaliPay') {
  const year = new Date().getFullYear();
  const htmlContent = buildSimpleActionEmailHtml({
    year,
    appName,
    title: 'Reset your password',
    greeting: 'Hi,',
    intro: `We received a request to reset your password for your ${appName} account.`,
    buttonLabel: 'Reset Password',
    actionLink,
    actionHint: `If the button above doesn't work, copy and paste this link into your browser:`,
    closing: `If you didn't request a password reset, you can safely ignore this email.`
  });

  return sendEmail({
    to: email,
    subject: `Reset Password - ${appName}`,
    html: htmlContent,
    fromName: appName
  });
}

export async function sendRefundNotificationEmail(options: { to: string; storeName: string; orderNumber: string; reason: 'insufficient_stock' | 'allocation_failed' | 'partial_delivery' | 'cancelled'; refundAmount: number; originalAmount: number; deliveredQuantity?: number; requestedQuantity?: number }) {
  const { to, storeName, orderNumber, reason, refundAmount, originalAmount, deliveredQuantity = 0, requestedQuantity = 0 } = options;
  const year = new Date().getFullYear();

  const getReasonText = () => {
    switch (reason) {
      case 'insufficient_stock':
        return 'Maaf, stok produk yang Anda pesan sudah habis.';
      case 'allocation_failed':
        return 'Terjadi kesalahan teknis saat memproses pesanan Anda.';
      case 'partial_delivery':
        return `Kami hanya dapat memenuhi ${deliveredQuantity} dari ${requestedQuantity} item yang Anda pesan karena keterbatasan stok.`;
      case 'cancelled':
        return 'Pesanan Anda telah dibatalkan.';
      default:
        return 'Terjadi masalah dengan pesanan Anda.';
    }
  };

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Notifikasi Refund</title>
      <style>
        body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; line-height: 1.6; color: #333333; margin: 0; padding: 0; background-color: #f9f9f9; }
        .container { max-width: 600px; margin: 40px auto; background-color: #ffffff; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden; }
        .header { padding: 30px 40px; background-color: #dc2626; text-align: center; }
        .header h1 { margin: 0; font-size: 24px; color: #ffffff; font-weight: 600; }
        .content { padding: 40px; }
        .refund-box { background-color: #fef3c7; border: 2px solid #f59e0b; border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0; }
        .refund-amount { font-size: 32px; font-weight: bold; color: #d97706; margin: 12px 0; }
        .info-row { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e0e0e0; }
        .info-label { color: #666; }
        .info-value { font-weight: bold; color: #333; }
        .footer { padding: 20px 40px; background-color: #f5f5f5; font-size: 12px; color: #888888; text-align: center; border-top: 1px solid #eeeeee; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Notifikasi Refund</h1>
        </div>
        <div class="content">
          <p>Yth. Pelanggan,</p>
          <p>${getReasonText()}</p>
          
          <div class="refund-box">
            <div style="font-size: 14px; color: #92400e;">Jumlah Refund</div>
            <div class="refund-amount">${formatCurrencyIdr(refundAmount)}</div>
            <div style="font-size: 12px; color: #b45309;">Akan dikembalikan dalam 3-7 hari kerja</div>
          </div>
          
          <h3 style="margin-top: 32px;">Detail Pesanan</h3>
          <div style="background: #f8fafc; border-radius: 8px; padding: 16px;">
            <div class="info-row">
              <span class="info-label">Nomor Pesanan</span>
              <span class="info-value">${orderNumber}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Total Pembayaran</span>
              <span class="info-value">${formatCurrencyIdr(originalAmount)}</span>
            </div>
            <div class="info-row">
              <span class="info-label">Jumlah Refund</span>
              <span class="info-value" style="color: #16a34a;">${formatCurrencyIdr(refundAmount)}</span>
            </div>
            ${reason === 'partial_delivery'
      ? `
            <div class="info-row">
              <span class="info-label">Item Terkirim</span>
              <span class="info-value">${deliveredQuantity} dari ${requestedQuantity}</span>
            </div>
            `
      : ''
    }
          </div>
          
          <p style="margin-top: 24px;">Jika Anda memiliki pertanyaan, silakan hubungi customer support kami.</p>
          <p>Terima kasih atas pengertian Anda.</p>
        </div>
        <div class="footer">
          &copy; ${year} ${storeName}. Terima kasih telah berbelanja.
        </div>
      </div>
    </body>
    </html>
  `;

  return sendEmail({
    to,
    subject: `Notifikasi Refund - Pesanan ${orderNumber}`,
    html: htmlContent,
    fromName: storeName
  });
}
