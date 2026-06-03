'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import type { Database } from '@/lib/supabase';
import { useAuth } from '@/contexts/auth';
import { useQuery } from '@tanstack/react-query';

interface BotStats {
  activeBots: number;
  totalBots: number;
  inactiveBots: number;
  suspendedBots: number;
}

interface UseBotStatsReturn {
  stats: BotStats;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

type BotStatus = 'active' | 'inactive' | 'suspended' | 'unknown';

type BotStatusRow = {
  status: string | null;
};

const EMPTY_STATS: BotStats = {
  activeBots: 0,
  totalBots: 0,
  inactiveBots: 0,
  suspendedBots: 0
};

function normalizeStatus(status: string | null | undefined): BotStatus {
  if (status === 'active' || status === 'inactive' || status === 'suspended') {
    return status;
  }
  return 'unknown';
}

function calculateBotStats(rows: BotStatusRow[]): BotStats {
  return rows.reduce<BotStats>((acc, row) => {
    const status = normalizeStatus(row.status);

    if (status === 'active') acc.activeBots += 1;
    if (status === 'inactive') acc.inactiveBots += 1;
    if (status === 'suspended') acc.suspendedBots += 1;

    acc.totalBots += 1;
    return acc;
  }, { ...EMPTY_STATS });
}

export function useBotStats(): UseBotStatsReturn {
  const { user, userError } = useAuth();
  const [stats, setStats] = useState<BotStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClientComponentClient<Database>();

  const fetchBotStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      if (userError || !user) {
        throw new Error('User not authenticated');
      }

      const { data: allBots, error: botsError } = await supabase.from('bots').select('status').eq('user_id', user.id);

      if (botsError) {
        throw new Error(`Failed to fetch bots: ${botsError.message}`);
      }

      setStats(calculateBotStats((allBots || []) as BotStatusRow[]));
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch bot stats';
      setError(errorMessage);
      setStats(EMPTY_STATS);
    } finally {
      setLoading(false);
    }
  }, [user, userError, supabase]);

  useEffect(() => {
    void fetchBotStats();
  }, [fetchBotStats]);

  return {
    stats,
    loading,
    error,
    refetch: fetchBotStats
  };
}

export function useDashboardBotCount(): {
  activeBots: number;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
} {
  const { user } = useAuth();
  const supabase = createClientComponentClient<Database>();

  const { data: activeBots = 0, isLoading: loading, error: queryError, refetch: queryRefetch } = useQuery<number>({
    queryKey: ['dashboard', 'bot-count', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!user?.id) return 0;
      const { count, error: botsError } = await supabase
        .from('bots')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'active');
      if (botsError) throw new Error(botsError.message);
      return count || 0;
    }
  });

  const error = queryError ? (queryError instanceof Error ? queryError.message : String(queryError)) : null;

  return {
    activeBots,
    loading,
    error,
    refetch: async () => {
      await queryRefetch();
    }
  };
}

export function formatBotCount(count: number): string {
  if (count === 0) return '0 bots';
  if (count === 1) return '1 bot';
  return `${count} bots`;
}

export function useActiveBotCount(): {
  count: number;
  loading: boolean;
  error: string | null;
} {
  const { stats, loading, error } = useBotStats();

  return {
    count: stats.activeBots,
    loading,
    error
  };
}

export function formatBotStatus(status: string): {
  label: string;
  color: string;
  dot: string;
} {
  switch (status) {
    case 'active':
      return { label: 'Online', color: 'text-green-400', dot: 'bg-green-400' };
    case 'inactive':
      return { label: 'Offline', color: 'text-gray-400', dot: 'bg-gray-400' };
    case 'suspended':
      return { label: 'Suspended', color: 'text-red-400', dot: 'bg-red-400' };
    default:
      return { label: 'Unknown', color: 'text-gray-400', dot: 'bg-gray-400' };
  }
}
