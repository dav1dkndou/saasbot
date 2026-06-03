'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Clock, CheckCircle2, XCircle, Eye, Filter, RefreshCw, Download, Search, ChevronLeft, ChevronRight, CreditCard, ClipboardList } from 'lucide-react';
import { formatCurrency } from '@/lib/formatters';
import { toast } from 'sonner';
import { WithdrawalModals } from '@/features/super-admin';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { fetchWithdrawals, fetchWithdrawalStats, updateWithdrawalStatus, type WithdrawalRequest, type WithdrawalStats, type WithdrawalsResponse, type WithdrawalStatsResponse } from '@/features/super-admin/api/withdrawals';

const WITHDRAWALS_LIST_CACHE_TTL_MS = 30 * 1000
const WITHDRAWALS_STATS_CACHE_TTL_MS = 30 * 1000

type WithdrawalListCacheEntry = {
  data: WithdrawalsResponse
  expiresAt: number
}

type WithdrawalStatsCacheEntry = {
  data: WithdrawalStatsResponse
  expiresAt: number
}

const withdrawalsListCache = new Map<string, WithdrawalListCacheEntry>()
const pendingWithdrawalsListRequests = new Map<string, Promise<WithdrawalsResponse>>()

let withdrawalsStatsCache: WithdrawalStatsCacheEntry | null = null
let pendingWithdrawalsStatsRequest: Promise<WithdrawalStatsResponse> | null = null

