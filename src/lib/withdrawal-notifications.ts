import { sendEmail } from './email'
import { logger } from './logger'

interface WithdrawalNotificationData {
    userName: string
    userEmail: string
    amount: number
    netAmount: number
    adminFee: number
    bankName: string
    accountNumber: string
    accountName: string
    referenceNumber: string
    requestedAt?: string
    completedAt?: string
    rejectionReason?: string
}

type EmailKind = 'request' | 'completed' | 'rejected'

const appName = process.env.NEXT_PUBLIC_APP_NAME || 'RunCubesApps'
const adminTelegramChatId = process.env.ADMIN_TELEGRAM_CHAT_ID || ''
const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN || ''
const telegramApiBase = 'https://api.telegram.org'

function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(amount)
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
    .footer {
      padding: 20px 40px;
      background-color: #f5f5f5;
      font-size: 12px;
      color: #888888;
      text-align: center;
      border-top: 1px solid #eeeeee;
    }
    .highlight {
      color: #28a745;
      font-weight: bold;
    }
  `
}

function formatDateTime(value?: string): string {
    return value || new Date().toLocaleString('id-ID')
}

function buildInfoRow(label: string, value: string, valueClass = 'info-value'): string {
    return `
    <div class="info-row">
      <span class="info-label">${label}</span>
      <span class="${valueClass}">: ${value}</span>
    </div>
  `
}

function buildEmailFrame(title: string, bodyHtml: string): string {
    const year = new Date().getFullYear()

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
          ${bodyHtml}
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

function buildRequestEmailHtml(data: WithdrawalNotificationData): string {
    const infoRows = [
        buildInfoRow('Reference Number', data.referenceNumber),
        buildInfoRow('Amount', formatCurrency(data.amount)),
        buildInfoRow('Admin Fee', `-  ${formatCurrency(data.adminFee)}`),
        buildInfoRow('Net Amount', formatCurrency(data.netAmount), 'info-value highlight'),
        buildInfoRow('Bank', data.bankName),
        buildInfoRow('Account Number', data.accountNumber),
        buildInfoRow('Account Name', data.accountName)
    ].join('')

    return buildEmailFrame(
        'Withdrawal Request Received',
        `
      <p>Hi ${data.userName},</p>
      <p>Your withdrawal request has been received and is currently being processed by our team.</p>

      <div class="info-box">
        ${infoRows}
      </div>

      <p>Your request will be processed within 1x24 hours on business days. We will notify you once the transfer has been completed.</p>
      <p>If you have any questions, please contact our support team.</p>
    `
    )
}

function buildCompletedEmailHtml(data: WithdrawalNotificationData): string {
    const infoRows = [
        buildInfoRow('Reference Number', data.referenceNumber),
        buildInfoRow('Amount Transferred', formatCurrency(data.netAmount), 'info-value highlight'),
        buildInfoRow('Bank', data.bankName),
        buildInfoRow('Account Number', data.accountNumber),
        buildInfoRow('Completed At', formatDateTime(data.completedAt))
    ].join('')

    return buildEmailFrame(
        'Withdrawal Completed',
        `
      <p>Hi ${data.userName},</p>
      <p>Great news! Your withdrawal request has been completed and the funds have been transferred to your bank account.</p>

      <div class="info-box">
        ${infoRows}
      </div>

      <p>Please check your bank account for the credited amount. It may take a few minutes to reflect depending on your bank.</p>
      <p>Thank you for using ${appName}.</p>
    `
    )
}

function buildRejectedEmailHtml(data: WithdrawalNotificationData): string {
    const infoRows = [
        buildInfoRow('Reference Number', data.referenceNumber),
        buildInfoRow('Requested Amount', formatCurrency(data.amount)),
        buildInfoRow('Bank', data.bankName),
        buildInfoRow('Account Number', data.accountNumber)
    ].join('')

    const rejectionReason = data.rejectionReason || 'No reason provided'

    return buildEmailFrame(
        'Withdrawal Rejected',
        `
      <p>Hi ${data.userName},</p>
      <p>We regret to inform you that your withdrawal request has been rejected.</p>

      <div class="info-box">
        ${infoRows}
      </div>

      <div style="background-color: #fff3cd; border: 1px solid #ffc107; border-radius: 4px; padding: 15px; margin: 20px 0;">
        <p style="margin: 0; color: #856404;"><strong>Reason for Rejection:</strong></p>
        <p style="margin: 10px 0 0 0; color: #856404;">${rejectionReason}</p>
      </div>

      <p>The requested amount has been returned to your available balance. If you have any questions or believe this was done in error, please contact our support team.</p>
      <p>Thank you for your understanding.</p>
    `
    )
}

function getEmailSubject(kind: EmailKind, referenceNumber: string): string {
    if (kind === 'request') {
        return `Withdrawal Request Received - ${referenceNumber}`
    }

    if (kind === 'completed') {
        return `Withdrawal Completed - ${referenceNumber}`
    }

    return `Withdrawal Rejected - ${referenceNumber}`
}

async function sendNotificationEmail(
    data: WithdrawalNotificationData,
    kind: EmailKind,
    htmlContent: string,
    logLabel: string
): Promise<boolean> {
    try {
        await sendEmail({
            to: data.userEmail,
            subject: getEmailSubject(kind, data.referenceNumber),
            html: htmlContent,
            fromName: appName
        })
        logger.dev(`[Withdrawal Notification] ${logLabel} sent to:`, data.userEmail)
        return true
    } catch (error) {
        logger.error(`[Withdrawal Notification] Failed to send ${logLabel.toLowerCase()}:`, error)
        return false
    }
}

function buildTelegramMessage(data: WithdrawalNotificationData): string {
    return `
