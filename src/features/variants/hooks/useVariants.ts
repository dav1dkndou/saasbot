import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  createVariant,
  deleteVariant,
  toggleVariantStatus,
  fetchDigitalProducts,
  fetchUserStores,
  getVariants,
  updateVariant,
} from '../api/variantsApi';
import {
  CreateVariantParams,
  GetVariantsParams,
  UpdateVariantParams,
  variantQueryKeys,
} from '../types';
import { storeKeys } from '@/features/common';
import { emitInventorySync, invalidateInventoryQueries } from '@/features/common/api/inventory-sync';

type MutationError = {
  message?: string;
};

type ToggleVariantStatusParams = {
  id: string;
  is_active: boolean;
};

const FALLBACK_ERROR_MESSAGE = 'Terjadi kesalahan';
const VARIANTS_LOOKUP_STALE_TIME_MS = 90_000;
const VARIANTS_LOOKUP_GC_TIME_MS = 5 * 60_000;
const VARIANTS_LIST_STALE_TIME_MS = 45_000;
const VARIANTS_LIST_GC_TIME_MS = 5 * 60_000;

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as MutationError).message;
    if (typeof message === 'string' && message.trim().length > 0) {
      return message;
    }
  }

  return fallbackMessage || FALLBACK_ERROR_MESSAGE;
}

const digitalProductKeys = {
  all: ['digital-products'] as const,
  list: (userId: string | undefined, storeId?: string) =>
    [...digitalProductKeys.all, 'list', userId, storeId] as const,
};

export function useUserStores(userId: string | undefined) {
  return useQuery({
    queryKey: storeKeys.list(userId),
    queryFn: () => fetchUserStores(userId!),
    enabled: !!userId,
    staleTime: VARIANTS_LOOKUP_STALE_TIME_MS,
    gcTime: VARIANTS_LOOKUP_GC_TIME_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });
}

export function useDigitalProducts(userId: string | undefined, storeId?: string) {
  return useQuery({
    queryKey: digitalProductKeys.list(userId, storeId),
    queryFn: () => fetchDigitalProducts(userId!, storeId),
    enabled: !!userId,
    staleTime: VARIANTS_LOOKUP_STALE_TIME_MS,
    gcTime: VARIANTS_LOOKUP_GC_TIME_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });
}

export function useVariants(params: GetVariantsParams) {
  return useQuery({
    queryKey: variantQueryKeys.list(params),
    queryFn: () => getVariants(params),
    placeholderData: (previousData) => previousData,
    staleTime: VARIANTS_LIST_STALE_TIME_MS,
    gcTime: VARIANTS_LIST_GC_TIME_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });
}

export function useCreateVariant() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: CreateVariantParams) => createVariant(params),
    onSuccess: () => {
      toast.success('Variant berhasil ditambahkan');
      void invalidateInventoryQueries(queryClient);
      emitInventorySync('variants:create');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Gagal menambahkan variant'));
    },
  });
}

export function useUpdateVariant() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: UpdateVariantParams) => updateVariant(params),
    onSuccess: () => {
      toast.success('Variant berhasil diupdate');
      void invalidateInventoryQueries(queryClient);
      emitInventorySync('variants:update');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Gagal mengupdate variant'));
    },
  });
}

export function useDeleteVariant() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteVariant(id),
    onSuccess: () => {
      toast.success('Variant berhasil dihapus');
      void invalidateInventoryQueries(queryClient);
      emitInventorySync('variants:delete');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Gagal menghapus variant'));
    },
  });
}

export function useToggleVariantStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, is_active }: ToggleVariantStatusParams) => toggleVariantStatus(id, is_active),
    onSuccess: (_data, variables) => {
      const status = variables.is_active ? 'diaktifkan' : 'dinonaktifkan';
      toast.success(`Variant ${status}`);
      void invalidateInventoryQueries(queryClient);
      emitInventorySync('variants:toggle-status');
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, 'Gagal mengubah status variant'));
    },
  });
}
