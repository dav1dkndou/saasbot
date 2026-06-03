import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { generatePageMetadata } from '@/lib/seo-config';

export const metadata: Metadata = generatePageMetadata({
    title: 'Kebijakan Privasi',
    description: 'Kebijakan privasi RuncubesApps. Pelajari bagaimana kami mengumpulkan, menggunakan, dan melindungi data pribadi Anda dengan standar keamanan tinggi.'
});

export default function PrivacyLayout({
    children
}: {
    children: ReactNode;
}) {
    return children;
}
