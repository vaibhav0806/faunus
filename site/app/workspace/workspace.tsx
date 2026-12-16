'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { LogOut, LockKeyhole } from 'lucide-react'

const App = dynamic(() => import('../../../web/main.tsx'), {
  ssr: false,
  loading: () => <div className="waiting" role="status">Opening your workspace…</div>,
})

type Account = { name: string; email: string }

function Profile({ name, email }: Account) {
  const menu = useRef<HTMLDetailsElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    const outside = (e: Event) => {
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menu.current?.open) {
        menu.current.open = false
        menu.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  async function signOut() {
    setPending(true)
    try {
      const result = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
      if (!result.ok) throw new Error()
      try { localStorage.setItem('faunus-logout', String(Date.now())) } catch {}
      location.replace('/')
    } catch {
      setError(true)
      setPending(false)
    }
  }
  return <details className="profile" ref={menu}>
    <summary aria-label="Your account" title={name || email}>{(name || email).slice(0, 1).toUpperCase()}</summary>
    <div className="account-menu">
      <strong>{name}</strong><span>{email}</span>
      <small><LockKeyhole/>Personal workspace</small>
      <button className="text-button" onClick={signOut} disabled={pending}><LogOut/>{pending ? 'Signing out…' : 'Sign out'}</button>
      {error && <p className="error-text" role="alert">Couldn’t sign out. Try again.</p>}
    </div>
  </details>
}

export default function Workspace(account: Account) {
  useEffect(() => {
    const logout = (e: StorageEvent) => { if (e.key === 'faunus-logout') location.replace('/sign-in') }
    const restore = (e: PageTransitionEvent) => { if (e.persisted) location.reload() }
    window.addEventListener('storage', logout)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('storage', logout)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  return <App profile={<Profile {...account}/>}/>
}
