'use client'

import { useCallback, useState } from 'react'
import type { Account, StockStatus } from '@/features/stock/types'

type DeleteType = 'single' | 'bulk'
type ExportAction = 'none' | 'used' | 'reserved'

interface EditFormState {
    email: string
    password: string
    status: StockStatus
    expiredDate: string
}

interface ImportFormState {
    variantId: string
    data: string
    expiredDate: string
    note: string
}

const INITIAL_EDIT_FORM: EditFormState = {
    email: '',
    password: '',
    status: 'available',
    expiredDate: '',
}

const INITIAL_IMPORT_FORM: ImportFormState = {
    variantId: '',
    data: '',
    expiredDate: '',
    note: '',
}

const INITIAL_DELETE_MODAL = {
    showModal: false,
    deleteType: 'single' as DeleteType,
    accountId: null as string | null,
}

const INITIAL_EXPORT_MODAL = {
    showModal: false,
    action: 'none' as ExportAction,
    isExporting: false,
}

const normalizeExpiredDate = (value: string | null) => (value ? value.split('T')[0] : '')

export function useEditForm() {
    const [showModal, setShowModal] = useState(false)
    const [editingAccount, setEditingAccount] = useState<Account | null>(null)
    const [formState, setFormState] = useState<EditFormState>(INITIAL_EDIT_FORM)

    const setEmail = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, email: value }))
    }, [])

    const setPassword = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, password: value }))
    }, [])

    const setStatus = useCallback((value: StockStatus) => {
        setFormState((previous) => ({ ...previous, status: value }))
    }, [])

    const setExpiredDate = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, expiredDate: value }))
    }, [])

    const reset = useCallback(() => {
        setFormState(INITIAL_EDIT_FORM)
    }, [])

    const openModal = useCallback((account: Account) => {
        setEditingAccount(account)
        setFormState({
            email: account.email,
            password: account.password || '',
            status: account.status,
            expiredDate: normalizeExpiredDate(account.expired_date),
        })
        setShowModal(true)
    }, [])

    const closeModal = useCallback(() => {
        setShowModal(false)
        setEditingAccount(null)
        setFormState(INITIAL_EDIT_FORM)
    }, [])

    return {
        showModal,
        editingAccount,
        email: formState.email,
        password: formState.password,
        status: formState.status,
        expiredDate: formState.expiredDate,
        setEmail,
        setPassword,
        setStatus,
        setExpiredDate,
        openModal,
        closeModal,
        reset,
    }
}

export function useImportForm(onSuccess?: () => void) {
    const [showForm, setShowForm] = useState(false)
    const [formState, setFormState] = useState<ImportFormState>(INITIAL_IMPORT_FORM)

    const setVariantId = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, variantId: value }))
    }, [])

    const setData = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, data: value }))
    }, [])

    const setExpiredDate = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, expiredDate: value }))
    }, [])

    const setNote = useCallback((value: string) => {
        setFormState((previous) => ({ ...previous, note: value }))
    }, [])

    const openForm = useCallback(() => {
        setShowForm(true)
    }, [])

    const closeForm = useCallback(() => {
        setShowForm(false)
    }, [])

    const reset = useCallback(() => {
        setFormState(INITIAL_IMPORT_FORM)
        onSuccess?.()
    }, [onSuccess])

    const toggle = useCallback(() => {
        setShowForm((previous) => !previous)
    }, [])

    return {
        showForm,
        variantId: formState.variantId,
        data: formState.data,
        expiredDate: formState.expiredDate,
        note: formState.note,
        setVariantId,
        setData,
        setExpiredDate,
        setNote,
        openForm,
        closeForm,
        toggle,
        reset,
    }
}

export function useDeleteModal() {
    const [showModal, setShowModal] = useState(INITIAL_DELETE_MODAL.showModal)
    const [deleteType, setDeleteType] = useState<DeleteType>(INITIAL_DELETE_MODAL.deleteType)
    const [accountId, setAccountId] = useState<string | null>(INITIAL_DELETE_MODAL.accountId)

    const openModal = useCallback((type: DeleteType, id?: string) => {
        setDeleteType(type)
        setAccountId(id || null)
        setShowModal(true)
    }, [])

    const closeModal = useCallback(() => {
        setShowModal(false)
        setDeleteType(INITIAL_DELETE_MODAL.deleteType)
        setAccountId(INITIAL_DELETE_MODAL.accountId)
    }, [])

    return {
        showModal,
        deleteType,
        accountId,
        openModal,
        closeModal,
    }
}

export function useExportModal() {
    const [showModal, setShowModal] = useState(INITIAL_EXPORT_MODAL.showModal)
    const [action, setAction] = useState<ExportAction>(INITIAL_EXPORT_MODAL.action)
    const [isExporting, setIsExporting] = useState(INITIAL_EXPORT_MODAL.isExporting)

    const openModal = useCallback(() => {
        setAction('none')
        setShowModal(true)
    }, [])

    const closeModal = useCallback(() => {
        setShowModal(false)
        setAction('none')
        setIsExporting(false)
    }, [])

    const setExporting = useCallback((value: boolean) => {
        setIsExporting(value)
    }, [])

    return {
        showModal,
        action,
        isExporting,
        setAction,
        setExporting,
        openModal,
        closeModal,
    }
}

export function useSelection() {
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

    const toggleSelectAll = useCallback((allIds: string[]) => {
        setSelectedIds((previous) => {
            if (allIds.length > 0 && previous.size === allIds.length) {
                return new Set()
            }
            return new Set(allIds)
        })
    }, [])

    const toggleSelect = useCallback((id: string) => {
        setSelectedIds((previous) => {
            const next = new Set(previous)
            if (next.has(id)) {
                next.delete(id)
            } else {
                next.add(id)
            }
            return next
        })
    }, [])

    const clearSelection = useCallback(() => {
        setSelectedIds(new Set())
    }, [])

    return {
        selectedIds,
        toggleSelectAll,
        toggleSelect,
        clearSelection,
    }
}