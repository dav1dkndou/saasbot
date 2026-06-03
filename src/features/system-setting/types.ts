import { QueryObserverResult } from '@tanstack/react-query';

export interface UseSystemSettingsReturn {
  settings: Partial<SystemSettings>;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<QueryObserverResult<Partial<SystemSettings>, Error>>;
  updateSetting: (key: string, value: unknown) => Promise<boolean>;
  updateSettings: (settings: Record<string, unknown>) => Promise<boolean>;
  getSetting: <T = unknown>(key: string, defaultValue?: T) => T;
}

export interface SystemSettingsContextType {
  settings: Partial<SystemSettings>;
  loading: boolean;
  error: string | null;
  getSetting: <T = unknown>(key: string, defaultValue?: T) => T;
}

export interface SystemSettingsProviderProps {
  children: React.ReactNode;
}

export interface SystemSetting {
  value: unknown;
  type: 'text' | 'image' | 'json' | 'boolean';
  description: string;
  updated_at: string;
}

export interface SystemSettings {
  site_name: SystemSetting;
  navbar_logo: SystemSetting;
  sidebar_logo: SystemSetting;
  favicon: SystemSetting;
  footer_description: SystemSetting;
  footer_copyright: SystemSetting;
  footer_contact_email: SystemSetting;
  footer_contact_phone: SystemSetting;
  footer_contact_address: SystemSetting;
  social_links: SystemSetting;
  footer_links: SystemSetting;
  meta_description: SystemSetting;
  meta_keywords: SystemSetting;
  primary_color: SystemSetting;
  secondary_color: SystemSetting;
}
