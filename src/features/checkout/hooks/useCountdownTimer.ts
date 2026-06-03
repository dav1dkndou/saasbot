import { useState, useEffect, useCallback } from 'react'

const SECOND_IN_MS = 1000

const toRemainingSeconds = (expiresAt: string): number => {
  const expiresAtTimestamp = new Date(expiresAt).getTime()

  if (!Number.isFinite(expiresAtTimestamp)) {
    return 0
  }

  const remaining = Math.floor((expiresAtTimestamp - Date.now()) / SECOND_IN_MS)
  return Math.max(0, remaining)
}

export function useCountdownTimer(expiresAt: string | undefined) {
  const [timeLeft, setTimeLeft] = useState<number>(0)

  useEffect(() => {
    if (!expiresAt) {
      setTimeLeft(0)
      return
    }

    const syncTimeLeft = () => {
      setTimeLeft(toRemainingSeconds(expiresAt))
    }

    syncTimeLeft()

    const timer = window.setInterval(syncTimeLeft, SECOND_IN_MS)

    return () => {
      window.clearInterval(timer)
    }
  }, [expiresAt])

  const formatTime = useCallback((seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }, [])

  return {
    timeLeft,
    formattedTime: formatTime(timeLeft),
    isExpired: timeLeft <= 0,
  }
}
