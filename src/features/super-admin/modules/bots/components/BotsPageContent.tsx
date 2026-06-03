import { SuperAdminGuard } from '@/features/super-admin'
import { Bot, BotsFilter } from '../api/fetchServerBots'

interface BotsPageContentProps {
  bots: Bot[]
  total: number
  page: number
  size: number
  searchParams: BotsFilter
}

export function BotsPageContent({ bots, total, page, size, searchParams }: BotsPageContentProps) {
  const pages = Math.max(1, Math.ceil(total / (size ?? 25)))
  
  const q = (k: string, v: string) => {
    const sp = new URLSearchParams(Object.entries(searchParams as Record<string, string>).filter(([_, val]) => val))
    if (v) sp.set(k, v)
    else sp.delete(k)
    return `?${sp.toString()}`
  }

  return (
    <SuperAdminGuard>
      <div className="space-y-6 sm:space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 sm:mb-2">Bots Overview</h1>
            <p className="text-slate-400 text-sm sm:text-base">Monitor and manage all bots on the platform</p>
          </div>
          <div className="px-3 py-1 bg-blue-500/20 text-blue-400 rounded-full text-sm font-medium border border-blue-500/30">
            {bots.length} Bots
          </div>
        </div>

        <div className="rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm">
          <form method="GET" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div className="flex flex-col space-y-1">
              <label className="text-xs text-slate-400 font-medium" htmlFor="statusSel">Status</label>
              <select id="statusSel" name="status" defaultValue={searchParams.status || 'all'} className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors">
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="suspended">Suspended</option>
                <option value="error">Error</option>
              </select>
            </div>
            <div className="flex flex-col space-y-1">
              <label className="text-xs text-slate-400 font-medium" htmlFor="actDate">Activity Since</label>
              <input id="actDate" name="activity" type="date" defaultValue={searchParams.activity || ''} className="w-full rounded-lg bg-slate-900/70 border border-slate-600/50 px-3 py-2 text-white text-sm focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/50 transition-colors" />
            </div>
            <div className="flex flex-col justify-end sm:col-span-2 lg:col-span-1">
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors flex items-center justify-center space-x-2">
                <span></span>
                <span>Apply Filters</span>
              </button>
            </div>
          </form>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 backdrop-blur-sm overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-slate-700/50">
            <h3 className="text-base sm:text-lg font-semibold text-white">Bot List</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">Monitor all bots and their activity status</p>
          </div>

          <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
            <table className="w-full text-xs sm:text-sm text-white min-w-[800px]">
              <thead className="bg-slate-900/50">
                <tr className="text-slate-300">
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Username</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden sm:table-cell">Name</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium">Status</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden md:table-cell">Webhook</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden lg:table-cell">Last Activity</th>
                  <th className="text-left py-3 sm:py-4 px-3 sm:px-6 font-medium hidden lg:table-cell">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {bots.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-4 px-3 sm:px-6">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                          
                        </div>
                        <div>
                          <div className="text-white font-medium">@{b.username}</div>
                          <div className="text-xs text-slate-400 sm:hidden">{b.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden sm:table-cell">
                      <div className="text-white font-medium">{b.name}</div>
                    </td>
                    <td className="py-4 px-3 sm:px-6">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium border ${
                        b.status === 'active'
                          ? 'bg-green-500/20 text-green-400 border-green-500/30'
                          : b.status === 'inactive'
                          ? 'bg-slate-500/20 text-slate-400 border-slate-500/30'
                          : b.status === 'suspended'
                          ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
                          : 'bg-red-500/20 text-red-400 border-red-500/30'
                      }`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden md:table-cell">
                      <div className="text-slate-300 text-sm truncate max-w-[200px]">
                        {b.webhook_url || '-'}
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden lg:table-cell">
                      <div className="text-slate-300 text-sm">
                        {b.last_activity_at ? new Date(b.last_activity_at).toLocaleString('id-ID') : '-'}
                      </div>
                    </td>
                    <td className="py-4 px-3 sm:px-6 hidden lg:table-cell">
                      <div className="text-slate-300 text-sm">
                        {new Date(b.created_at).toLocaleDateString('id-ID')}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="p-4 sm:p-6 border-t border-slate-700/50 bg-slate-900/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-0">
              <div className="flex items-center space-x-4">
                <span className="text-slate-400 text-xs sm:text-sm">
                  <span className="hidden sm:inline">Showing {((page || 1) - 1) * (size || 25) + 1} to {Math.min((page || 1) * (size || 25), total)} of {total} bots</span>
                  <span className="sm:hidden">{total} bots total</span>
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-3">
                <div className="flex items-center space-x-1">
                  <a
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      page <= 1
                        ? 'bg-slate-800/50 text-slate-500 cursor-not-allowed'
                        : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 hover:text-white'
                    }`}
                    href={page <= 1 ? '#' : q('page', String(Math.max(1, (page || 1) - 1)))}
                  >
                    Previous
                  </a>

                  <div className="flex items-center space-x-1 mx-3">
                    <span className="text-slate-400 text-sm">Page</span>
                    <span className="px-3 py-1 bg-blue-600/20 text-blue-400 rounded-lg text-sm font-medium border border-blue-500/30">
                      {page}
                    </span>
                    <span className="text-slate-400 text-sm">of {pages}</span>
                  </div>

                  <a
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      page >= pages
                        ? 'bg-slate-800/50 text-slate-500 cursor-not-allowed'
                        : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 hover:text-white'
                    }`}
                    href={page >= pages ? '#' : q('page', String(Math.min(pages, (page || 1) + 1)))}
                  >
                    Next
                  </a>
                </div>

                <div className="flex items-center space-x-2 sm:ml-6 sm:pl-6 sm:border-l border-slate-700/50">
                  <span className="text-slate-400 text-xs sm:text-sm">Show:</span>
                  <div className="flex items-center space-x-1">
                    {[10, 25, 50, 100].map(s => (
                      <a
                        key={s}
                        href={q('size', String(s))}
                        className={`px-2 sm:px-3 py-1 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                          (size || 25) === s
                            ? 'bg-blue-600 text-white border border-blue-500'
                            : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 hover:text-white border border-slate-600/50'
                        }`}
                      >
                        {s}
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SuperAdminGuard>
  )
}
