import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import OnboardingForm from './OnboardingForm'

export default async function OnboardingPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, course, period')
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    return (
      <main className="home-main">
        <div className="placeholder">
          <h1>Erro ao carregar o perfil</h1>
          <p>{error.message}</p>
          <p>Confira se a tabela profiles foi criada com o SQL de supabase/migrations.</p>
        </div>
      </main>
    )
  }

  if (profile?.full_name && profile.course && profile.period) redirect('/')

  return <OnboardingForm userId={user.id} />
}
