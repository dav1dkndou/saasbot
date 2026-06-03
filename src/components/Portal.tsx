'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

type PortalContainerRecord = {
  element: HTMLElement
  refs: number
}

const portalContainerCache = new Map<string, PortalContainerRecord>()

function createPortalContainer(containerId: string, zIndex: number) {
  const portalContainer = document.createElement('div')
  portalContainer.id = containerId
  portalContainer.className = 'portal-container'
  portalContainer.style.position = 'fixed'
  portalContainer.style.top = '0'
  portalContainer.style.left = '0'
  portalContainer.style.width = '100vw'
  portalContainer.style.height = '100vh'
  portalContainer.style.pointerEvents = 'none'
  portalContainer.style.zIndex = zIndex.toString()
  portalContainer.style.overflow = 'hidden'
  document.body.appendChild(portalContainer)
  return portalContainer
}

function getOrCreatePortalContainer(containerId: string, zIndex: number) {
  const cached = portalContainerCache.get(containerId)
  if (cached) {
    cached.refs += 1
    return cached.element
  }

  const existingContainer = document.getElementById(containerId)
  const element = existingContainer || createPortalContainer(containerId, zIndex)
  portalContainerCache.set(containerId, { element, refs: 1 })
  return element
}

function releasePortalContainer(containerId: string) {
  const cached = portalContainerCache.get(containerId)
  if (!cached) {
    return
  }

  cached.refs -= 1
  if (cached.refs > 0) {
    return
  }

  if (cached.element.children.length === 0 && cached.element.parentNode) {
    cached.element.parentNode.removeChild(cached.element)
  }

  portalContainerCache.delete(containerId)
}

interface PortalProps {
  children: React.ReactNode
  containerId?: string
  className?: string
  zIndex?: number
}

export function Portal({
  children,
  containerId = 'modal-portal',
  className = '',
  zIndex = 999999
}: PortalProps) {
  const [container, setContainer] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const portalContainer = getOrCreatePortalContainer(containerId, zIndex)
    setContainer(portalContainer)

    return () => {
      releasePortalContainer(containerId)
    }
  }, [containerId, zIndex])

  if (!container) {
    return null
  }

  return createPortal(
    <div className={`pointer-events-auto ${className}`}>
      {children}
    </div>,
    container
  )
}

export function ModalPortal({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <Portal
      containerId="modal-portal"
      zIndex={999999}
      className={`fixed inset-0 ${className}`}
    >
      {children}
    </Portal>
  )
}

export function DropdownPortal({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <Portal
      containerId="dropdown-portal"
      zIndex={999998}
      className={className}
    >
      {children}
    </Portal>
  )
}
