import { AlertCircle, CheckCircle, Clock, XCircle } from 'lucide-react'
import type { StatusMeta, TransactionStatus } from './types'

const STATUS_META: Record<TransactionStatus, StatusMeta> = {
  completed: {
    colorClass: 'bg-green-500/20 text-green-300 border-green-500/30',
    icon: <CheckCircle className="w-4 h-4 text-green-400" />,
    label: 'Selesai',
  },
  pending: {
    colorClass: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
    icon: <Clock className="w-4 h-4 text-yellow-400" />,
    label: 'Pending',
  },
  failed: {
    colorClass: 'bg-red-500/20 text-red-300 border-red-500/30',
    icon: <XCircle className="w-4 h-4 text-red-400" />,
    label: 'Gagal',
  },
  cancelled: {
    colorClass: 'bg-gray-500/20 text-gray-300 border-gray-500/30',
    icon: <AlertCircle className="w-4 h-4 text-gray-400" />,
    label: 'Dibatalkan',
  },
}

export function getStatusMeta(status: TransactionStatus): StatusMeta {
  return STATUS_META[status]
}
