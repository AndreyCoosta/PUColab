import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // quem ainda não concluiu o onboarding vai preencher o perfil primeiro
  if (!user.user_metadata?.onboarded) redirect('/onboarding')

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
        </div>
      </main>
    )
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">PL</span>
            <span className="brand-word">PUColab</span>
          </div>
          <div className="topbar-user">
            <span>{profile?.full_name}</span>
            <form action="/auth/signout" method="post">
              <button type="submit" className="btn btn-ghost">
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="home-main">
        <div className="placeholder">
          <h1>Página inicial</h1>
          <p>
            {profile?.course} · {profile?.period}º período
          </p>
          <p>Em breve: materiais e fóruns da turma.</p>
        </div>
      </main>
    </>
  )
}
