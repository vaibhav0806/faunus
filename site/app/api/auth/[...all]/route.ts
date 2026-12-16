import { toNextJsHandler } from 'better-auth/next-js'
import { auth, required } from '../../../../auth.ts'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  const path = new URL(request.url).pathname
  if (path !== '/api/auth/callback/github' && path !== '/api/auth/get-session')
    return new Response(null, { status: 404 })
  return toNextJsHandler(auth()).GET(request)
}

export function POST(request: Request) {
  const origin = new URL(required('BETTER_AUTH_URL')).origin
  if (request.headers.get('origin') !== origin)
    return Response.json({ error: 'Open Faunus on its own domain.' }, { status: 403 })
  const path = new URL(request.url).pathname
  const login = path === '/api/auth/sign-in/social'
  if (!login && path !== '/api/auth/sign-out') return new Response(null, { status: 404 })
  // The browser cannot add provider scopes, tokens or a return address.
  const headers = new Headers(request.headers)
  headers.delete('content-length')
  headers.set('content-type', 'application/json')
  return toNextJsHandler(auth()).POST(new Request(origin + path, {
    method: 'POST', headers,
    body: JSON.stringify(login ? { provider: 'github', callbackURL: '/workspace', errorCallbackURL: '/sign-in?error=oauth' } : {}),
  }))
}
