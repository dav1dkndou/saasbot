'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  TrendingUp,
  TrendingDown,
  Download,
  Search,
  Star,
  Eye,
  MessageCircle,
    User,
  Clock,
  Crown,
  DollarSign,
  MoreVertical,
  Edit3,
  Loader2,
  CreditCard,
  X,
  Check,
    RefreshCw,
  HelpCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { formatCurrency } from '@/lib/formatters'
import { createClientComponentSupabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth'
import { ResponsiveModal, } from '@/components/ResponsiveModal'
import {
  useSyncCustomers,
  useFetchCustomerBalance,
  useSendMessage,
  useUpdateCustomer,
  useExportCustomers
} from './hooks'
import { CustomerDetailModal } from './components/CustomerDetailModal'
import { SendMessageModal } from './components/SendMessageModal'

// Interface sesuai dengan struktur database table customers
interface Customer {
  id: string
  bot_id: string // Bot ID for isolation
  telegram_id: string
  telegram_user_id: string // Untuk compatibility dengan balance API
  username?: string
  first_name: string
  last_name?: string
  full_name: string
  phone?: string
  email?: string
  language_code: string
  total_orders: number
  total_spent: number
  last_interaction: string
  status: 'active' | 'blocked' | 'inactive'
  notes?: string
  block_reason?: string // Alasan diblokir
  created_at: string
  updated_at: string
  balance?: number
  // Computed fields untuk UI
  averageOrderValue: number
  firstOrderDate?: string
  lastOrderDate?: string
  favoriteProducts: string[]
}

const VIP_SPENT_THRESHOLD = 500000

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'Semua Status' },
  { value: 'active', label: 'Aktif' },
  { value: 'inactive', label: 'Tidak Aktif' },
  { value: 'vip', label: 'VIP' },
  { value: 'blocked', label: 'Diblokir' }
] as const

const SORT_OPTIONS = [
  { value: 'name', label: 'Urutkan: Nama' },
  { value: 'totalSpent', label: 'Urutkan: Total Belanja' },
  { value: 'totalOrders', label: 'Urutkan: Total Order' },
  { value: 'rating', label: 'Urutkan: Rating' }
] as const

function getStatusLabel(status: Customer['status']): string {
  switch (status) {
    case 'active':
      return 'Aktif'
    case 'inactive':
      return 'Tidak Aktif'
    case 'blocked':
      return 'Diblokir'
    default:
      return status
  }
}

function getCustomerRating(customer: Customer): number {
  const orderScore = Math.min(customer.total_orders / 20, 2)
  const spendScore = Math.min(customer.total_spent / 1_000_000, 2)
  const recencyDays = customer.last_interaction
    ? Math.floor((Date.now() - new Date(customer.last_interaction).getTime()) / (1000 * 60 * 60 * 24))
    : 365
  const recencyScore = recencyDays <= 7 ? 1 : recencyDays <= 30 ? 0.5 : 0
  return Math.min(5, Math.max(0, 1 + orderScore + spendScore + recencyScore))
}

