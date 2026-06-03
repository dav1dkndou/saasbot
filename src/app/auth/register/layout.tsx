import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { generatePageMetadata } from '@/lib/seo-config';

export const metadata: Metadata = generatePageMetadata({
    title: 'Daftar Gratis',
    description: 'Daftar akun RuncubesApps gratis dan mulai otomatisasi toko digital Anda dengan bot Telegram. Trial 7 hari gratis, tanpa kartu kredit.'
});

export default function RegisterLayout({
    children
}: {
    children: ReactNode;
}) {
    return children;
}
