/**
 * Custom hooks for stock page form state management
 */

'use client';

import { useState, useCallback } from 'react';
import type { Account } from '@/features/stock/types';

/**
 * Hook for managing edit form state
 */
export function useEditForm() {
  const [showModal, setShowModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('available');
  const [expiredDate, setExpiredDate] = useState('');

  const openModal = useCallback((account: Account) => {
    setEditingAccount(account);
    setEmail(account.email);
    setPassword(account.password || '');
    setStatus(account.status);
    setExpiredDate(account.expired_date ? account.expired_date.split('T')[0] : '');
    setShowModal(true);
  }, []);

  const closeModal = useCallback(() => {
    setShowModal(false);
    setEditingAccount(null);
    // Reset form
    setEmail('');
    setPassword('');
    setStatus('available');
    setExpiredDate('');
  }, []);

  const reset = useCallback(() => {
    setEmail('');
    setPassword('');
    setStatus('available');
    setExpiredDate('');
  }, []);

  return {
    showModal,
    editingAccount,
    email,
    password,
    status,
    expiredDate,
    setEmail,
    setPassword,
    setStatus,
    setExpiredDate,
    openModal,
    closeModal,
    reset,
  };
}

/**
 * Hook for managing import form state
 */
export function useImportForm(onSuccess?: () => void) {
  const [showForm, setShowForm] = useState(false);
  const [variantId, setVariantId] = useState('');
  const [data, setData] = useState('');
  const [expiredDate, setExpiredDate] = useState('');
  const [note, setNote] = useState('');

  const openForm = useCallback(() => {
    setShowForm(true);
  }, []);

  const closeForm = useCallback(() => {
    setShowForm(false);
  }, []);

  const reset = useCallback(() => {
    setVariantId('');
    setData('');
    setExpiredDate('');
    setNote('');
    if (onSuccess) onSuccess();
  }, [onSuccess]);

  const toggle = useCallback(() => {
    setShowForm(prev => !prev);
  }, []);

  return {
    showForm,
    variantId,
    data,
    expiredDate,
    note,
    setVariantId,
    setData,
    setExpiredDate,
    setNote,
    openForm,
    closeForm,
    toggle,
    reset,
  };
}

/**
 * Hook for managing delete confirmation modal state
 */
export function useDeleteModal() {
  const [showModal, setShowModal] = useState(false);
  const [deleteType, setDeleteType] = useState<'single' | 'bulk'>('single');
  const [accountId, setAccountId] = useState<string | null>(null);

  const openModal = useCallback((type: 'single' | 'bulk', id?: string) => {
    setDeleteType(type);
    setAccountId(id || null);
    setShowModal(true);
  }, []);

  const closeModal = useCallback(() => {
    setShowModal(false);
    setDeleteType('single');
    setAccountId(null);
  }, []);

  return {
    showModal,
    deleteType,
    accountId,
    openModal,
    closeModal,
  };
}

/**
 * Hook for managing export modal state
 */
export function useExportModal() {
  const [showModal, setShowModal] = useState(false);
  const [action, setAction] = useState<'none' | 'used' | 'reserved'>('none');
  const [isExporting, setIsExporting] = useState(false);

  const openModal = useCallback(() => {
    setAction('none');
    setShowModal(true);
  }, []);

  const closeModal = useCallback(() => {
    setShowModal(false);
    setAction('none');
    setIsExporting(false);
  }, []);

  const setExporting = useCallback((value: boolean) => {
    setIsExporting(value);
  }, []);

  return {
    showModal,
    action,
    isExporting,
    setAction,
    setExporting,
    openModal,
    closeModal,
  };
}

/**
 * Hook for managing selection state
 */
export function useSelection() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelectAll = useCallback((allIds: string[]) => {
    if (selectedIds.size === allIds.length && allIds.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(allIds));
    }
  }, [selectedIds]);

  const toggleSelect = useCallback((id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  }, [selectedIds]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  return {
    selectedIds,
    toggleSelectAll,
    toggleSelect,
    clearSelection,
  };
}
