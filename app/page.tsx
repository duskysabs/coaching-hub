import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function RootPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  // Route groups carry no URL prefix — coaches live at /dashboard,
  // clients land on /checkins as their entry point.
  if (profile?.role === 'coach') redirect('/coach/dashboard')
  redirect('/client/dashboard')
}
