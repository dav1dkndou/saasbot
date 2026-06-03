'use client'

import { type ChangeEvent, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle, AlertTriangle, RefreshCw } from 'lucide-react'

import {
  checkSubscriptionPayment,
  forceCompleteSubscriptionPayment,
  type CheckPaymentResponse,
  type ForceCompleteResponse
} from '@/features/super-admin/api/subscriptionPayments'
import {
  FORCE_COMPLETE_REASONS,
  UI_TEXT,
  STYLES,
  ICON_SIZES,
  type ForceCompleteReason
} from '../constants'

interface FormState {
  invoice: string
  reason: ForceCompleteReason | ''
  adminNote: string
}

interface ResultState {
  success: boolean
  data: CheckPaymentResponse | ForceCompleteResponse | null
  error: string | null
}

type ActionType = 'check' | 'force' | null

const INITIAL_FORM_STATE: FormState = {
  invoice: '',
  reason: '',
  adminNote: ''
}

const createErrorResult = (message: string): ResultState => ({
  success: false,
  data: null,
  error: message
})

const toNullableError = (value: unknown): string | null => {
  if (typeof value === 'string' && value.trim()) {
    return value
  }

  return null
}

const toErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  if (typeof error === 'string' && error.trim()) {
    return error
  }

  return fallback
}

