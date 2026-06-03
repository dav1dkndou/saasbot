import { StoreLayout } from '@/features/store'

export default function Layout({
  children,
}: {
  children: React.ReactNode
}) {
  return <StoreLayout>{children}</StoreLayout>
}