export default function WithdrawalsPage() {
  const supabase = createClientComponentClient();
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [stats, setStats] = useState<WithdrawalStats>({
    total: 0,
    pending: 0,
    approved: 0,
    completed: 0,
    rejected: 0,
    totalAmount: 0,
    completedAmount: 0,
    pendingAmount: 0
  });
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [selectedWithdrawal, setSelectedWithdrawal] = useState<WithdrawalRequest | null>(null);
  const [actionModal, setActionModal] = useState<{
    show: boolean;
    type: 'approve' | 'complete' | 'reject';
    withdrawal: WithdrawalRequest | null;
  }>({
    show: false,
    type: 'approve',
    withdrawal: null
  });
  const [rejectionReason, setRejectionReason] = useState('');
  const [notes, setNotes] = useState('');

  const getWithdrawalsList = useCallback(async (): Promise<WithdrawalsResponse> => {
    const cacheKey = JSON.stringify({ status: selectedStatus, page: currentPage, limit: 10 })
    const now = Date.now()

    const cached = withdrawalsListCache.get(cacheKey)
    if (cached && cached.expiresAt > now) {
      return cached.data
    }

    const pending = pendingWithdrawalsListRequests.get(cacheKey)
    if (pending) {
      return pending
    }

    const request = (async () => {
      const data = await fetchWithdrawals({
        status: selectedStatus,
        page: currentPage,
        limit: 10
      })

      withdrawalsListCache.set(cacheKey, {
        data,
        expiresAt: Date.now() + WITHDRAWALS_LIST_CACHE_TTL_MS,
      })

      return data
    })()

    pendingWithdrawalsListRequests.set(cacheKey, request)

    try {
      return await request
    } finally {
      pendingWithdrawalsListRequests.delete(cacheKey)
    }
  }, [selectedStatus, currentPage])

  const getWithdrawalStats = useCallback(async (): Promise<WithdrawalStatsResponse> => {
    const now = Date.now()
    if (withdrawalsStatsCache && withdrawalsStatsCache.expiresAt > now) {
      return withdrawalsStatsCache.data
    }

    if (pendingWithdrawalsStatsRequest) {
      return pendingWithdrawalsStatsRequest
    }

    const request = (async () => {
      const data = await fetchWithdrawalStats()
      withdrawalsStatsCache = {
        data,
        expiresAt: Date.now() + WITHDRAWALS_STATS_CACHE_TTL_MS,
      }
      return data
    })()

    pendingWithdrawalsStatsRequest = request

    try {
      return await request
    } finally {
      pendingWithdrawalsStatsRequest = null
    }
  }, [])

  const loadWithdrawals = useCallback(async () => {
    try {
      setLoading(true);

      const data = await getWithdrawalsList()

      setWithdrawals(data.withdrawals || []);
      setTotalPages(data.pagination?.totalPages || 1);
    } catch (error) {
      console.error('Error loading withdrawals:', error);
      toast.error('Terjadi kesalahan saat memuat data');
    } finally {
      setLoading(false);
    }
  }, [getWithdrawalsList]);

  const loadStats = useCallback(async () => {
    try {
      const data = await getWithdrawalStats();
      setStats(
        data.stats || {
          total: 0,
          pending: 0,
          approved: 0,
          completed: 0,
          rejected: 0,
          totalAmount: 0,
          completedAmount: 0,
          pendingAmount: 0
        }
      );
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  }, [getWithdrawalStats]);

  useEffect(() => {
    loadWithdrawals();
    loadStats();
  }, [loadWithdrawals, loadStats]);

  const handleStatusUpdate = async (withdrawalId: string, status: string, rejectionReason?: string) => {
    try {
      setProcessing(withdrawalId);
      const authPromise = supabase.auth.getUser();
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Auth timeout')), 5000));

      let user: { id: string } | null = null;
      try {
        const result = await Promise.race([
          authPromise,
          timeoutPromise
        ]) as Awaited<typeof authPromise>
        user = result.data?.user ?? null;
      } catch (authError) {
        console.error('Auth error:', authError);
        toast.error('Session expired - please refresh page and login again');
        return;
      }

      if (!user) {
        toast.error('Unauthorized - please login again');
        return;
      }

      const result = await updateWithdrawalStatus({
        withdrawalId,
        status,
        notes,
        rejectionReason,
        processedBy: user.id
      });

      if (result.success) {
        withdrawalsStatsCache = null
        withdrawalsListCache.clear()
        toast.success(`Withdrawal berhasil ${status}`);
        setActionModal({ show: false, type: 'approve', withdrawal: null });
        setRejectionReason('');
        setNotes('');
        loadWithdrawals();
        loadStats();
      } else {
        toast.error(result.message || 'Gagal memproses withdrawal');
      }
    } catch (error) {
      console.error('Error updating withdrawal:', error);
      toast.error('Terjadi kesalahan saat memproses withdrawal');
    } finally {
      setProcessing(null);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="w-4 h-4 text-green-400" />;
      case 'approved':
        return <Clock className="w-4 h-4 text-blue-400" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-orange-400" />;
      case 'rejected':
        return <XCircle className="w-4 h-4 text-red-400" />;
      default:
        return <Clock className="w-4 h-4 text-gray-400" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'approved':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'pending':
        return 'bg-orange-100 text-orange-800 border-orange-200';
      case 'rejected':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'completed':
        return 'Selesai';
      case 'approved':
        return 'Disetujui';
      case 'pending':
        return 'Menunggu';
      case 'rejected':
        return 'Ditolak';
      default:
        return 'Unknown';
    }
  };

  const filteredWithdrawals = useMemo(
    () =>
      withdrawals.filter(
        withdrawal =>
          withdrawal.profiles?.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          withdrawal.profiles?.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          withdrawal.reference_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          withdrawal.bank_name?.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [withdrawals, searchTerm]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-3 text-white/70">
          <RefreshCw className="w-5 h-5 animate-spin" />
          <span>Memuat data withdrawal...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2 flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-white" />
            Withdraw Management
          </h1>
          <p className="text-white/60">Kelola permintaan withdraw dari user</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              loadWithdrawals();
              loadStats();
            }}
            className="flex items-center gap-2 px-4 py-2 bg-blue-500/20 border border-blue-500/30 rounded-xl text-blue-400 hover:bg-blue-500/30 transition-all duration-200">
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </button>
          <button type="button" className="flex items-center gap-2 px-4 py-2 bg-green-500/20 border border-green-500/30 rounded-xl text-green-400 hover:bg-green-500/30 transition-all duration-200">
            <Download className="w-4 h-4" />
            <span>Export</span>
          </button>
        </div>
      </div>

      
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 bg-orange-500/20 border border-orange-500/30 rounded-xl">
              <Clock className="w-6 h-6 text-orange-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold">Pending</h3>
              <p className="text-white/60 text-sm">{stats.pending} requests</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-white">{formatCurrency(stats.pendingAmount)}</div>
        </div>

        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 bg-blue-500/20 border border-blue-500/30 rounded-xl">
              <CheckCircle2 className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold">Approved</h3>
              <p className="text-white/60 text-sm">{stats.approved} requests</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-white">{stats.approved}</div>
        </div>

        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 bg-green-500/20 border border-green-500/30 rounded-xl">
              <CheckCircle2 className="w-6 h-6 text-green-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold">Completed</h3>
              <p className="text-white/60 text-sm">{stats.completed} requests</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-white">{formatCurrency(stats.completedAmount)}</div>
        </div>

        <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 bg-red-500/20 border border-red-500/30 rounded-xl">
              <XCircle className="w-6 h-6 text-red-400" />
            </div>
            <div>
              <h3 className="text-white font-semibold">Rejected</h3>
              <p className="text-white/60 text-sm">{stats.rejected} requests</p>
            </div>
          </div>
          <div className="text-2xl font-bold text-white">{stats.rejected}</div>
        </div>
      </div>

      
      <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row gap-4">
          
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-white/50" />
              <input type="text" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Cari user, email, reference, atau bank..." className="w-full pl-10 pr-4 py-2 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50" />
            </div>
          </div>

          
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-white/50" />
            <select value={selectedStatus} onChange={e => setSelectedStatus(e.target.value)} className="px-4 py-2 bg-slate-700/50 border border-slate-600/50 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50" title="Filter by status">
              <option value="all">Semua Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>
      </div>

      
      <div className="bg-slate-800/60 border border-slate-700/50 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-700/50 border-b border-slate-600/50">
              <tr>
                <th className="text-left p-4 text-white/70 font-medium">User</th>
                <th className="text-left p-4 text-white/70 font-medium">Bank Details</th>
                <th className="text-left p-4 text-white/70 font-medium">Amount</th>
                <th className="text-left p-4 text-white/70 font-medium">Status</th>
                <th className="text-left p-4 text-white/70 font-medium">Date</th>
                <th className="text-left p-4 text-white/70 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredWithdrawals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12">
                    <div className="flex justify-center mb-2">
                      <ClipboardList className="w-8 h-8 text-white/50" />
                    </div>

                    <p className="text-white/70">Tidak ada data withdrawal</p>
                    <p className="text-white/50 text-sm">Withdrawal requests akan muncul di sini</p>
                  </td>
                </tr>
              ) : (
                filteredWithdrawals.map(withdrawal => (
                  <tr key={withdrawal.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                    <td className="p-4">
                      <div>
                        <div className="text-white font-medium">{withdrawal.profiles?.full_name}</div>
                        <div className="text-white/60 text-sm">{withdrawal.profiles?.email}</div>
                        {withdrawal.reference_number && <div className="text-white/50 text-xs font-mono">{withdrawal.reference_number}</div>}
                      </div>
                    </td>
                    <td className="p-4">
                      <div>
                        <div className="text-white font-medium">{withdrawal.bank_name}</div>
                        <div className="text-white/60 text-sm">{withdrawal.account_number}</div>
                        <div className="text-white/50 text-sm">{withdrawal.account_name}</div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div>
                        <div className="text-white font-medium">{formatCurrency(withdrawal.amount)}</div>
                        <div className="text-red-400 text-sm">- {formatCurrency(withdrawal.admin_fee)}</div>
                        <div className="text-green-400 text-sm font-medium">{formatCurrency(withdrawal.net_amount)}</div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(withdrawal.status)}
                        <span className={`inline-block px-2 py-1 rounded-lg text-xs font-medium border ${getStatusColor(withdrawal.status)}`}>{getStatusText(withdrawal.status)}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div>
                        <div className="text-white/80 text-sm">{new Date(withdrawal.requested_at).toLocaleDateString('id-ID')}</div>
                        <div className="text-white/50 text-xs">{new Date(withdrawal.requested_at).toLocaleTimeString('id-ID')}</div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWithdrawal(withdrawal);
                            setShowDetailModal(true);
                          }}
                          className="p-2 bg-blue-500/20 border border-blue-500/30 rounded-lg text-blue-400 hover:bg-blue-500/30 transition-all duration-200"
                          title="View Details">
                          <Eye className="w-4 h-4" />
                        </button>

                        {withdrawal.status === 'pending' && (
                          <>
                            <button type="button" onClick={() => setActionModal({ show: true, type: 'approve', withdrawal })} disabled={processing === withdrawal.id} className="px-3 py-1 bg-green-500/20 border border-green-500/30 rounded-lg text-green-400 hover:bg-green-500/30 transition-all duration-200 text-sm disabled:opacity-50">
                              Approve
                            </button>
                            <button type="button" onClick={() => setActionModal({ show: true, type: 'reject', withdrawal })} disabled={processing === withdrawal.id} className="px-3 py-1 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 hover:bg-red-500/30 transition-all duration-200 text-sm disabled:opacity-50">
                              Reject
                            </button>
                          </>
                        )}

                        {withdrawal.status === 'approved' && (
                          <button type="button" onClick={() => setActionModal({ show: true, type: 'complete', withdrawal })} disabled={processing === withdrawal.id} className="px-3 py-1 bg-blue-500/20 border border-blue-500/30 rounded-lg text-blue-400 hover:bg-blue-500/30 transition-all duration-200 text-sm disabled:opacity-50">
                            Complete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        
        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-slate-700/30">
            <div className="text-white/60 text-sm">
              Page {currentPage} of {totalPages}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))} disabled={currentPage === 1} className="p-2 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white/70 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200" title="Previous page">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))} disabled={currentPage === totalPages} className="p-2 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white/70 hover:bg-slate-600/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200" title="Next page">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      
      <WithdrawalModals showDetailModal={showDetailModal} setShowDetailModal={setShowDetailModal} selectedWithdrawal={selectedWithdrawal} actionModal={actionModal} setActionModal={setActionModal} rejectionReason={rejectionReason} setRejectionReason={setRejectionReason} notes={notes} setNotes={setNotes} processing={processing} onStatusUpdate={handleStatusUpdate} />
    </div>
  );
}
