import React from 'react';
import { CheckCircle, AlertTriangle, XCircle, Activity } from 'lucide-react';
import type { PositionType, StatusType } from '../types';

const STATUS_ICON_CLASS = 'w-4 h-4';

const STATUS_ICONS: Record<StatusType, React.ReactElement> = {
  good: <CheckCircle className={`${STATUS_ICON_CLASS} text-green-400`} />,
  warning: <AlertTriangle className={`${STATUS_ICON_CLASS} text-yellow-400`} />,
  critical: <XCircle className={`${STATUS_ICON_CLASS} text-red-400`} />,
};

const DEFAULT_STATUS_ICON = <Activity className={`${STATUS_ICON_CLASS} text-gray-400`} />;

const STATUS_COLOR_CLASSES: Record<StatusType, string> = {
  good: 'border-green-500/30 bg-green-500/10',
  warning: 'border-yellow-500/30 bg-yellow-500/10',
  critical: 'border-red-500/30 bg-red-500/10',
};

const DEFAULT_STATUS_COLOR_CLASS = 'border-gray-500/30 bg-gray-500/10';

const MEMORY_BAR_COLOR_CLASSES: Record<StatusType, string> = {
  critical: 'bg-red-400',
  warning: 'bg-yellow-400',
  good: 'bg-green-400',
};

const DEFAULT_MEMORY_BAR_COLOR_CLASS = 'bg-gray-400';

const POSITION_CLASSES: Record<PositionType, string> = {
  'top-right': 'top-4 right-4',
  'top-left': 'top-4 left-4',
  'bottom-right': 'bottom-4 right-4',
  'bottom-left': 'bottom-4 left-4',
};

const DEFAULT_POSITION: PositionType = 'bottom-right';

function resolvePosition(position: string): PositionType {
  if (position in POSITION_CLASSES) {
    return position as PositionType;
  }

  return DEFAULT_POSITION;
}

export function getStatusIcon(status: StatusType) {
  return STATUS_ICONS[status] || DEFAULT_STATUS_ICON;
}

export function getStatusColor(status: StatusType): string {
  return STATUS_COLOR_CLASSES[status] || DEFAULT_STATUS_COLOR_CLASS;
}

export function getMemoryBarColor(status: StatusType): string {
  return MEMORY_BAR_COLOR_CLASSES[status] || DEFAULT_MEMORY_BAR_COLOR_CLASS;
}

export function getPositionClasses(position: string): string {
  const resolvedPosition = resolvePosition(position);
  return POSITION_CLASSES[resolvedPosition];
}
