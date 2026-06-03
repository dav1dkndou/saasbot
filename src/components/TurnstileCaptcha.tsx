'use client'

import { useEffect, useRef } from 'react'

interface TurnstileCaptchaProps {
  onSuccess: (token: string) => void
  sitekey?: string
}

type TurnstileWidgetId = string

interface TurnstileRenderOptions {
  sitekey: string
  callback: (token: string) => void
  'error-callback'?: () => void
  'expired-callback'?: () => void
  theme?: 'light' | 'dark' | 'auto'
  retry?: 'auto' | 'never'
  'retry-interval'?: number
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => TurnstileWidgetId
  reset: (widgetId: TurnstileWidgetId) => void
  remove?: (widgetId: TurnstileWidgetId) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let turnstileScriptPromise: Promise<TurnstileApi | null> | null = null

function loadTurnstileScript(): Promise<TurnstileApi | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null)
  }

  if (window.turnstile) {
    return Promise.resolve(window.turnstile)
  }

  if (turnstileScriptPromise) {
    return turnstileScriptPromise
  }

  turnstileScriptPromise = new Promise((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]')

    const resolveWhenReady = () => {
      resolve(window.turnstile ?? null)
    }

    if (existingScript) {
      if (window.turnstile) {
        resolve(window.turnstile)
        return
      }

      existingScript.addEventListener('load', resolveWhenReady, { once: true })
      existingScript.addEventListener('error', () => resolve(null), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.defer = true
    script.dataset.turnstile = 'true'
    script.onload = resolveWhenReady
    script.onerror = () => resolve(null)
    document.head.appendChild(script)
  })

  return turnstileScriptPromise
}

export function TurnstileCaptcha({ onSuccess, sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '' }: TurnstileCaptchaProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<TurnstileWidgetId | null>(null)
  const isMountedRef = useRef(false)
  const onSuccessRef = useRef(onSuccess)

  onSuccessRef.current = onSuccess

  useEffect(() => {
    isMountedRef.current = true

    if (!sitekey) {
      return () => {
        isMountedRef.current = false
      }
    }

    let cancelled = false

    void loadTurnstileScript().then((turnstile) => {
      if (cancelled || !isMountedRef.current || !turnstile || !containerRef.current) {
        return
      }

      if (widgetIdRef.current) {
        if (turnstile.remove) {
          turnstile.remove(widgetIdRef.current)
          widgetIdRef.current = null
        } else {
          turnstile.reset(widgetIdRef.current)
          return
        }
      }

      const widgetId = turnstile.render(containerRef.current, {
        sitekey,
        callback: (token: string) => {
          if (isMountedRef.current) {
            onSuccessRef.current(token)
          }
        },
        'error-callback': () => {
          if (!widgetIdRef.current) return
          turnstile.reset(widgetIdRef.current)
        },
        'expired-callback': () => {
          if (!widgetIdRef.current) return
          turnstile.reset(widgetIdRef.current)
        },
        theme: 'dark',
        retry: 'auto',
        'retry-interval': 5000,
      })

      widgetIdRef.current = widgetId
    })

    return () => {
      cancelled = true
      isMountedRef.current = false

      if (!window.turnstile || !widgetIdRef.current) {
        return
      }

      if (window.turnstile.remove) {
        window.turnstile.remove(widgetIdRef.current)
      } else {
        window.turnstile.reset(widgetIdRef.current)
      }

      widgetIdRef.current = null
    }
  }, [sitekey])

  if (!sitekey) return null

  return (
    <div className="flex justify-center py-4">
      <div ref={containerRef} />
    </div>
  )
}
