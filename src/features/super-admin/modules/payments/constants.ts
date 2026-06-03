export const FORCE_COMPLETE_REASONS = [
  {
    value: 'tokopay_sync_issue',
    label: 'Tokopay sync issue - payment confirmed completed'
  },
  {
    value: 'api_timeout',
    label: 'API timeout - payment verified manually'
  },
  {
    value: 'webhook_failure',
    label: 'Webhook failure - payment confirmed by customer'
  },
  {
    value: 'customer_support',
    label: 'Customer support request - payment verified'
  },
  {
    value: 'system_maintenance',
    label: 'System maintenance - delayed processing'
  },
  {
    value: 'other',
    label: 'Other - see admin note'
  }
] as const

export type ForceCompleteReason = (typeof FORCE_COMPLETE_REASONS)[number]['value']

export const UI_TEXT = {
  PAGE_TITLE: 'Force Complete Payment',
  PAGE_SUBTITLE: 'Manually complete payments that are stuck due to API sync issues',

  INVOICE_LABEL: 'Invoice ID',
  INVOICE_PLACEHOLDER: 'e.g., SPY1756463502QH9V',
  REASON_LABEL: 'Reason for Force Completion',
  REASON_PLACEHOLDER: 'Select a reason...',
  NOTE_LABEL: 'Admin Note (Optional)',
  NOTE_PLACEHOLDER: 'Additional details about the force completion...',

  CHECK_STATUS_BUTTON: 'Check Status First',
  FORCE_COMPLETE_BUTTON: 'Force Complete Payment',
  RESULT_TITLE: 'Result',

  WARRANTY_TITLE: 'Important Warning',
  WARRANTY_TEXT: 'Force completing payments should only be done when you have verified that the payment was actually completed in the payment gateway (Tokopay) but failed to sync properly. Always check the payment status first and document the reason for force completion.',

  VALIDATION: {
    INVOICE_REQUIRED: 'Invoice is required',
    REASON_REQUIRED: 'Reason is required'
  },

  SUCCESS: {
    FORCE_COMPLETE: 'Payment force completed successfully!',
    STATUS_CHECK: 'Payment is already completed!'
  },

  ERROR: {
    FORCE_COMPLETE_FAILED: 'Failed to force complete payment',
    STATUS_CHECK_FAILED: 'Failed to check payment status',
    NETWORK_ERROR: 'Network error occurred'
  }
} as const

export const STYLES = {
  CONTAINER: 'min-h-screen bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 p-4 sm:p-6 lg:p-8',
  MAX_WIDTH: 'max-w-4xl mx-auto',

  HEADER: 'mb-8',
  FORM_SECTION: 'bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6 mb-6',
  RESULT_SECTION: 'bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-2xl p-6',
  WARNING_SECTION: 'mt-6 bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4',

  TITLE: 'text-3xl font-bold text-white mb-2',
  SUBTITLE: 'text-slate-400',
  LABEL: 'block text-sm font-medium text-slate-300 mb-2',
  REQUIRED_ASTERISK: 'text-red-400',

  INPUT: 'w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none',
  SELECT: 'w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white focus:border-blue-500 focus:outline-none',
  TEXTAREA: 'w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none',

  BUTTON_CONTAINER: 'flex flex-col sm:flex-row gap-4',
  BUTTON_BASE: 'flex items-center justify-center gap-2 px-6 py-3 rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  BUTTON_CHECK: 'bg-blue-500/20 text-blue-300 border-blue-500/30 hover:bg-blue-500/30',
  BUTTON_FORCE: 'bg-red-500/20 text-red-300 border-red-500/30 hover:bg-red-500/30',

  RESULT_HEADER: 'text-lg font-semibold text-white mb-4 flex items-center gap-2',
  RESULT_CONTENT: 'bg-slate-900/50 rounded-lg p-4',
  RESULT_PRE: 'text-sm text-slate-300 whitespace-pre-wrap overflow-x-auto',

  WARNING_CONTENT: 'flex items-start gap-3',
  WARNING_ICON: 'w-5 h-5 text-yellow-400 mt-0.5 flex-shrink-0',
  WARNING_TITLE: 'text-yellow-400 font-semibold mb-1',
  WARNING_TEXT: 'text-yellow-300 text-sm'
} as const

export const ICON_SIZES = {
  SMALL: 'w-5 h-5'
} as const
