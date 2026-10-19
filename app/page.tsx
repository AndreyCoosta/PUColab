import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">PL</span>
            <span className="brand-word">PUColab</span>
          </div>
          <div className="topbar-user">
            <span>{user.email}</span>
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
          <p>Em breve: materiais e fóruns da turma.</p>
        </div>
      </main>
    </>
  )
}
