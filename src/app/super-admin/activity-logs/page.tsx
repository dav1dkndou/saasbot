'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { Activity, Search, Download, Calendar, User, Shield, AlertTriangle, CheckCircle, XCircle, Clock, TestTube, type LucideIcon } from 'lucide-react'
import { useActivityLogs, useActivityStats } from '@/features/super-admin'
import { TestActivityLogs } from './components/TestActivityLogs'
import { withAppBasePath } from '@/lib/url-utils'

interface ActivityFilters {
  search: string
  action: string
  resource_type: string
  user_id: string
  date_from: string
  date_to: string
}

type ActionStyle = {
  icon: LucideIcon
  color: string
  bg: string
}

const ACTION_STYLES: ActionStyle[] = [
  { icon: User, color: 'text-blue-400', bg: 'bg-blue-500/20' },
  { icon: AlertTriangle, color: 'text-red-400', bg: 'bg-red-500/20' },
  { icon: CheckCircle, color: 'text-green-400', bg: 'bg-green-500/20' },
  { icon: XCircle, color: 'text-red-400', bg: 'bg-red-500/20' },
  { icon: Shield, color: 'text-purple-400', bg: 'bg-purple-500/20' },
]

const defaultActionStyle: ActionStyle = { icon: Activity, color: 'text-slate-400', bg: 'bg-slate-500/20' }

const EMPTY_FILTERS: ActivityFilters = {
  search: '',
  action: '',
  resource_type: '',
  user_id: '',
  date_from: '',
  date_to: ''
}

