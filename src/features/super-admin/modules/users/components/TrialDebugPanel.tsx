'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Bug, Download, Play, RefreshCw, Trash2, X } from 'lucide-react'
import {
  debugTrialUser,
  testTrialDeactivation,
  checkTrialDeactivationHealth,
  getStoredTrialErrors,
  clearStoredTrialErrors
} from '@/lib/trial-debug'

interface TrialDebugPanelProps {
  userId: string
  userEmail: string
  isTrialActive: boolean
}

type DebugResult = Awaited<ReturnType<typeof debugTrialUser>>
type TestResult = Awaited<ReturnType<typeof testTrialDeactivation>>
type HealthResult = Awaited<ReturnType<typeof checkTrialDeactivationHealth>>

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Unknown error'

export function TrialDebugPanel({ userId, userEmail, isTrialActive }: TrialDebugPanelProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null)
  const [testResult, setTestResult] = useState<TestResult | null>(null)
  const [healthResult, setHealthResult] = useState<HealthResult | null>(null)

  const handleDebugUser = async () => {
    setIsLoading(true)
    try {
      const result = await debugTrialUser(userId)
      setDebugResult(result)
      toast.success('Debug info collected!')
    } catch (error) {
      toast.error(`Debug failed: ${getErrorMessage(error)}`)
    } finally {
      setIsLoading(false)
    }
  }

  const handleTestDeactivation = async () => {
    setIsLoading(true)
    try {
      const result = await testTrialDeactivation(userId)
      setTestResult(result)

      if (result.success) {
        toast.success('Test completed successfully!')
      } else {
        toast.error(`Test failed: ${result.error}`)
      }
    } catch (error) {
      toast.error(`Test failed: ${getErrorMessage(error)}`)
    } finally {
      setIsLoading(false)
    }
  }

  const handleHealthCheck = async () => {
    setIsLoading(true)
    try {
      const result = await checkTrialDeactivationHealth()
      setHealthResult(result)

      if (result.healthy) {
        toast.success('System health check passed!')
      } else {
        toast.warning(`Health check found ${result.issues.length} issue(s)`)
      }
    } catch (error) {
      toast.error(`Health check failed: ${getErrorMessage(error)}`)
    } finally {
      setIsLoading(false)
    }
  }

  const handleDownloadErrors = () => {
    const errors = getStoredTrialErrors()

    if (!errors.length) {
      toast.info('No stored errors to download')
      return
    }

    const dataStr = JSON.stringify(errors, null, 2)
    const dataBlob = new Blob([dataStr], { type: 'application/json' })
    const url = URL.createObjectURL(dataBlob)

    const link = document.createElement('a')
    link.href = url
    link.download = `trial-errors-${new Date().toISOString().split('T')[0]}.json`
    link.click()

    URL.revokeObjectURL(url)
    toast.success('Error log downloaded!')
  }

  const handleClearErrors = () => {
    clearStoredTrialErrors()
    toast.success('Error log cleared!')
  }

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
        title="Debug Trial"
      >
        <Bug className="w-4 h-4" />
      </button>
    )
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-slate-700">
          <div>
            <h2 className="text-xl font-bold text-white">Trial Debug Panel</h2>
            <p className="text-slate-400 text-sm">User: {userEmail}</p>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
            title="Close"
          >
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            <button
              onClick={handleDebugUser}
              disabled={isLoading}
              className="flex items-center justify-center gap-2 p-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              <Bug className="w-4 h-4" />
              Debug User
            </button>

            <button
              onClick={handleTestDeactivation}
              disabled={isLoading || !isTrialActive}
              className="flex items-center justify-center gap-2 p-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              <Play className="w-4 h-4" />
              Test Deactivation
            </button>

            <button
              onClick={handleHealthCheck}
              disabled={isLoading}
              className="flex items-center justify-center gap-2 p-3 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Health Check
            </button>

            <button
              onClick={handleDownloadErrors}
              className="flex items-center justify-center gap-2 p-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              Download Errors
            </button>
          </div>

          <div className="mb-6">
            <button
              onClick={handleClearErrors}
              className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Clear Error Log
            </button>
          </div>

          <div className="space-y-6">
            {debugResult && (
              <div>
                <h3 className="text-lg font-semibold text-white mb-3">Debug Information</h3>
                <div className="bg-slate-900 rounded-lg p-4 overflow-x-auto">
                  <pre className="text-sm text-slate-300">
                    {JSON.stringify(debugResult, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            {testResult && (
              <div>
                <h3 className="text-lg font-semibold text-white mb-3">
                  Test Result: {testResult.success ? ' Success' : ' Failed'}
                </h3>

                <div className="bg-slate-900 rounded-lg p-4 mb-4">
                  <h4 className="font-medium text-white mb-2">Test Steps:</h4>
                  <div className="space-y-1">
                    {testResult.steps.map((step: string, index: number) => (
                      <div key={index} className="text-sm text-slate-300 font-mono">
                        {step}
                      </div>
                    ))}
                  </div>
                </div>

                {testResult.error && (
                  <div className="bg-red-900/20 border border-red-700 rounded-lg p-4">
                    <h4 className="font-medium text-red-400 mb-2">Error:</h4>
                    <p className="text-sm text-red-300">{testResult.error}</p>
                  </div>
                )}

                {testResult.debugInfo && (
                  <div className="bg-slate-900 rounded-lg p-4">
                    <h4 className="font-medium text-white mb-2">Debug Info:</h4>
                    <pre className="text-xs text-slate-300 overflow-x-auto">
                      {JSON.stringify(testResult.debugInfo, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {healthResult && (
              <div>
                <h3 className="text-lg font-semibold text-white mb-3">
                  System Health: {healthResult.healthy ? ' Healthy' : 'Issues Found'}
                </h3>

                {healthResult.issues.length > 0 && (
                  <div className="bg-yellow-900/20 border border-yellow-700 rounded-lg p-4 mb-4">
                    <h4 className="font-medium text-yellow-400 mb-2">Issues:</h4>
                    <ul className="space-y-1">
                      {healthResult.issues.map((issue: string, index: number) => (
                        <li key={index} className="text-sm text-yellow-300">• {issue}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {healthResult.recommendations.length > 0 && (
                  <div className="bg-blue-900/20 border border-blue-700 rounded-lg p-4">
                    <h4 className="font-medium text-blue-400 mb-2">Recommendations:</h4>
                    <ul className="space-y-1">
                      {healthResult.recommendations.map((rec: string, index: number) => (
                        <li key={index} className="text-sm text-blue-300">• {rec}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {isLoading && (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
              <span className="ml-3 text-slate-400">Processing...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
