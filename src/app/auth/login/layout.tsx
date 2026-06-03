import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { generatePageMetadata } from '@/lib/seo-config';

export const metadata: Metadata = generatePageMetadata({
    title: 'Login',
    description: 'Login ke akun RuncubesApps Anda. Akses dashboard bot Telegram, kelola toko digital, dan pantau transaksi Anda dengan mudah.'
});

export default function LoginLayout({
    children
}: {
    children: ReactNode;
}) {
    return children;
}
