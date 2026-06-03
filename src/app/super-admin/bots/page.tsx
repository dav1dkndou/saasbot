import { fetchServerBots, BotsPageContent, BotsFilter } from '@/features/super-admin/modules/bots'

export const dynamic = 'auto'
export const revalidate = 120

export default async function BotsPage({ searchParams }: { searchParams: Promise<BotsFilter> }) {
  const resolvedSearchParams = await searchParams
  const { bots, total, page, size } = await fetchServerBots(resolvedSearchParams)
  
  return (
    <BotsPageContent 
      bots={bots} 
      total={total} 
      page={page} 
      size={size} 
      searchParams={resolvedSearchParams} 
    />
  )
}


