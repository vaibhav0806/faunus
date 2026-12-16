'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, LoaderCircle, LockKeyhole } from 'lucide-react'

export default function SignIn({ failed }: { failed: boolean }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(failed)
  useEffect(() => {
    let saved
    try { saved = localStorage.getItem('faunus-theme') } catch {}
    document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    const reset = () => setPending(false)
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  async function login() {
    setPending(true)
    setError(false)
    try {
      const result = await fetch('/api/auth/sign-in/social', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      const data = await result.json()
      if (!result.ok || !data.url || new URL(data.url).origin !== 'https://github.com') throw new Error()
      location.assign(data.url)
    } catch {
      setPending(false)
      setError(true)
    }
  }

  return <main className="signin">
    <a href="/" className="brand" aria-label="Faunus home">
      <svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
        <path d="M3 19V11L10 4H30L23 11H11ZM3 30V22L11 14H22L15 21H11Z"/>
      </svg>Faunus
    </a>
    <section>
      <div className="signin-print" aria-hidden="true"/>
      <h1>Sign in to Faunus</h1>
      <p>Map your app, replay a journey and compare what changed between runs.</p>
      <button className="primary dark large" onClick={login} disabled={pending}>
        {pending ? <LoaderCircle className="spin"/> : <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" stroke="none">
          <path d="M8 0C3.58 0 0 3.65 0 8.15c0 3.6 2.29 6.65 5.47 7.73.4.08.55-.18.55-.4l-.01-1.52c-2.23.49-2.7-.96-2.7-.96-.36-.94-.89-1.19-.89-1.19-.72-.5.06-.5.06-.5.81.06 1.23.84 1.23.84.71 1.24 1.87.88 2.32.67.07-.53.28-.89.51-1.1-1.78-.21-3.64-.91-3.64-4.03 0-.89.31-1.62.82-2.19-.08-.21-.36-1.04.08-2.16 0 0 .67-.22 2.2.84a7.47 7.47 0 0 1 4 0c1.53-1.06 2.2-.84 2.2-.84.44 1.12.16 1.95.08 2.16.51.57.82 1.3.82 2.19 0 3.13-1.87 3.82-3.65 4.02.29.26.54.75.54 1.52l-.01 2.25c0 .22.14.48.55.4A8.15 8.15 0 0 0 16 8.15C16 3.65 12.42 0 8 0Z"/>
        </svg>}
        {pending ? 'Opening GitHub…' : 'Continue with GitHub'}<ArrowRight/>
      </button>
      {error && <p className="error-text" role="alert">GitHub sign-in didn’t finish. Please try again.</p>}
      <small><LockKeyhole/>Profile and email only. No repository access.</small>
    </section>
  </main>
}
