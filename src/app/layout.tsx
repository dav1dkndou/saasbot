import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { SystemSettingsProvider } from '@/contexts/SystemSettingsContext';
import { AuthProvider } from '@/contexts/auth';
import QueryProvider from '@/providers/query-provider';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin']
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin']
});

type SystemSettingRow = {
  setting_key: string;
  setting_value: string | null;
};

type SettingsMap = Record<string, string>;

type MetadataCacheEntry = {
  value: Metadata;
  expiresAt: number;
};

const METADATA_CACHE_TTL_MS = 5 * 60 * 1000;
let metadataCache: MetadataCacheEntry | null = null;

function toSettingsMap(settings: SystemSettingRow[] | null | undefined): SettingsMap {
  if (!settings?.length) {
    return {};
  }

  return settings.reduce<SettingsMap>((acc, setting) => {
    if (setting.setting_key) {
      acc[setting.setting_key] = setting.setting_value ?? '';
    }
    return acc;
  }, {});
}

async function getMetadata(): Promise<Metadata> {
  if (metadataCache && metadataCache.expiresAt > Date.now()) {
    return metadataCache.value;
  }

  try {
    const supabase = createServiceRoleSupabase();
    const { data: settings } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value');

    const settingsMap = toSettingsMap(settings as SystemSettingRow[] | null | undefined);

    const siteName = settingsMap.site_name || 'RuncubesApps';
    const metaTitle = settingsMap.meta_title || `${siteName} - Automate Your Business with Telegram Bots`;
    const metaDescription = settingsMap.meta_description || 'Automate your e-commerce business with intelligent Telegram bots. Increase sales by 300% with proven automation strategies. Start your free trial today!';
    const metaKeywords = settingsMap.meta_keywords || 'telegram bot, e-commerce automation, chatbot, online store, digital marketing';
    const ogTitle = settingsMap.og_title || metaTitle;
    const ogDescription = settingsMap.og_description || metaDescription;
    const ogImage = settingsMap.og_image || '/og-image.jpg';
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://runcubes.obscuralab.online';

    const metadata: Metadata = {
      metadataBase: new URL(appUrl),
      title: metaTitle,
      description: metaDescription,
      keywords: metaKeywords,
      authors: [{ name: siteName }],
      creator: siteName,
      publisher: siteName,
      robots: 'index, follow',
      openGraph: {
        title: ogTitle,
        description: ogDescription,
        url: appUrl,
        siteName: siteName,
        images: [
          {
            url: ogImage,
            width: 1200,
            height: 630,
            alt: `${siteName} - Telegram Bot Automation Platform`,
          }
        ],
        locale: 'id_ID',
        type: 'website'
      },
      twitter: {
        card: 'summary_large_image',
        title: ogTitle,
        description: ogDescription,
        images: [ogImage]
      }
    };

    metadataCache = {
      value: metadata,
      expiresAt: Date.now() + METADATA_CACHE_TTL_MS
    };

    return metadata;
  } catch (_error) {
    const fallbackUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://runcubes.obscuralab.online';
    const fallbackMetadata: Metadata = {
      metadataBase: new URL(fallbackUrl),
      title: 'RuncubesApps - Otomatisasi Toko Digital dengan Bot Telegram | #1 SaaS Indonesia',
      description: ' Platform SaaS terdepan untuk mengotomatisasi toko digital Anda dengan bot Telegram AI. Tingkatkan penjualan hingga 300% dengan automasi transaksi, customer service 24/7, dan payment gateway terintegrasi. Trial gratis 14 hari!',
      keywords: 'bot telegram, toko digital, e-commerce automation, SaaS Indonesia, online store bot, telegram commerce, automated sales, digital marketing',
      authors: [{ name: 'RuncubesApps Team' }],
      creator: 'RuncubesApps',
      publisher: 'RuncubesApps',
      robots: 'index, follow',
      openGraph: {
        title: 'RuncubesApps - #1 Bot Telegram untuk Toko Digital',
        description: 'Otomatisasi lengkap toko digital Anda dengan AI bot Telegram. 10,000+ toko sudah bergabung!',
        url: fallbackUrl,
        siteName: 'RuncubesApps',
        images: [
          {
            url: `${fallbackUrl}/og-image.jpg`,
            width: 1200,
            height: 630,
            alt: 'RuncubesApps - Automasi Toko Digital'
          }
        ],
        locale: 'id_ID',
        type: 'website'
      },
      twitter: {
        card: 'summary_large_image',
        title: 'RuncubesApps - Bot Telegram untuk Toko Digital',
        description: ' Otomatisasi toko digital dengan AI bot Telegram. Trial gratis 14 hari!',
        images: [`${fallbackUrl}/twitter-image.jpg`],
        creator: process.env.NEXT_PUBLIC_TWITTER_HANDLE || '@Runcubesapps'
      }
    };

    metadataCache = {
      value: fallbackMetadata,
      expiresAt: Date.now() + METADATA_CACHE_TTL_MS
    };

    return fallbackMetadata;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  return getMetadata();
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#8B5CF6',
  colorScheme: 'dark'
};

export default function RootLayout({
  children
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="id" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <QueryProvider>
          <AuthProvider>
            <SystemSettingsProvider>
              {children}
              <Toaster position="top-right" richColors closeButton />
              <div id="modal-portal" className="modal-portal" />
              <div id="dropdown-portal" className="dropdown-portal" />
              <div id="tooltip-portal" className="tooltip-portal" />
              <div id="notification-portal" className="notification-portal" />
            </SystemSettingsProvider>
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
