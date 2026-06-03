import type { ReactNode } from 'react';
import { SystemSettingsProviderContent } from '@/contexts/SystemSettingsContext';

export interface SystemSettingsProviderProps {
    children: ReactNode;
}

export function SystemSettingsProvider({ children }: SystemSettingsProviderProps) {
    return <SystemSettingsProviderContent>{children}</SystemSettingsProviderContent>;
}