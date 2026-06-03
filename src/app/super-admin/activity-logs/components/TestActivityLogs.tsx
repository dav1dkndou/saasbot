'use client'

import { useState } from 'react'
import { Play, CheckCircle, XCircle, Clock, AlertTriangle } from 'lucide-react'

type TestSubResult = {
  success: boolean
  action: string
  error?: string
}

interface TestResult {
  success: boolean
  error?: string
  message: string
  testId?: string
  results?: TestSubResult[]
}

interface TestResults {
  [key: string]: TestResult
}

type RecentLogEntry = {
  created_at: string
  action: string
  resource_type?: string | null
  description?: string | null
}

type ActivityTestResponse = {
  success: boolean
  error?: string
  results?: TestResults
  recentLogs?: RecentLogEntry[]
}

export function TestActivityLogs() {
  const [testing, setTesting] = useState(false)
  const [results, setResults] = useState<TestResults | null>(null)
  const [recentLogs, setRecentLogs] = useState<RecentLogEntry[]>([])

  const runTests = async (testType: string = 'all') => {
    setTesting(true)
    setResults(null)
    setRecentLogs([])

    try {
      const response = await fetch('/api/test/activity-logs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          testType
        })
      })

      const data = (await response.json()) as ActivityTestResponse

      if (data.success) {
        setResults(data.results ?? null)
        setRecentLogs(data.recentLogs || [])
      } else {
        console.error('Test failed:', data.error)
      }
    } catch (error) {
      console.error('Test error:', error)
    } finally {
      setTesting(false)
    }
  }

  const getStatusIcon = (success: boolean) => {
    if (success) {
      return <CheckCircle className="w-5 h-5 text-green-400" />
    } else {
      return <XCircle className="w-5 h-5 text-red-400" />
    }
  }

  const testTypes = [
    { key: 'basic_logging', label: 'Basic Logging' },
    { key: 'authentication_logging', label: 'Authentication Logging' },
    { key: 'bot_management_logging', label: 'Bot Management Logging' },
    { key: 'subscription_logging', label: 'Subscription Logging' },
    { key: 'payment_logging', label: 'Payment Logging' },
    { key: 'product_logging', label: 'Product Logging' },
    { key: 'security_logging', label: 'Security Logging' }
  ]

  return (
    <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 border border-slate-700/50 rounded-2xl p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-blue-500/20 rounded-lg">
          <Play className="w-5 h-5 text-blue-400" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-white">Activity Logs Testing</h3>
          <p className="text-slate-400 text-sm">Test all activity logging functionality</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <button
          type="button"
          onClick={() => runTests('all')}
          disabled={testing}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-colors"
        >
          {testing ? (
            <>
              <Clock className="w-4 h-4 animate-spin" />
              Testing...
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              Run All Tests
            </>
          )}
        </button>

        {testTypes.slice(0, 3).map(test => (
          <button
            key={test.key}
            type="button"
            onClick={() => runTests(test.key)}
            disabled={testing}
            className="px-3 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors text-sm"
          >
            {test.label}
          </button>
        ))}
      </div>

      {results && (
        <div className="space-y-4">
          <h4 className="text-white font-medium">Test Results</h4>
          
          <div className="grid gap-3">
            {Object.entries(results).map(([testName, result]) => (
              <div key={testName} className="bg-slate-700/30 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <h5 className="text-white font-medium capitalize">
                    {testName.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                  </h5>
                  {getStatusIcon(result.success)}
                </div>
                
                <p className="text-slate-300 text-sm mb-2">{result.message}</p>
                
                {result.error && (
                  <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                    <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                    <p className="text-red-300 text-sm">{result.error}</p>
                  </div>
                )}

                {result.results && Array.isArray(result.results) && (
                  <div className="mt-3 space-y-2">
                    {result.results.map((subResult, index) => (
                      <div key={index} className="flex items-center gap-2 text-sm">
                        {getStatusIcon(subResult.success)}
                        <span className="text-slate-300">{subResult.action}</span>
                        {subResult.error && (
                          <span className="text-red-400">- {subResult.error}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {result.testId && (
                  <p className="text-slate-400 text-xs mt-2">Test ID: {result.testId}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {recentLogs.length > 0 && (
        <div className="mt-6">
          <h4 className="text-white font-medium mb-3">Recent Test Logs</h4>
          <div className="bg-slate-700/30 rounded-xl p-4 max-h-64 overflow-y-auto">
            <div className="space-y-2">
              {recentLogs.map((log, index) => (
                <div key={index} className="flex items-start gap-3 text-sm">
                  <span className="text-slate-400 font-mono text-xs mt-1">
                    {new Date(log.created_at).toLocaleTimeString()}
                  </span>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-blue-400 font-medium">{log.action}</span>
                      {log.resource_type && (
                        <span className="text-slate-500">({log.resource_type})</span>
                      )}
                    </div>
                    {log.description && (
                      <p className="text-slate-300 mt-1">{log.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 p-4 bg-blue-500/10 border border-blue-500/20 rounded-xl">
        <h5 className="text-blue-300 font-medium mb-2">Testing Instructions</h5>
        <ul className="text-blue-200 text-sm space-y-1">
          <li>Click &quot;Run All Tests&quot; to test all activity logging functionality</li>
          <li>Individual test buttons test specific logging categories</li>
          <li>Check the results to ensure all tests pass</li>
          <li>Recent logs show the actual log entries created during testing</li>
          <li>Green checkmarks indicate successful tests, red X marks indicate failures</li>
        </ul>
      </div>
    </div>
  )
}