export default function CustomersPage() {
  const { user } = useAuth()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTER_OPTIONS)[number]['value']>('all')
  const [sortBy, setSortBy] = useState<(typeof SORT_OPTIONS)[number]['value']>('totalSpent')
  const supabase = createClientComponentSupabase()

  // Balance management states
  const [balanceData, setBalanceData] = useState<{ [key: string]: { balance: number, total_spent: number } }>({})
  const [loadingBalances, setLoadingBalances] = useState<{ [key: string]: boolean }>({})
  const [syncLoading, setSyncLoading] = useState(false)

  // Customer action mutations
  const syncCustomersMutation = useSyncCustomers()
  const fetchBalanceMutation = useFetchCustomerBalance()
  const sendMessageMutation = useSendMessage()
  const updateCustomerMutation = useUpdateCustomer()
  const exportCustomersMutation = useExportCustomers()

  // Modal states
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [isMessageModalOpen, setIsMessageModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isExportLoading, setIsExportLoading] = useState(false)
  const [showMoreActions, setShowMoreActions] = useState<{ [key: string]: boolean }>({})
  const [showTutorialModal, setShowTutorialModal] = useState(false)

  // Message form states
  const [messageSending, setMessageSending] = useState(false)

  // Edit form states
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    username: '',
    phone: '',
    email: '',
    status: 'active' as 'active' | 'blocked' | 'inactive',
    notes: '',
    block_reason: '' // Alasan diblokir
  })
  const [editLoading, setEditLoading] = useState(false)

  // Block reason modal states
  const [isBlockReasonModalOpen, setIsBlockReasonModalOpen] = useState(false)
  const [blockReasonInput, setBlockReasonInput] = useState('')
  const [customerToBlock, setCustomerToBlock] = useState<Customer | null>(null)



  // Sync customers from Telegram bot interactions
  const handleSyncCustomers = async () => {
    try {
      setSyncLoading(true)
      const result = await syncCustomersMutation.mutateAsync()

      if (result.success) {
        // Refresh customer list
        await fetchCustomers()
      }
    } catch (error) {
      console.error(' [Customers] Sync error:', error)
    } finally {
      setSyncLoading(false)
    }
  }

  // Fetch customer balance
  const handleFetchCustomerBalance = useCallback(async (telegramUserId: string, botId: string) => {
    try {
      setLoadingBalances(prev => ({ ...prev, [telegramUserId]: true }))

      const result = await fetchBalanceMutation.mutateAsync({ telegramUserId, botId })

      if (result.success && result.data) {
        setBalanceData(prev => ({
          ...prev,
          [telegramUserId]: {
            balance: result.data?.balance || 0,
            total_spent: result.data?.total_spent || 0
          }
        }))
      }
    } catch (error) {
      console.error('Error fetching balance:', error)
    } finally {
      setLoadingBalances(prev => ({ ...prev, [telegramUserId]: false }))
    }
  }, [fetchBalanceMutation])

  // View customer details
  const handleViewCustomer = (customer: Customer) => {
    setSelectedCustomer(customer)
    setIsDetailModalOpen(true)
  }

  // Send message to customer
  const handleSendMessage = (customer: Customer) => {
    setSelectedCustomer(customer)
    setIsMessageModalOpen(true)
  }

  // Edit customer
  const handleEditCustomer = (customer: Customer) => {
    setSelectedCustomer(customer)
    setEditForm({
      first_name: customer.first_name || '',
      last_name: customer.last_name || '',
      username: customer.username || '',
      phone: customer.phone || '',
      email: customer.email || '',
      status: customer.status,
      notes: customer.notes || '',
      block_reason: customer.block_reason || '' // Alasan diblokir jika ada
    })
    setIsEditModalOpen(true)
  }


  // Submit edit customer
  const submitEdit = async () => {
    if (!selectedCustomer) return

    try {
      setEditLoading(true)

      await updateCustomerMutation.mutateAsync({
        customer_id: selectedCustomer.id,
        updates: editForm
      })

      setIsEditModalOpen(false)
      // Refresh customer list
      await fetchCustomers()
    } catch (error) {
      console.error('Update customer error:', error)
    } finally {
      setEditLoading(false)
    }
  }

  // Quick block/unblock customer
  const handleBlockCustomer = async (customer: Customer) => {
    const newStatus = customer.status === 'blocked' ? 'active' : 'blocked'

    // Jika akan memblokir, buka modal untuk input alasan
    if (newStatus === 'blocked') {
      setCustomerToBlock(customer)
      setBlockReasonInput('')
      setIsBlockReasonModalOpen(true)
      return
    }

    // Jika unblock, langsung proses
    await processBlockUnblock(customer, newStatus, '')
  }

  // Process block/unblock
  const processBlockUnblock = async (customer: Customer, newStatus: string, blockReason: string) => {
    const action = newStatus === 'blocked' ? 'memblokir' : 'membuka blokir'

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updateData: any = {
        customer_id: customer.id,
        status: newStatus
      }

      if (newStatus === 'blocked') {
        updateData.block_reason = blockReason
      } else {
        updateData.block_reason = '' // Clear reason saat unblock
      }

      const result = await updateCustomerMutation.mutateAsync({
        customer_id: customer.id,
        updates: updateData
      })

      if (result.success) {
        toast.success(`Berhasil ${action} customer!`, {
          description: `${customer.full_name} telah di${action}`
        })
        // Refresh customer list
        await fetchCustomers()
      }
    } catch (_error) {
      toast.error(`Gagal ${action} customer`, {
        description: 'Terjadi kesalahan koneksi'
      })
    }
  }

  // Export customers data
  const handleExportData = async () => {
    if (sortedCustomers.length === 0) {
      toast.error('Tidak ada data customer untuk diexport')
      return
    }

    try {
      setIsExportLoading(true)
      // Prepare data for export
      const exportData = sortedCustomers.map(customer => ({
        'Nama Lengkap': customer.full_name,
        'Username': customer.username || '-',
        'Telegram ID': customer.telegram_id,
        'Phone': customer.phone || '-',
        'Email': customer.email || '-',
        'Status': getStatusLabel(customer.status),
        'Total Order': customer.total_orders,
        'Total Belanja': customer.total_spent,
        'Rata-rata Nilai Order': customer.averageOrderValue,
        'Saldo': balanceData[customer.telegram_user_id]?.balance || 0,
        'Produk Favorit': customer.favoriteProducts.join(', ') || '-',
        'Terakhir Berinteraksi': customer.last_interaction
          ? new Date(customer.last_interaction).toLocaleDateString('id-ID')
          : '-',
        'Bergabung Sejak': new Date(customer.created_at).toLocaleDateString('id-ID'),
        'Notes': customer.notes || '-'
      }))

      // Use the exportCustomers mutation
      const result = await exportCustomersMutation.mutateAsync({
        customers: exportData,
        totalCustomers,
        activeCustomers,
        vipCustomers,
        totalRevenue,
        totalBalance
      })

      if (result.success && result.data) {
        const url = window.URL.createObjectURL(result.data)
        const a = document.createElement('a')
        a.style.display = 'none'
        a.href = url
        a.download = `customers-export-${new Date().toISOString().split('T')[0]}.xlsx`
        document.body.appendChild(a)
        a.click()

        // Cleanup
        setTimeout(() => {
          window.URL.revokeObjectURL(url)
          document.body.removeChild(a)
        }, 100)

        toast.success('Data berhasil diexport!', {
          description: `File Excel dengan ${exportData.length} customers telah diunduh`
        })
      }
    } catch (error) {
      console.error(' [Export] Export error:', error)
      toast.error('Gagal export data', {
        description: error instanceof Error ? error.message : 'Terjadi kesalahan saat export'
      })
    } finally {
      setIsExportLoading(false)
    }
  }

  // Toggle more actions dropdown
  const toggleMoreActions = (customerId: string) => {
    setShowMoreActions(prev => ({
      ...prev,
      [customerId]: !prev[customerId]
    }))
  }


  // Fetch customers data filtered by user's stores
  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      if (!user?.id) {
        throw new Error('User not authenticated')
      }

      // Get user's stores first to filter customers properly
      const { data: userStores, error: storesError } = await supabase
        .from('stores')
        .select('id')
        .eq('user_id', user.id)

      if (storesError) {
        throw new Error('Failed to fetch user stores: ' + storesError.message)
      }

      const storeIds = userStores?.map(store => store.id) || []

      if (storeIds.length === 0) {
        setCustomers([])
        return
      }

      // Get customers who have made orders in user's stores
      const { data: customerOrders, error: customerOrdersError } = await supabase
        .from('orders')
        .select('customer_id, telegram_user_id')
        .in('store_id', storeIds)
        .not('customer_id', 'is', null)

      if (customerOrdersError) {
        throw new Error('Failed to get customer orders: ' + customerOrdersError.message)
      }

      const uniqueCustomerIds = [...new Set(customerOrders?.map(c => c.customer_id).filter(Boolean))]

      if (uniqueCustomerIds.length === 0) {
        setCustomers([])
        return
      }

      // Get customers data filtered by customer IDs
      const { data: customersData, error: customersError } = await supabase
        .from('customers')
        .select('*')
        .in('id', uniqueCustomerIds)
        .order('total_spent', { ascending: false })

      if (customersError) {
        console.error(' [Customers] Database error:', customersError)
        throw new Error(`Database error: ${customersError.message}`)
      }

      if (!customersData || customersData.length === 0) {
        setCustomers([])
        return
      }

      // Get additional order data untuk setiap customer (filtered by user's stores)
      const enrichedCustomers: Customer[] = await Promise.all(
        customersData.map(async (customer) => {
          try {
            // Get orders untuk customer ini, but only from user's stores
            const { data: orders } = await supabase
              .from('orders')
              .select(`
                *,
                order_items (
                  *,
                  products (name, category)
                )
              `)
              .eq('customer_id', customer.id)
              .in('store_id', storeIds) // Filter by user's stores
              .order('created_at', { ascending: false })

            // Calculate real-time stats from orders (fallback jika DB column kosong)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const paidOrders = orders?.filter((order: any) => order.payment_status === 'paid') || []
            const calculatedTotalOrders = paidOrders.length
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const calculatedTotalSpent = paidOrders.reduce((sum: number, order: any) => sum + Number(order.total_amount || 0), 0)

            // Use calculated values if DB values are 0 or null
            const finalTotalOrders = customer.total_orders > 0 ? customer.total_orders : calculatedTotalOrders
            const finalTotalSpent = customer.total_spent > 0 ? customer.total_spent : calculatedTotalSpent

            // Calculate additional fields
            const orderDates = orders?.map(o => o.created_at) || []
            const products = new Set<string>()

            orders?.forEach(order => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              order.order_items?.forEach((item: any) => {
                if (item.products?.name) {
                  products.add(item.products.name)
                }
              })
            })

            const daysSinceLastOrder = customer.last_interaction
              ? Math.floor((Date.now() - new Date(customer.last_interaction).getTime()) / (1000 * 60 * 60 * 24))
              : 999

            // Determine status berdasarkan activity dan total spent
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            let status: 'active' | 'blocked' | 'inactive' = customer.status as any
            if (customer.status === 'active') {
              if (finalTotalSpent > VIP_SPENT_THRESHOLD) {
                status = 'active' // Keep as VIP in UI
              } else if (daysSinceLastOrder <= 7) {
                status = 'active'
              } else if (daysSinceLastOrder <= 30) {
                status = 'inactive'
              } else {
                status = 'inactive'
              }
            }

            return {
              id: customer.id,
              bot_id: customer.bot_id,
              telegram_id: customer.telegram_id.toString(),
              telegram_user_id: customer.telegram_id.toString(),
              username: customer.username,
              first_name: customer.first_name,
              last_name: customer.last_name,
              full_name: `${customer.first_name || ''} ${customer.last_name || ''}`.trim() ||
                customer.username ||
                `User ${customer.telegram_id.toString().slice(-4)}`,
              phone: customer.phone,
              email: customer.email,
              language_code: customer.language_code || 'id',
              total_orders: finalTotalOrders,
              total_spent: finalTotalSpent,
              last_interaction: customer.last_interaction,
              status,
              notes: customer.notes,
              created_at: customer.created_at,
              updated_at: customer.updated_at,
              balance: customer.balance || 0,
              // Computed fields
              averageOrderValue: finalTotalOrders > 0 ? (finalTotalSpent / finalTotalOrders) : 0,
              firstOrderDate: orderDates.length > 0 ? orderDates[orderDates.length - 1] : undefined,
              lastOrderDate: orderDates.length > 0 ? orderDates[0] : undefined,
              favoriteProducts: Array.from(products).slice(0, 3)
            }
          } catch (error) {
            console.error(`Error enriching customer ${customer.id}:`, error)
            // Return basic customer data if enrichment fails
            return {
              id: customer.id,
              bot_id: customer.bot_id,
              telegram_id: customer.telegram_id.toString(),
              telegram_user_id: customer.telegram_id.toString(),
              username: customer.username,
              first_name: customer.first_name,
              last_name: customer.last_name,
              full_name: `${customer.first_name || ''} ${customer.last_name || ''}`.trim() ||
                customer.username ||
                `User ${customer.telegram_id.toString().slice(-4)}`,
              phone: customer.phone,
              email: customer.email,
              language_code: customer.language_code || 'id',
              total_orders: 0,
              total_spent: 0,
              last_interaction: customer.last_interaction,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              status: customer.status as any,
              notes: customer.notes,
              created_at: customer.created_at,
              updated_at: customer.updated_at,
              balance: customer.balance || 0,
              averageOrderValue: 0,
              favoriteProducts: []
            }
          }
        })
      )

      setCustomers(enrichedCustomers)

    } catch (err) {
      console.error('Error fetching customers:', err)
      setError(err instanceof Error ? err.message : 'Gagal memuat data customers')
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    fetchCustomers()
  }, [fetchCustomers])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (!target.closest('.relative')) {
        setShowMoreActions({})
      }
    }

    document.addEventListener('click', handleClickOutside)
    return () => {
      document.removeEventListener('click', handleClickOutside)
    }
  }, [])

  // Fetch balance untuk semua customers setelah customers dimuat
  useEffect(() => {
    if (customers.length > 0) {
      customers.forEach(customer => {
        handleFetchCustomerBalance(customer.telegram_user_id, customer.bot_id)
      })
    }
  }, [customers, handleFetchCustomerBalance])

  // Filter customers berdasarkan search dan status
  const filteredCustomers = customers.filter(customer => {
    const matchesSearch = customer.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      customer.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      customer.telegram_id.includes(searchTerm) ||
      customer.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      customer.last_name?.toLowerCase().includes(searchTerm.toLowerCase())

    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'vip' ? customer.total_spent > VIP_SPENT_THRESHOLD : customer.status === statusFilter)

    return matchesSearch && matchesStatus
  })

  // Sort customers berdasarkan pilihan
  const sortedCustomers = [...filteredCustomers].sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.full_name.localeCompare(b.full_name)
      case 'totalSpent':
        return b.total_spent - a.total_spent
      case 'totalOrders':
        return b.total_orders - a.total_orders
      case 'rating':
        // Sort by last order date as rating proxy
        const bDate = b.lastOrderDate ? new Date(b.lastOrderDate).getTime() : 0
        const aDate = a.lastOrderDate ? new Date(a.lastOrderDate).getTime() : 0
        return bDate - aDate
      default:
        return b.total_spent - a.total_spent
    }
  })

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active': return <User className="w-3 h-3" />
      case 'inactive': return <Clock className="w-3 h-3" />
      case 'blocked': return <X className="w-3 h-3" />
      default: return <User className="w-3 h-3" />
    }
  }

  // Loading state
  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
          <span className="ml-2 text-white/70">Memuat data customers...</span>
        </div>
      </div>
    )
  }

  // Error state
  if (error) {
    return (
      <div className="p-6 space-y-6">
        <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-6 text-center">
          <h3 className="text-red-400 font-semibold mb-2">Error</h3>
          <p className="text-red-300">{error}</p>
          <button
            onClick={() => {
              setError(null)
              setLoading(true)
              fetchCustomers()
            }}
            className="mt-4 bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    )
  }

  // Stats - Menggunakan data akurat dari database
  const totalCustomers = customers.length
  const activeCustomers = customers.filter(c => c.status === 'active').length
  const vipCustomers = customers.filter(c => c.total_spent > VIP_SPENT_THRESHOLD).length
  const totalRevenue = customers.reduce((sum, c) => sum + c.total_spent, 0)
  // Total saldo dari kolom balance di database customers, bukan dari balanceData
  const totalBalance = customers.reduce((sum, c) => sum + (c.balance || 0), 0)

  // Calculate growth percentage from last month
  const now = new Date()
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59)

  const lastMonthCustomers = customers.filter(c => {
    const createdAt = new Date(c.created_at)
    return createdAt >= lastMonthStart && createdAt <= lastMonthEnd
  })

  const _thisMonthCustomers = customers.filter(c => {
    const createdAt = new Date(c.created_at)
    return createdAt >= new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const activeGrowth = lastMonthCustomers.filter(c => c.status === 'active').length > 0
    ? ((activeCustomers - lastMonthCustomers.filter(c => c.status === 'active').length) / lastMonthCustomers.filter(c => c.status === 'active').length * 100)
    : 0

  const totalGrowth = lastMonthCustomers.length > 0
    ? ((totalCustomers - lastMonthCustomers.length) / lastMonthCustomers.length * 100)
    : 0

  const _vipGrowth = lastMonthCustomers.filter(c => c.total_spent > VIP_SPENT_THRESHOLD).length > 0
    ? ((vipCustomers - lastMonthCustomers.filter(c => c.total_spent > VIP_SPENT_THRESHOLD).length) / lastMonthCustomers.filter(c => c.total_spent > VIP_SPENT_THRESHOLD).length * 100)
    : 0

  const lastMonthRevenue = lastMonthCustomers.reduce((sum, c) => sum + c.total_spent, 0)
  const revenueGrowth = lastMonthRevenue > 0
    ? ((totalRevenue - lastMonthRevenue) / lastMonthRevenue * 100)
    : 0

  return (
    <div className="min-h-screen p-3 sm:p-4 lg:p-6">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6 lg:space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl xs:text-2xl sm:text-3xl lg:text-4xl font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent leading-tight">
              Customer Management
            </h1>
            <p className="text-gray-400 mt-1 sm:mt-2 text-xs sm:text-sm lg:text-base">Kelola dan pantau data customer</p>
          </div>

          <div className="flex flex-col xs:flex-row gap-2 sm:gap-3">
            <button
              type="button"
              onClick={handleSyncCustomers}
              disabled={syncLoading}
              className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:cursor-not-allowed text-white px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
            >
              {syncLoading ? (
                <RefreshCw className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 animate-spin flex-shrink-0" />
              ) : (
                <RefreshCw className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0" />
              )}
              <span className="hidden xs:inline">{syncLoading ? 'Syncing...' : 'Sync'}</span>
              <span className="xs:hidden">{syncLoading ? 'Sync...' : 'Sync'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportData}
              disabled={isExportLoading || customers.length === 0}
              className="bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:cursor-not-allowed text-white px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
            >
              {isExportLoading ? (
                <Loader2 className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 animate-spin flex-shrink-0" />
              ) : (
                <Download className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0" />
              )}
              <span className="hidden xs:inline">{isExportLoading ? 'Exporting...' : 'Export Data'}</span>
              <span className="xs:hidden">{isExportLoading ? 'Export...' : 'Export'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTutorialModal(true)}
              className="bg-slate-700/60 hover:bg-slate-700/80 text-white/90 border border-slate-600/50 px-3 xs:px-4 sm:px-6 py-2 xs:py-2.5 sm:py-3 rounded-lg sm:rounded-xl font-medium transition-all duration-300 flex items-center justify-center gap-2 text-xs xs:text-sm sm:text-base min-h-[40px] touch-target"
              aria-label="Buka panduan customers"
            >
              <HelpCircle className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 flex-shrink-0" />
              <span className="hidden xs:inline">Tutorial</span>
              <span className="xs:hidden">Bantuan</span>
            </button>
          </div>
        </div>

        <ResponsiveModal
          isOpen={showTutorialModal}
          onClose={() => setShowTutorialModal(false)}
          title="Panduan Customers"
          size="lg"
          contentClassName="space-y-4"
        >
          <div className="space-y-3 text-sm text-white/80">
            <p>Kelola data customer dengan efektif:</p>
            <ul className="list-disc list-inside space-y-2">
              <li>Gunakan Search untuk mencari nama atau username.</li>
              <li>Filter berdasarkan status (Aktif, Inactive, VIP, Blocked).</li>
              <li>Urutkan berdasarkan Nama, Total Belanja, Total Order, atau Rating.</li>
              <li>Klik ikon mata untuk melihat detail customer dan riwayat.</li>
            </ul>
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3">
              <p className="text-blue-300">Tips: Sinkronisasi dari bot untuk memperbarui data terbaru.</p>
            </div>
          </div>
        </ResponsiveModal>
        {/* Stats Cards - 4 cards total */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
          <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Customer</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{totalCustomers.toLocaleString()}</p>
              </div>
              <User className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 flex-shrink-0" />
            </div>
            <div className="flex items-center gap-2 mt-3 sm:mt-4">
              {totalGrowth >= 0 ? (
                <>
                  <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                  <span className="text-green-400 text-xs sm:text-sm truncate">+{totalGrowth.toFixed(1)}% dari bulan lalu</span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                  <span className="text-red-400 text-xs sm:text-sm truncate">{totalGrowth.toFixed(1)}% dari bulan lalu</span>
                </>
              )}
            </div>
          </div>

          <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-gray-400 text-xs sm:text-sm truncate">Customer Aktif</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{activeCustomers.toLocaleString()}</p>
              </div>
              <Crown className="w-6 h-6 sm:w-8 sm:h-8 text-green-400 flex-shrink-0" />
            </div>
            <div className="flex items-center gap-2 mt-3 sm:mt-4">
              {activeGrowth >= 0 ? (
                <>
                  <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                  <span className="text-green-400 text-xs sm:text-sm truncate">
                    +{activeGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                  <span className="text-red-400 text-xs sm:text-sm truncate">
                    {activeGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              )}
            </div>
          </div>

          {/* <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-gray-400 text-xs sm:text-sm truncate">VIP Customer</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{vipCustomers.toLocaleString()}</p>
              </div>
              <Crown className="w-6 h-6 sm:w-8 sm:h-8 text-yellow-400 flex-shrink-0" />
            </div>
            <div className="flex items-center gap-2 mt-3 sm:mt-4">
              {vipGrowth >= 0 ? (
                <>
                  <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                  <span className="text-green-400 text-xs sm:text-sm truncate">
                    +{vipGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                  <span className="text-red-400 text-xs sm:text-sm truncate">
                    {vipGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              )}
            </div>
          </div> */}

          <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Revenue</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{formatCurrency(totalRevenue)}</p>
              </div>
              <DollarSign className="w-6 h-6 sm:w-8 sm:h-8 text-green-400 flex-shrink-0" />
            </div>
            <div className="flex items-center gap-2 mt-3 sm:mt-4">
              {revenueGrowth >= 0 ? (
                <>
                  <TrendingUp className="w-3 h-3 sm:w-4 sm:h-4 text-green-400 flex-shrink-0" />
                  <span className="text-green-400 text-xs sm:text-sm truncate">
                    +{revenueGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-3 h-3 sm:w-4 sm:h-4 text-red-400 flex-shrink-0" />
                  <span className="text-red-400 text-xs sm:text-sm truncate">
                    {revenueGrowth.toFixed(1)}% dari bulan lalu
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-gray-400 text-xs sm:text-sm truncate">Total Saldo</p>
                <p className="text-lg sm:text-xl lg:text-2xl font-bold text-white mt-1 truncate">{formatCurrency(totalBalance)}</p>
              </div>
              <CreditCard className="w-6 h-6 sm:w-8 sm:h-8 text-blue-400 flex-shrink-0" />
            </div>
            <div className="flex items-center gap-2 mt-3 sm:mt-4">
              <Clock className="w-3 h-3 sm:w-4 sm:h-4 text-blue-400 flex-shrink-0" />
              <span className="text-blue-400 text-xs sm:text-sm truncate">Real-time balance</span>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl p-4 sm:p-6 border border-slate-700/50 card-responsive">
          <div className="flex flex-col space-y-3 sm:space-y-4 lg:space-y-0 lg:flex-row lg:items-center lg:gap-4">
            {/* Search */}
            <div className="relative flex-1 order-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4 sm:w-5 sm:h-5" />
              <input
                type="text"
                placeholder="Cari customer atau username..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl pl-9 sm:pl-10 pr-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm sm:text-base min-h-[40px]"
              />
            </div>

            {/* Filter & Sort Container */}
            <div className="grid grid-cols-2 gap-2 sm:gap-3 order-2 lg:order-2 w-full lg:w-auto lg:flex lg:flex-row">
              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as (typeof STATUS_FILTER_OPTIONS)[number]['value'])}
                className="bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs sm:text-sm min-h-[40px] w-full lg:w-auto lg:min-w-[160px]"
                title="Filter berdasarkan status"
                aria-label="Filter status customer"
              >
                {STATUS_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>

              {/* Sort */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as (typeof SORT_OPTIONS)[number]['value'])}
                className="bg-slate-800/50 border border-slate-600/50 text-white rounded-lg sm:rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-xs sm:text-sm min-h-[40px] w-full lg:w-auto lg:min-w-[180px]"
                title="Urutkan berdasarkan"
                aria-label="Urutkan customer"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Customer Table */}
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-xl sm:rounded-2xl border border-slate-700/50 overflow-hidden card-responsive">
          <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
            <table className="w-full min-w-[320px] xs:min-w-[480px] sm:min-w-[640px] lg:min-w-[800px]">
              <thead className="bg-slate-700/50">
                <tr>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Customer</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden sm:table-cell">Status</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Orders</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Total Spent</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden lg:table-cell">Saldo</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider hidden xl:table-cell">Rating</th>
                  <th className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {sortedCustomers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-slate-700/30 transition-colors">
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                      <div className="flex items-center gap-2 xs:gap-3">
                        <div className="w-6 h-6 xs:w-8 xs:h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                          <User className="w-3 h-3 xs:w-4 xs:h-4 sm:w-5 sm:h-5 text-white" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-white font-medium text-xs xs:text-sm sm:text-base truncate">{customer.full_name}</div>
                          <div className="text-gray-400 text-xs truncate">
                            {customer.username ? `@${customer.username}` : `ID: ${customer.telegram_id.slice(-8)}`}
                          </div>
                          <div className="text-gray-500 text-xs flex items-center gap-1 mt-1 sm:hidden">
                            <span className={`inline-block w-1.5 h-1.5 xs:w-2 xs:h-2 rounded-full ${customer.status === 'active' ? 'bg-green-400' :
                              customer.status === 'blocked' ? 'bg-red-400' : 'bg-gray-400'
                              }`}></span>
                            <span>{getStatusLabel(customer.status)}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden sm:table-cell">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium ${customer.status === 'active' ? 'bg-green-500/20 text-green-300 border border-green-500/30' :
                        customer.status === 'inactive' ? 'bg-gray-500/20 text-gray-300 border border-gray-500/30' :
                          'bg-red-500/20 text-red-300 border border-red-500/30'
                        }`}>
                        {getStatusIcon(customer.status)}
                        <span className="hidden md:inline">
                          {getStatusLabel(customer.status)}
                        </span>
                      </span>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                      <div className="text-white font-medium text-xs xs:text-sm sm:text-base">{customer.total_orders}</div>
                      <div className="text-gray-400 text-xs hidden sm:block">Avg: {formatCurrency(customer.averageOrderValue)}</div>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                      <div className="text-white font-medium text-xs xs:text-sm sm:text-base">{formatCurrency(customer.total_spent)}</div>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden lg:table-cell">
                      <div className="space-y-1">
                        {loadingBalances[customer.telegram_user_id] ? (
                          <div className="flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                            <span className="text-gray-400 text-xs">Loading...</span>
                          </div>
                        ) : (
                          <div className="text-white font-medium text-sm">
                            {formatCurrency(balanceData[customer.telegram_user_id]?.balance || 0)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4 hidden xl:table-cell">
                      <div className="flex items-center gap-1">
                        <Star className="w-3 h-3 sm:w-4 sm:h-4 text-yellow-400 fill-current" />
                        <span className="text-white text-sm">{getCustomerRating(customer).toFixed(1)}</span>
                      </div>
                    </td>
                    <td className="px-2 xs:px-3 sm:px-4 lg:px-6 py-2 xs:py-3 sm:py-4">
                      <div className="flex items-center gap-1 relative">
                        <button
                          type="button"
                          onClick={() => handleViewCustomer(customer)}
                          className="p-1 xs:p-1.5 sm:p-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-md sm:rounded-lg transition-all duration-300 touch-target"
                          title="Lihat detail customer"
                        >
                          <Eye className="w-3 h-3 xs:w-4 xs:h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendMessage(customer)}
                          className="p-1 xs:p-1.5 sm:p-2 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded-md sm:rounded-lg transition-all duration-300 hidden sm:block touch-target"
                          title="Kirim pesan"
                        >
                          <MessageCircle className="w-3 h-3 xs:w-4 xs:h-4" />
                        </button>
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => toggleMoreActions(customer.id)}
                            className="p-1 xs:p-1.5 sm:p-2 bg-gray-500/20 hover:bg-gray-500/30 text-gray-400 rounded-md sm:rounded-lg transition-all duration-300 touch-target"
                            title="Menu lainnya"
                          >
                            <MoreVertical className="w-3 h-3 xs:w-4 xs:h-4" />
                          </button>

                          {showMoreActions[customer.id] && (
                            <div className="absolute right-0 top-full mt-2 w-40 xs:w-48 bg-slate-800 border border-slate-600 rounded-lg shadow-lg z-50">
                              <div className="py-2">
                                <button
                                  onClick={() => {
                                    handleSendMessage(customer)
                                    setShowMoreActions({})
                                  }}
                                  className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-gray-300 hover:bg-slate-700/50 flex items-center gap-2 sm:hidden"
                                >
                                  <MessageCircle className="w-3 h-3 xs:w-4 xs:h-4" />
                                  <span className="truncate">Kirim Pesan</span>
                                </button>
                                <button
                                  onClick={() => {
                                    handleEditCustomer(customer)
                                    setShowMoreActions({})
                                  }}
                                  className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-gray-300 hover:bg-slate-700/50 flex items-center gap-2"
                                >
                                  <Edit3 className="w-3 h-3 xs:w-4 xs:h-4" />
                                  <span className="truncate">Edit Customer</span>
                                </button>
                                <button
                                  onClick={() => {
                                    handleBlockCustomer(customer)
                                    setShowMoreActions({})
                                  }}
                                  className="w-full px-3 xs:px-4 py-2 text-left text-xs xs:text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                                >
                                  {customer.status === 'blocked' ? (
                                    <>
                                      <Check className="w-3 h-3 xs:w-4 xs:h-4" />
                                      <span className="truncate">Unblock Customer</span>
                                    </>
                                  ) : (
                                    <>
                                      <X className="w-3 h-3 xs:w-4 xs:h-4" />
                                      <span className="truncate">Block Customer</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Customer Detail Modal */}
        <CustomerDetailModal
          customer={selectedCustomer}
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          onSendMessage={(customer) => {
            setIsDetailModalOpen(false)
            handleSendMessage(customer)
          }}
          onEditCustomer={(customer) => {
            setIsDetailModalOpen(false)
            handleEditCustomer(customer)
          }}
          balanceData={selectedCustomer ? balanceData[selectedCustomer.telegram_user_id] : undefined}
          loadingBalance={selectedCustomer ? loadingBalances[selectedCustomer.telegram_user_id] : false}
        />

        {/* Send Message Modal */}
        <SendMessageModal
          customer={selectedCustomer}
          isOpen={isMessageModalOpen}
          onClose={() => setIsMessageModalOpen(false)}
          onSend={async (message: string) => {
            if (!selectedCustomer) return
            setMessageSending(true)
            try {
              const { data: bot } = await supabase
                .from('bots')
                .select('telegram_token')
                .eq('id', selectedCustomer.bot_id)
                .single()

              if (!bot?.telegram_token) {
                toast.error('Bot tidak ditemukan untuk customer ini')
                return
              }

              await sendMessageMutation.mutateAsync({
                customer_id: selectedCustomer.id,
                message: message.trim(),
                bot_token: bot.telegram_token
              })

              setIsMessageModalOpen(false)
            } catch (error) {
              console.error('Send message error:', error)
            } finally {
              setMessageSending(false)
            }
          }}
          sending={messageSending}
        />

        {/* Edit Customer Modal */}
        <ResponsiveModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          title={`Edit Customer - ${selectedCustomer?.full_name}`}
          size="lg"
        >
          <div className="space-y-6">
            {/* Personal Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white">Informasi Personal</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Nama Depan
                  </label>
                  <input
                    type="text"
                    value={editForm.first_name}
                    onChange={(e) => setEditForm(prev => ({ ...prev, first_name: e.target.value }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Nama depan customer"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Nama Belakang
                  </label>
                  <input
                    type="text"
                    value={editForm.last_name}
                    onChange={(e) => setEditForm(prev => ({ ...prev, last_name: e.target.value }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="Nama belakang customer"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Username Telegram
                  </label>
                  <input
                    type="text"
                    value={editForm.username}
                    onChange={(e) => setEditForm(prev => ({ ...prev, username: e.target.value }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="@username"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Nomor Telepon
                  </label>
                  <input
                    type="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="+62xxx"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="email@example.com"
                  />
                </div>
              </div>
            </div>

            {/* Account Settings */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white">Pengaturan Akun</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Status
                  </label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm(prev => ({ ...prev, status: e.target.value as 'active' | 'blocked' | 'inactive' }))}
                    className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Tidak Aktif</option>
                    <option value="blocked">Diblokir</option>
                  </select>
                </div>
                {editForm.status === 'blocked' && (
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      Alasan Diblokir
                    </label>
                    <input
                      type="text"
                      value={editForm.block_reason}
                      onChange={(e) => setEditForm(prev => ({ ...prev, block_reason: e.target.value }))}
                      className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Contoh: Spam, Pelanggaran aturan, dll"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Catatan
              </label>
              <textarea
                value={editForm.notes}
                onChange={(e) => setEditForm(prev => ({ ...prev, notes: e.target.value }))}
                rows={3}
                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                placeholder="Catatan internal tentang customer ini..."
              />
            </div>

            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3">
              <p className="text-yellow-500 text-sm">
                Perubahan akan langsung tersimpan ke database. Pastikan data sudah benar.
              </p>
            </div>

            {/* Actions */}
            <div className="flex gap-3 pt-4 border-t border-slate-700">
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Batal
              </button>
              <button
                onClick={submitEdit}
                disabled={editLoading}
                className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
              >
                {editLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Perubahan</span>
                )}
              </button>
            </div>
          </div>
        </ResponsiveModal>

        {/* Block Reason Modal */}
        <ResponsiveModal
          isOpen={isBlockReasonModalOpen}
          onClose={() => setIsBlockReasonModalOpen(false)}
          title="Blokir Customer"
          size="md"
        >
          <div className="space-y-4">
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
              <p className="text-red-400 text-sm">
                Anda akan memblokir <strong>{customerToBlock?.full_name}</strong>
              </p>
              <p className="text-gray-400 text-xs mt-2">
                Customer tidak akan bisa menggunakan bot sampai diaktifkan kembali.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Alasan Memblokir <span className="text-red-400">*</span>
              </label>
              <textarea
                value={blockReasonInput}
                onChange={(e) => setBlockReasonInput(e.target.value)}
                rows={3}
                className="w-full bg-slate-800/50 border border-slate-600/50 text-white rounded-lg px-4 py-3 focus:ring-2 focus:ring-red-500 focus:border-transparent resize-none"
                placeholder="Contoh: Spam berulang, Pelanggaran aturan, Penyalahgunaan bot, dll"
                required
              />
              <p className="text-gray-500 text-xs mt-1">
                Alasan ini akan dikirim ke customer via notifikasi Telegram
              </p>
            </div>

            <div className="flex gap-3 pt-4 border-t border-slate-700">
              <button
                onClick={() => setIsBlockReasonModalOpen(false)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-white px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  if (!blockReasonInput.trim()) {
                    toast.error('Alasan blokir harus diisi')
                    return
                  }
                  if (customerToBlock) {
                    setIsBlockReasonModalOpen(false)
                    await processBlockUnblock(customerToBlock, 'blocked', blockReasonInput)
                  }
                }}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
              >
                <X className="w-4 h-4" />
                <span>Blokir Customer</span>
              </button>
            </div>
          </div>
        </ResponsiveModal>

      </div>
    </div>
  )
}
