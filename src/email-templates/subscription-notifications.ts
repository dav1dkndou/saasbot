import { sendEmail } from '@/lib/email'

interface SubscriptionNotificationData {
  userName: string
  userEmail: string
  planName: string
  expiryDate: string
  daysRemaining?: number
}

interface DowngradeNotificationData extends SubscriptionNotificationData {
  previousPlan: string
}

interface EmailLayoutConfig {
  title: string
  content: string
}

const appName = process.env.NEXT_PUBLIC_APP_NAME || 'RunCubesApps'
const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
const SUBSCRIPTION_PAGE_URL = `${appUrl}/dashboard/subscription`

const getCurrentYear = () => new Date().getFullYear()

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
}

function getEmailStyles(): string {
  return `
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
    .info-box {
      background-color: #f8f9fa;
      border: 1px solid #e9ecef;
      border-radius: 4px;
      padding: 20px;
      margin: 20px 0;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
      border-bottom: 1px solid #e9ecef;
    }
    .info-row:last-child {
      border-bottom: none;
    }
    .info-label {
      color: #666666;
    }
    .info-value {
      font-weight: 500;
      color: #111111;
    }
    .warning-box {
      background-color: #fff3cd;
      border: 1px solid #ffc107;
      border-radius: 4px;
      padding: 15px 20px;
      margin: 20px 0;
      color: #856404;
    }
    .danger-box {
      background-color: #f8d7da;
      border: 1px solid #f5c6cb;
      border-radius: 4px;
      padding: 15px 20px;
      margin: 20px 0;
      color: #721c24;
    }
    .button {
      display: inline-block;
      padding: 12px 30px;
      background-color: #007bff;
      color: #ffffff;
      text-decoration: none;
      border-radius: 4px;
      font-weight: 500;
      margin: 20px 0;
    }
    .button:hover {
      background-color: #0056b3;
    }
    .footer {
      padding: 20px 40px;
      background-color: #f5f5f5;
      font-size: 12px;
      color: #888888;
      text-align: center;
      border-top: 1px solid #eeeeee;
    }
    .highlight-warning {
      color: #856404;
      font-weight: bold;
    }
    .highlight-danger {
      color: #dc3545;
      font-weight: bold;
    }
  `
}

const renderLayout = ({ title, content }: EmailLayoutConfig): string => {
  const year = getCurrentYear()

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
      <style>${getEmailStyles()}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>${appName}</h1>
        </div>
        <div class="content">
          ${content}
        </div>
        <div class="footer">
          &copy; ${year} ${appName}. All rights reserved.<br>
          This is an automated message, please do not reply.
        </div>
      </div>
    </body>
    </html>
  `
}

const sendSubscriptionNotification = async (
  email: string,
  subject: string,
  html: string
): Promise<boolean> => {
  try {
    await sendEmail({
      to: email,
      subject,
      html,
      fromName: appName
    })

    return true
  } catch {
    return false
  }
}

const getExpiredContent = (data: SubscriptionNotificationData) => `
  <p>Hi ${data.userName},</p>

  <div class="danger-box">
    <strong>Subscription Anda telah berakhir</strong>
  </div>

  <p>Subscription <strong>${data.planName}</strong> Anda telah berakhir pada ${formatDate(data.expiryDate)}.</p>

  <div class="info-box">
    <div class="info-row">
      <span class="info-label">Plan</span>
      <span class="info-value">${data.planName}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Status</span>
      <span class="info-value highlight-danger">Expired</span>
    </div>
  </div>

  <p><strong>Apa yang terjadi sekarang?</strong></p>
  <ul>
    <li>Akun Anda telah <strong>downgrade ke Free Plan</strong></li>
    <li>Semua bot telah <strong>dinonaktifkan</strong> otomatis</li>
    <li>Anda tetap bisa login dengan akses Free Plan</li>
    <li>Bot tidak dapat menerima pesanan dari customer</li>
  </ul>

  <p style="text-align: center;">
    <a href="${SUBSCRIPTION_PAGE_URL}" class="button">Upgrade Sekarang</a>
  </p>

  <p>Data dan konfigurasi bot Anda tetap tersimpan dengan aman. Setelah upgrade, Anda dapat mengaktifkan kembali bot sesuai limit plan yang dipilih.</p>
`

const getReminderDaysText = (daysRemaining?: number) =>
  daysRemaining === 1 ? '1 hari' : `${daysRemaining} hari`

const getReminderContent = (data: SubscriptionNotificationData, daysText: string) => `
  <p>Hi ${data.userName},</p>

  <div class="warning-box">
    <strong>Subscription Anda akan berakhir dalam ${daysText}</strong>
  </div>

  <p>Subscription <strong>${data.planName}</strong> Anda akan berakhir pada ${formatDate(data.expiryDate)}.</p>

  <div class="info-box">
    <div class="info-row">
      <span class="info-label">Plan</span>
      <span class="info-value">${data.planName}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Expires</span>
      <span class="info-value highlight-warning">${formatDate(data.expiryDate)}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Remaining</span>
      <span class="info-value">${daysText}</span>
    </div>
  </div>

  <p><strong>Apa yang akan terjadi jika tidak diperpanjang?</strong></p>
  <ul>
    <li>Akun Anda akan <strong>downgrade ke Free Plan</strong></li>
    <li>Semua bot aktif akan <strong>dinonaktifkan</strong></li>
    <li>Fitur premium tidak dapat diakses</li>
  </ul>

  <p style="text-align: center;">
    <a href="${SUBSCRIPTION_PAGE_URL}" class="button">Perpanjang Sekarang</a>
  </p>

  <p>Perpanjang sekarang agar layanan tidak terganggu.</p>
`

const getDowngradeContent = (data: DowngradeNotificationData) => `
  <p>Hi ${data.userName},</p>

  <p>Subscription Anda telah di-downgrade dari <strong>${data.previousPlan}</strong> ke <strong>${data.planName}</strong>.</p>

  <div class="info-box">
    <div class="info-row">
      <span class="info-label">Previous Plan</span>
      <span class="info-value">${data.previousPlan}</span>
    </div>
    <div class="info-row">
      <span class="info-label">Current Plan</span>
      <span class="info-value">${data.planName}</span>
    </div>
  </div>

  <p>Anda masih bisa menggunakan fitur dasar di ${appName}. Upgrade kapan saja untuk mengakses fitur premium.</p>

  <p style="text-align: center;">
    <a href="${SUBSCRIPTION_PAGE_URL}" class="button">Upgrade Kembali</a>
  </p>
`

export async function sendSubscriptionExpiredEmail(data: SubscriptionNotificationData): Promise<boolean> {
  const htmlContent = renderLayout({
    title: 'Subscription Expired',
    content: getExpiredContent(data)
  })

  return sendSubscriptionNotification(data.userEmail, 'Subscription Anda telah berakhir', htmlContent)
}

export async function sendExpiryReminderEmail(data: SubscriptionNotificationData): Promise<boolean> {
  const daysText = getReminderDaysText(data.daysRemaining)
  const htmlContent = renderLayout({
    title: 'Subscription Expiring Soon',
    content: getReminderContent(data, daysText)
  })

  return sendSubscriptionNotification(
    data.userEmail,
    `Subscription Anda akan berakhir dalam ${daysText}`,
    htmlContent
  )
}

export async function sendDowngradeNotificationEmail(data: DowngradeNotificationData): Promise<boolean> {
  const htmlContent = renderLayout({
    title: 'Subscription Downgraded',
    content: getDowngradeContent(data)
  })

  return sendSubscriptionNotification(data.userEmail, 'Subscription Anda telah di-downgrade', htmlContent)
}