export default function ActivityLogsPage() {
  const [filters, setFilters] = useState<ActivityFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [activeTab, setActiveTab] = useState<'logs' | 'testing'>('logs')

  const filteredParams = useMemo(
    () => Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    [filters]
  )

  const { data, isLoading, error } = useActivityLogs({
    page,
    limit: 20,
    ...filteredParams
  })

  const { data: stats } = useActivityStats()

  const getActionStyle = useCallback((action: string): ActionStyle => {
    if (action.includes('login') || action.includes('logout')) {
      return ACTION_STYLES[0]
    }
    if (action.includes('security') || action.includes('violation')) {
      return ACTION_STYLES[1]
    }
    if (action.includes('create') || action.includes('upgrade')) {
      return ACTION_STYLES[2]
    }
    if (action.includes('delete') || action.includes('cancel')) {
      return ACTION_STYLES[3]
    }
    if (action.includes('superadmin')) {
      return ACTION_STYLES[4]
    }
    return defaultActionStyle
  }, [])

  const formatDate = useCallback((dateString: string) => {
    return new Date(dateString).toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }, [])

  const exportLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        ...filteredParams,
        export: 'true'
      })
      const response = await fetch(`${withAppBasePath('/api/super-admin/activity-logs')}?${params}`)
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `activity-logs-${new Date().toISOString()}.csv`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      console.error('Error exporting logs:', error)
    }
  }, [filteredParams])

  const clearFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS)
  }, [])

  useEffect(() => {
    setPage(1)
  }, [filters])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2">
            Activity Logs
          </h1>
          <p className="text-slate-400">Monitor all user activities and system events</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={exportLogs}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 bg-slate-800/60 p-1 rounded-xl border border-slate-700/50">
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
            activeTab === 'logs'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
          }`}
        >
          <Activity className="w-4 h-4" />
          Activity Logs
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('testing')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
            activeTab === 'testing'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
          }`}
        >
          <TestTube className="w-4 h-4" />
          Testing
        </button>
      </div>

      {activeTab === 'testing' && (
        <TestActivityLogs />
      )}

      {activeTab === 'logs' && (
        <>
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-500/20 rounded-lg">
                    <Clock className="w-4 h-4 text-green-400" />
                  </div>
                  <div>
                    <p className="text-slate-400 text-sm">Today</p>
                    <p className="text-white font-semibold">{stats.today || 0}</p>
                  </div>
                </div>
              </div>
              
              <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-500/20 rounded-lg">
                    <Calendar className="w-4 h-4 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-slate-400 text-sm">Yesterday</p>
                    <p className="text-white font-semibold">{stats.yesterday || 0}</p>
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-purple-500/20 rounded-lg">
                    <Activity className="w-4 h-4 text-purple-400" />
                  </div>
                  <div>
                    <p className="text-slate-400 text-sm">This Week</p>
                    <p className="text-white font-semibold">{stats.week || 0}</p>
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-yellow-500/20 rounded-lg">
                    <Calendar className="w-4 h-4 text-yellow-400" />
                  </div>
                  <div>
                    <p className="text-slate-400 text-sm">This Month</p>
                    <p className="text-white font-semibold">{stats.month || 0}</p>
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-500/20 rounded-lg">
                    <Activity className="w-4 h-4 text-slate-400" />
                  </div>
                  <div>
                    <p className="text-slate-400 text-sm">Total</p>
                    <p className="text-white font-semibold">{stats.total || 0}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Filters</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">Search</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search actions, descriptions, users..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    className="w-full pl-10 pr-4 py-2 bg-slate-700/50 border border-slate-600 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">Action</label>
                <select
                  value={filters.action}
                  onChange={(e) => setFilters({ ...filters, action: e.target.value })}
                  className="w-full px-4 py-2 bg-slate-700/50 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Actions</option>
                  {data?.filters?.actions?.map(action => (
                    <option key={action} value={action}>{action}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">Resource Type</label>
                <select
                  value={filters.resource_type}
                  onChange={(e) => setFilters({ ...filters, resource_type: e.target.value })}
                  className="w-full px-4 py-2 bg-slate-700/50 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Types</option>
                  {data?.filters?.resourceTypes?.map(type => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">From Date</label>
                <input
                  type="date"
                  value={filters.date_from}
                  onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
                  className="w-full px-4 py-2 bg-slate-700/50 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">To Date</label>
                <input
                  type="date"
                  value={filters.date_to}
                  onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
                  className="w-full px-4 py-2 bg-slate-700/50 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={clearFilters}
                  className="w-full px-4 py-2 bg-slate-600 hover:bg-slate-500 text-white rounded-xl transition-colors"
                >
                  Clear Filters
                </button>
              </div>
            </div>
          </div>

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl overflow-hidden">
            {isLoading ? (
              <div className="p-12 text-center text-slate-400">Loading...</div>
            ) : error ? (
              <div className="p-12 text-center text-red-400">Error loading logs</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-700/50">
                      <th className="text-left p-4 text-slate-400 font-medium">Action</th>
                      <th className="text-left p-4 text-slate-400 font-medium">User</th>
                      <th className="text-left p-4 text-slate-400 font-medium">Resource</th>
                      <th className="text-left p-4 text-slate-400 font-medium">Description</th>
                      <th className="text-left p-4 text-slate-400 font-medium">IP Address</th>
                      <th className="text-left p-4 text-slate-400 font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.logs?.map((log) => {
                      const style = getActionStyle(log.action)
                      const Icon = style.icon
                      return (
                        <tr key={log.id} className="border-b border-slate-700/30 hover:bg-slate-700/30">
                          <td className="p-4">
                            <div className="flex items-center gap-2">
                              <div className={`p-2 ${style.bg} rounded-lg`}>
                                <Icon className={`w-4 h-4 ${style.color}`} />
                              </div>
                              <span className="text-white font-medium">{log.action}</span>
                            </div>
                          </td>
                          <td className="p-4">
                            <div>
                              <p className="text-white">{log.profiles?.full_name || 'Unknown'}</p>
                              <p className="text-slate-400 text-sm">{log.profiles?.email}</p>
                            </div>
                          </td>
                          <td className="p-4 text-slate-300">
                            {log.resource_type || '-'}
                          </td>
                          <td className="p-4 text-slate-300 max-w-xs truncate">
                            {log.description || '-'}
                          </td>
                          <td className="p-4 text-slate-400">
                            {log.ip_address || '-'}
                          </td>
                          <td className="p-4 text-slate-400 text-sm whitespace-nowrap">
                            {formatDate(log.created_at)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {data?.pagination && (
            <div className="flex items-center justify-between">
              <p className="text-slate-400">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={!data.pagination.hasPrevPage}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-lg"
                >
                  Previous
                </button>
                <button
                  onClick={() => setPage(p => p + 1)}
                  disabled={!data.pagination.hasNextPage}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-lg"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
