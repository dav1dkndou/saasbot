'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getStock,
  importStock,
  updateStock,
  deleteStock,
  deleteStockBulk,
  updateStockBulkStatus,
} from '../api/stockApi';
import type {
  BulkStatusParams,
  GetStockParams,
  ImportStockParams,
  UpdateStockParams,
} from '../types';
import { stockQueryKeys } from '../types';
import { handleApiError } from '@/features/common';
import { emitInventorySync, invalidateInventoryQueries } from '@/features/common/api/inventory-sync';
import { toast } from 'sonner';

function invalidateStockQueries(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  return invalidateInventoryQueries(queryClient);
}

function createOnError(message: string) {
  return (error: unknown) => {
    handleApiError(error, message);
  };
}

export function useStock(params: GetStockParams, enabled = true) {
  return useQuery({
    queryKey: stockQueryKeys.list(params),
    queryFn: () => getStock(params),
    enabled,
  });
}

export function useImportStock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: ImportStockParams) => importStock(params),
    onSuccess: (data) => {
      void invalidateStockQueries(queryClient);
      emitInventorySync('stock:import');
      toast.success(`${data.data.imported} akun berhasil diimport!`);
    },
    onError: createOnError('Gagal mengimport akun'),
  });
}

export function useUpdateStock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: UpdateStockParams) => updateStock(params),
    onSuccess: () => {
      void invalidateStockQueries(queryClient);
      emitInventorySync('stock:update');
      toast.success('Akun berhasil diupdate');
    },
    onError: createOnError('Gagal mengupdate akun'),
  });
}

export function useDeleteStock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteStock(id),
    onSuccess: () => {
      void invalidateStockQueries(queryClient);
      emitInventorySync('stock:delete');
      toast.success('Akun berhasil dihapus');
    },
    onError: createOnError('Gagal menghapus akun'),
  });
}

export function useDeleteStockBulk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (ids: string[]) => deleteStockBulk(ids),
    onSuccess: (_, ids) => {
      void invalidateStockQueries(queryClient);
      emitInventorySync('stock:delete-bulk');
      toast.success(`${ids.length} akun berhasil dihapus`);
    },
    onError: createOnError('Gagal menghapus akun'),
  });
}

export function useUpdateStockBulkStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: BulkStatusParams) => updateStockBulkStatus(params),
    onSuccess: (_, variables) => {
      void invalidateStockQueries(queryClient);
      emitInventorySync('stock:update-bulk-status');
      const actionText = variables.status === 'used' ? 'ditandai terjual' : 'ditandai reserved';
      toast.success(`${variables.account_ids.length} akun berhasil ${actionText}`);
    },
    onError: createOnError('Gagal mengupdate status akun'),
  });
}
