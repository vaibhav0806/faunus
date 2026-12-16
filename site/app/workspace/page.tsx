import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { session } from '../../auth.ts'
import Workspace from './workspace.tsx'

export default async function Page() {
  const active = await session(await headers())
  if (!active) redirect('/sign-in')
  return <Workspace name={active.user.name} email={active.user.email} />
}
