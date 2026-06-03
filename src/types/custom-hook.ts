import type { TrialStatus } from './trial';

export type RequiredPlan = 'free' | 'basic' | 'pro';
export type NullableTrialStatus = TrialStatus | null;
export type HookError = string | null;
export type AsyncVoidHandler = () => Promise<void>;
export type SessionLifecycleHandler = () => void;

export interface UseTrialResult {
  trialStatus: NullableTrialStatus;
  loading: boolean;
  error: HookError;
  canAccess: (requiredPlan?: RequiredPlan) => boolean;
  refreshTrialStatus: AsyncVoidHandler;
  shouldShowModal: boolean;
  shouldBlockAccess: boolean;
}

export interface SessionManagerConfig {
  autoRefreshThreshold?: number;
  inactivityTimeout?: number;
  enableInactivityLogout?: boolean;
  onSessionExpired?: SessionLifecycleHandler;
  onInactivityTimeout?: SessionLifecycleHandler;
}