export function ForceCompletePayment() {
  const [formState, setFormState] = useState<FormState>(INITIAL_FORM_STATE)
  const [activeAction, setActiveAction] = useState<ActionType>(null)
  const [result, setResult] = useState<ResultState | null>(null)

  const isLoading = activeAction !== null
  const invoiceValue = formState.invoice.trim()
  const canCheckStatus = !isLoading && invoiceValue.length > 0
  const canForceComplete = canCheckStatus && Boolean(formState.reason)

  const validateForm = (): boolean => {
    if (!invoiceValue) {
      toast.error(UI_TEXT.VALIDATION.INVOICE_REQUIRED)
      return false
    }
    return true
  }

  const validateForceComplete = (): boolean => {
    if (!validateForm()) return false

    if (!formState.reason) {
      toast.error(UI_TEXT.VALIDATION.REASON_REQUIRED)
      return false
    }
    return true
  }

  const handleError = (error: unknown, defaultMessage: string): ResultState => {
    const errorMessage = toErrorMessage(error, defaultMessage)
    console.error('Force complete payment error:', error)
    toast.error(errorMessage)
    return createErrorResult(errorMessage)
  }

  const updateInvoice = (event: ChangeEvent<HTMLInputElement>) => {
    const invoice = event.target.value
    setFormState(previous => ({ ...previous, invoice }))
  }

  const updateReason = (event: ChangeEvent<HTMLSelectElement>) => {
    const reason = event.target.value as FormState['reason']
    setFormState(previous => ({ ...previous, reason }))
  }

  const updateAdminNote = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const adminNote = event.target.value
    setFormState(previous => ({ ...previous, adminNote }))
  }

  const handleForceComplete = async () => {
    if (!validateForceComplete() || !formState.reason) return

    setActiveAction('force')
    setResult(null)

    try {
      const data = await forceCompleteSubscriptionPayment(
        invoiceValue,
        formState.reason,
        formState.adminNote
      )

      const resultState: ResultState = {
        success: data.success === true,
        data,
        error: toNullableError(data.error)
      }

      setResult(resultState)

      if (data.success) {
        toast.success(UI_TEXT.SUCCESS.FORCE_COMPLETE)
        setFormState(INITIAL_FORM_STATE)
      } else {
        toast.error(data.error || UI_TEXT.ERROR.FORCE_COMPLETE_FAILED)
      }
    } catch (error) {
      setResult(handleError(error, UI_TEXT.ERROR.NETWORK_ERROR))
    } finally {
      setActiveAction(null)
    }
  }

  const handleCheckStatus = async () => {
    if (!validateForm()) return

    setActiveAction('check')

    try {
      const data = await checkSubscriptionPayment(invoiceValue)

      const resultState: ResultState = {
        success: !data.error,
        data,
        error: toNullableError(data.error)
      }

      setResult(resultState)

      if (data.is_completed) {
        toast.success(UI_TEXT.SUCCESS.STATUS_CHECK)
      } else {
        toast(`Payment status: ${data.payment_status}`)
      }
    } catch (error) {
      setResult(handleError(error, UI_TEXT.ERROR.STATUS_CHECK_FAILED))
    } finally {
      setActiveAction(null)
    }
  }

  return (
    <div className={STYLES.CONTAINER}>
      <div className={STYLES.MAX_WIDTH}>
        <div className={STYLES.HEADER}>
          <h1 className={STYLES.TITLE}>{UI_TEXT.PAGE_TITLE}</h1>
          <p className={STYLES.SUBTITLE}>{UI_TEXT.PAGE_SUBTITLE}</p>
        </div>

        <div className={STYLES.FORM_SECTION}>
          <div className="space-y-6">
            <div>
              <label className={STYLES.LABEL}>
                {UI_TEXT.INVOICE_LABEL} <span className={STYLES.REQUIRED_ASTERISK}>*</span>
              </label>
              <input
                type="text"
                value={formState.invoice}
                onChange={updateInvoice}
                placeholder={UI_TEXT.INVOICE_PLACEHOLDER}
                className={STYLES.INPUT}
                disabled={isLoading}
              />
            </div>

            <div>
              <label className={STYLES.LABEL}>
                {UI_TEXT.REASON_LABEL} <span className={STYLES.REQUIRED_ASTERISK}>*</span>
              </label>
              <select
                value={formState.reason}
                onChange={updateReason}
                title="Select reason for force completion"
                className={STYLES.SELECT}
                disabled={isLoading}
              >
                <option value="">{UI_TEXT.REASON_PLACEHOLDER}</option>
                {FORCE_COMPLETE_REASONS.map(reason => (
                  <option key={reason.value} value={reason.value}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={STYLES.LABEL}>{UI_TEXT.NOTE_LABEL}</label>
              <textarea
                value={formState.adminNote}
                onChange={updateAdminNote}
                placeholder={UI_TEXT.NOTE_PLACEHOLDER}
                rows={3}
                className={STYLES.TEXTAREA}
                disabled={isLoading}
              />
            </div>

            <div className={STYLES.BUTTON_CONTAINER}>
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={!canCheckStatus}
                className={`${STYLES.BUTTON_BASE} ${STYLES.BUTTON_CHECK}`}
              >
                {activeAction === 'check' ? (
                  <RefreshCw className={`${ICON_SIZES.SMALL} animate-spin`} />
                ) : (
                  <RefreshCw className={ICON_SIZES.SMALL} />
                )}
                {UI_TEXT.CHECK_STATUS_BUTTON}
              </button>

              <button
                type="button"
                onClick={handleForceComplete}
                disabled={!canForceComplete}
                className={`${STYLES.BUTTON_BASE} ${STYLES.BUTTON_FORCE}`}
              >
                {activeAction === 'force' ? (
                  <RefreshCw className={`${ICON_SIZES.SMALL} animate-spin`} />
                ) : (
                  <AlertTriangle className={ICON_SIZES.SMALL} />
                )}
                {UI_TEXT.FORCE_COMPLETE_BUTTON}
              </button>
            </div>
          </div>
        </div>

        {result && (
          <div className={STYLES.RESULT_SECTION}>
            <h3 className={STYLES.RESULT_HEADER}>
              {result.success ? (
                <CheckCircle className={`${ICON_SIZES.SMALL} text-green-400`} />
              ) : (
                <AlertTriangle className={`${ICON_SIZES.SMALL} text-red-400`} />
              )}
              {UI_TEXT.RESULT_TITLE}
            </h3>

            <div className={STYLES.RESULT_CONTENT}>
              <pre className={STYLES.RESULT_PRE}>
                {JSON.stringify(result.data || { error: result.error }, null, 2)}
              </pre>
            </div>
          </div>
        )}

        <div className={STYLES.WARNING_SECTION}>
          <div className={STYLES.WARNING_CONTENT}>
            <AlertTriangle className={STYLES.WARNING_ICON} />
            <div>
              <h4 className={STYLES.WARNING_TITLE}>{UI_TEXT.WARRANTY_TITLE}</h4>
              <p className={STYLES.WARNING_TEXT}>{UI_TEXT.WARRANTY_TEXT}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