WITHDRAWAL REQUEST

User: ${data.userName}
Email: ${data.userEmail}
Reference: ${data.referenceNumber}

Amount: ${formatCurrency(data.amount)}
Admin Fee: ${formatCurrency(data.adminFee)}
Net Amount: ${formatCurrency(data.netAmount)}

Bank: ${data.bankName}
Account: ${data.accountNumber}
Name: ${data.accountName}

Requested: ${formatDateTime(data.requestedAt)}
`.trim()
}

async function sendTelegramMessage(message: string): Promise<boolean> {
    try {
        const response = await fetch(`${telegramApiBase}/bot${telegramBotToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: adminTelegramChatId,
                text: message,
                parse_mode: 'HTML'
            })
        })

        if (!response.ok) {
            logger.error('[Withdrawal Notification] Telegram API error:', await response.text())
            return false
        }

        return true
    } catch (error) {
        logger.error('[Withdrawal Notification] Failed to send Telegram notification:', error)
        return false
    }
}

export async function sendWithdrawalTelegramNotification(data: WithdrawalNotificationData): Promise<boolean> {
    if (!telegramBotToken || !adminTelegramChatId) {
        logger.warn('[Withdrawal Notification] Telegram credentials not configured')
        return false
    }

    const result = await sendTelegramMessage(buildTelegramMessage(data))
    if (result) {
        logger.dev('[Withdrawal Notification] Telegram notification sent to admin')
    }
    return result
}

export async function sendWithdrawalRequestEmail(data: WithdrawalNotificationData): Promise<boolean> {
    return sendNotificationEmail(data, 'request', buildRequestEmailHtml(data), 'Request confirmation email')
}

export async function sendWithdrawalCompletedEmail(data: WithdrawalNotificationData): Promise<boolean> {
    return sendNotificationEmail(data, 'completed', buildCompletedEmailHtml(data), 'Completion email')
}

export async function sendWithdrawalRejectedEmail(data: WithdrawalNotificationData): Promise<boolean> {
    return sendNotificationEmail(data, 'rejected', buildRejectedEmailHtml(data), 'Rejection email')
}
