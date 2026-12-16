import { createHash, createHmac } from 'node:crypto'
import { session, required } from '../../../auth.ts'
import { readArchive } from '../../../../web/archive.ts'

export const dynamic = 'force-dynamic'

function problem(error: string, status: number) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function readBody(request: Request, limit: number) {
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (reader) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > limit) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

async function proxy(request: Request) {
  const { pathname, searchParams } = new URL(request.url)
  const { method } = request
  const origin = new URL(required('BETTER_AUTH_URL')).origin
  if (method === 'POST' && (request.headers.get('origin') !== origin ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json'))
    return problem('Use the Faunus workspace to send this request.', 403)
  const active = await session(request.headers)
  if (!active) return problem('Sign in to use this workspace.', 401)
  if (!/^\/api\/(?:maps(?:\/[a-f0-9]{8}-[a-f0-9]{3}(?:\/s\d+\.jpg)?)?|planner|source|job|terms|answer|suggest|pause|scan|resume|replay|stop|remove|import)$/.test(pathname))
    return problem('Not found.', 404)
  const importing = pathname === '/api/import'
  let bytes = await readBody(request, importing ? 32 * 1024 * 1024 : 16384)
  if (!bytes) return problem('This request is too large.', 413)
  if (importing) {
    try {
      const data = JSON.parse(bytes.toString())
      if (data.consent !== true) return problem('Confirm the upload before importing.', 400)
      // Forward exactly the archive we validated, with no duplicate JSON fields.
      const archive = readArchive(data)
      bytes = Buffer.from(JSON.stringify({ ...archive, consent: true }))
    } catch {
      return problem('Choose a valid Faunus export with screenshots.', 400)
    }
  }
  const waiting = pathname === '/api/job' && searchParams.get('waiting')
  const path = pathname + (waiting && /^[a-f0-9-]{1,40}$/.test(waiting) ? '?waiting=' + waiting : '')
  const user = active.user.id
  const time = String(Math.floor(Date.now() / 1000))
  const digest = createHash('sha256').update(bytes).digest('hex')
  const signature = createHmac('sha256', required('FAUNUS_API_KEY'))
    .update([method, path, user, time, digest].join('\n')).digest('hex')
  try {
    const result = await fetch(new URL(path, required('FAUNUS_API_URL')), {
      method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60000),
      headers: { 'content-type': 'application/json', 'x-user': user, 'x-time': time, 'x-signature': signature },
      body: method === 'POST' ? new Uint8Array(bytes) : undefined,
    })
    return new Response(result.body, {
      status: result.status,
      headers: {
        'Content-Type': result.headers.get('content-type') || 'application/json',
        'Cache-Control': 'private, no-store',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  } catch {
    return problem('Faunus could not reach the workspace. Please try again.', 503)
  }
}

export { proxy as GET, proxy as POST }
