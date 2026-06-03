const WRAPPER_CLASS = 'min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center'
const CONTENT_CLASS = 'text-white text-lg'
const LOADING_LABEL = 'Loading...'

export function DashboardSelectionLoading() {
  return (
    <div className={WRAPPER_CLASS} role="status" aria-live="polite" aria-busy="true">
      <div className={CONTENT_CLASS}>{LOADING_LABEL}</div>
    </div>
  )
}
