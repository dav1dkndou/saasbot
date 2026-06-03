import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { generatePageMetadata } from '@/lib/seo-config';

export const metadata: Metadata = generatePageMetadata({
    title: 'Kebijakan Cookie',
    description: 'Kebijakan cookie RuncubesApps. Pelajari bagaimana kami menggunakan cookies untuk meningkatkan pengalaman Anda di platform kami.'
});

export default function CookiesLayout({
    children
}: {
    children: ReactNode;
}) {
    return children;
}
