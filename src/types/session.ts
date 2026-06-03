import type { User } from '@supabase/supabase-js';
import type { UserProfile } from './api/profile';

export type SessionUser = User | null;
export type SessionProfile = UserProfile | null;
export type SessionError = string | null;

export interface SessionState {
  isAuthenticated: boolean;
  user: SessionUser;
  profile: SessionProfile;
  isLoading: boolean;
  error: SessionError;
  lastActivity: number;
}