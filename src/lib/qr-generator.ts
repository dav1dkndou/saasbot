import { logger } from './logger';

export interface QRGenerationOptions {
  invoice: string;
  amount: number;
  merchantName?: string;
  merchantCity?: string;
}

export interface QRGenerationResult {
  success: boolean;
  qr_link?: string;
  qr_data?: string;
  error?: string;
}

type QRProvider = {
  name: string;
  buildUrl: (data: string) => string;
};

const QR_IMAGE_SIZE = 300;
const QR_VALIDATION_TIMEOUT_MS = 5000;
const DEFAULT_MERCHANT_NAME = 'MERCHANT';
const DEFAULT_MERCHANT_CITY = 'JAKARTA';

const QR_PROVIDERS: QRProvider[] = [
  {
    name: 'QR Server API',
    buildUrl: (data) =>
      `https://api.qrserver.com/v1/create-qr-code/?size=${QR_IMAGE_SIZE}x${QR_IMAGE_SIZE}&data=${encodeURIComponent(data)}`
  },
  {
    name: 'QuickChart API',
    buildUrl: (data) => `https://quickchart.io/qr?text=${encodeURIComponent(data)}&size=${QR_IMAGE_SIZE}`
  }
];

function buildFallbackQRText(options: QRGenerationOptions): string {
  return `Invoice: ${options.invoice}\nAmount: Rp ${options.amount.toLocaleString('id-ID')}\nScan to pay via QRIS`;
}

function successResult(qrLink: string, qrData: string): QRGenerationResult {
  return {
    success: true,
    qr_link: qrLink,
    qr_data: qrData
  };
}

async function isProviderUrlAccessible(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    return response.ok;
  } catch {
    return false;
  }
}

async function resolveAccessibleProviderQr(data: string): Promise<{ url: string; providerName: string } | null> {
  for (const provider of QR_PROVIDERS) {
    const url = provider.buildUrl(data);
    const accessible = await isProviderUrlAccessible(url);

    if (accessible) {
      return { url, providerName: provider.name };
    }

    logger.dev(`[QR] ${provider.name} not accessible`);
  }

  return null;
}

export async function generateQRCode(options: QRGenerationOptions): Promise<QRGenerationResult> {
  try {
    logger.dev('[QR] Generating QR code for invoice:', options.invoice);
    const qrText = buildFallbackQRText(options);
    const providerQr = await resolveAccessibleProviderQr(qrText);

    if (providerQr) {
      logger.dev(`[QR] ${providerQr.providerName} accessible, using generated QR`);
      return successResult(providerQr.url, qrText);
    }

    if (options.merchantName) {
      try {
        const qrisData = generateQRISData(options);
        const qrisProvider = QR_PROVIDERS[0];
        const qrisQRUrl = qrisProvider.buildUrl(qrisData);

        logger.dev('[QR] Generated QRIS-compatible QR');
        return successResult(qrisQRUrl, qrisData);
      } catch (error) {
        logger.dev('[QR] QRIS generation failed:', error);
      }
    }

    return {
      success: false,
      error: 'QR code generation services not available'
    };
  } catch (error) {
    logger.error('[QR] QR generation error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

function generateQRISData(options: QRGenerationOptions): string {
  const merchantName = options.merchantName || DEFAULT_MERCHANT_NAME;
  const merchantCity = options.merchantCity || DEFAULT_MERCHANT_CITY;
  const amount = options.amount.toString();

  return [
    '00020101021126',
    '580014ID.CO.QRIS.WWW',
    `52044829`,
    `5303360`,
    `54${amount.length.toString().padStart(2, '0')}${amount}`,
    `5802ID`,
    `59${merchantName.length.toString().padStart(2, '0')}${merchantName}`,
    `60${merchantCity.length.toString().padStart(2, '0')}${merchantCity}`,
    `62${options.invoice.length.toString().padStart(2, '0')}${options.invoice}`,
    '6304'
  ].join('');
}

export function generatePaymentInstructions(options: QRGenerationOptions): string {
  const amount = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR'
  }).format(options.amount);

  return [
    `Instruksi Pembayaran QRIS`,
    ``,
    `Invoice: ${options.invoice}`,
    `Jumlah: ${amount}`,
    options.merchantName ? `Merchant: ${options.merchantName}` : '',
    ``,
    `1. Buka aplikasi e-wallet (DANA, GoPay, OVO, ShopeePay, dll)`,
    `2. Pilih menu "Scan QR" atau "Bayar"`,
    `3. Scan QR Code yang ditampilkan`,
    `4. Konfirmasi pembayaran sebesar ${amount}`,
    `5. Selesai! Pesanan akan otomatis diproses`,
    ``,
    `QR Code berlaku selama 15 menit`,
  ].filter(Boolean).join('\n');
}

export async function validateQRLink(qrLink: string): Promise<boolean> {
  try {
    if (!qrLink || !qrLink.startsWith('http')) {
      return false;
    }

    const response = await fetch(qrLink, {
      method: 'HEAD',
      signal: AbortSignal.timeout(QR_VALIDATION_TIMEOUT_MS)
    });

    return response.ok;
  } catch {
    return false;
  }
}
