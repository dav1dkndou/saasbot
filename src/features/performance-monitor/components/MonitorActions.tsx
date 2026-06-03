interface MonitorActionsProps {
  onClearCache: () => void
  onRefresh: () => void
}

type ActionConfig = {
  label: string
  onClick: () => void
  className: string
}

const ACTIONS_WRAPPER_CLASS = 'flex gap-2'
const ACTION_BUTTON_BASE_CLASS = 'flex-1 px-3 py-2 text-white text-xs rounded-lg transition-colors'
const CLEAR_CACHE_BUTTON_CLASS = `${ACTION_BUTTON_BASE_CLASS} bg-slate-700 hover:bg-slate-600`
const REFRESH_BUTTON_CLASS = `${ACTION_BUTTON_BASE_CLASS} bg-blue-600 hover:bg-blue-500`

export function MonitorActions({ onClearCache, onRefresh }: MonitorActionsProps) {
  const actions: ActionConfig[] = [
    {
      label: 'Clear Cache',
      onClick: onClearCache,
      className: CLEAR_CACHE_BUTTON_CLASS,
    },
    {
      label: 'Refresh',
      onClick: onRefresh,
      className: REFRESH_BUTTON_CLASS,
    },
  ]

  return (
    <div className={ACTIONS_WRAPPER_CLASS}>
      {actions.map((action) => (
        <button key={action.label} onClick={action.onClick} className={action.className}>
          {action.label}
        </button>
      ))}
    </div>
  )
}
