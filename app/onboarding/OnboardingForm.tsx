'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { COURSES, PERIODS } from '@/lib/courses'

export default function OnboardingForm({ userId }: { userId: string }) {
  const router = useRouter()
  const supabase = createClient()

  const [fullName, setFullName] = useState('')
  const [period, setPeriod] = useState('')
  const [course, setCourse] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { error } = await supabase.from('profiles').upsert({
      id: userId,
      full_name: fullName.trim(),
      period: Number(period),
      course,
    })

    if (error) {
      setError(`Não foi possível salvar: ${error.message}`)
      setLoading(false)
      return
    }

    // marca o onboarding como concluído no usuário do Supabase Auth
    const { error: metaError } = await supabase.auth.updateUser({
      data: { onboarded: true },
    })

    if (metaError) {
      setError(`Não foi possível concluir: ${metaError.message}`)
      setLoading(false)
      return
    }

    router.replace('/')
    router.refresh()
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-mark">PL</span>
          <span className="brand-word">PUColab</span>
        </div>

        <h1>Vamos nos conhecer</h1>
        <p className="auth-sub">Só três informações pra montar o seu perfil.</p>

        <form onSubmit={handleSubmit}>
          <label>
            Nome completo
            <input
              type="text"
              required
              autoComplete="name"
              placeholder="Como aparece na PUC"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </label>

          <label>
            Curso
            <select required value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="" disabled>
                Selecione seu curso
              </option>
              {COURSES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label>
            Período
            <select required value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="" disabled>
                Selecione seu período
              </option>
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {p}º período
                </option>
              ))}
            </select>
          </label>

          {error && <p className="auth-msg error">{error}</p>}

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Salvando...' : 'Continuar'}
          </button>
        </form>
      </div>
    </main>
  )
}
