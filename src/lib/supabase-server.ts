import { createServerSupabase } from '@/lib/supabase'

type ServerAuthResult = {
  data: {
    user: { id: string; email?: string | null } | null
  }
  error: unknown
}

async function getServerAuthUser() {
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.auth.getUser()
  return { user: data?.user ?? null, error } as ServerAuthResult['data'] & { error: ServerAuthResult['error'] }
}

export async function createSupabaseServerClient() {
  return createServerSupabase()
}

export async function getServerUser() {
  const { user, error } = await getServerAuthUser()

  if (error || !user) {
    return null
  }

  return user
}
