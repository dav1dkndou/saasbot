export type TrialDateValue = Date | null;

export interface TrialStatus {
  isOnTrial: boolean;
  isTrialExpired: boolean;
  daysRemaining: number;
  trialStartDate: TrialDateValue;
  trialEndDate: TrialDateValue;
  canAccessFeatures: boolean;
  isEligibleForTrial?: boolean;
}
