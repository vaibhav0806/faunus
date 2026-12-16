import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { session } from '../../auth.ts'
import SignIn from './sign-in.tsx'

export const metadata = { title: 'Sign in · Faunus' }

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await session(await headers())) redirect('/workspace')
  return <SignIn failed={!!(await searchParams).error}/>
}
