import { createServer } from 'node:http'
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserQueue } from './background.ts'
import { Library } from './library.ts'
import { createSession } from './server.ts'

const { FAUNUS_HOME: home, FAUNUS_WORKER_KEY: secret, FAUNUS_ORIGIN: origin } = process.env
if (!home || !origin || !secret || !process.env.FAUNUS_BROWSER_URL || !process.env.FAUNUS_BROWSER_KEY)
  throw new Error('Missing worker configuration.')

type Session = ReturnType<typeof createSession> & { lastUsed: number }
const sessions = new Map<string, Session>()
const queue = new BrowserQueue()
const launching = new Set<string>()
const workspaceId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
let suggesting = false

function open(workspace: string) {
  const library = new Library(join(home!, workspace), home)
  return { ...createSession(library, origin!, undefined, queue), lastUsed: Date.now() }
}

await mkdir(home, { recursive: true, mode: 0o700 })
for (const entry of await readdir(home, { withFileTypes: true })) {
  if (!entry.isDirectory() || !workspaceId.test(entry.name)) continue
  const session = open(entry.name)
  try {
    await session.recover()
    if (session.busy()) sessions.set(entry.name, session)
  } catch {
    console.error('Could not recover a background scan. Its saved captures are still available.')
  }
}

const server = createServer(async (req, res) => {
  function reject(code: number, error: string) {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error }))
  }
  const workspace = req.headers['x-workspace']
  if (req.headers.authorization !== 'Bearer ' + secret || typeof workspace !== 'string' || !workspaceId.test(workspace))
    return reject(403, 'Private worker.')
  const path = req.url?.split('?')[0]
  const launch = path === '/api/scan' || path === '/api/resume' || path === '/api/replay'
  const suggest = path === '/api/suggest' || path === '/api/terms'
  if (launch && (launching.has(workspace) || sessions.get(workspace)?.busy()))
    return reject(409, 'Your workspace already has a run in progress.')
  if (suggest && suggesting)
    return reject(409, 'Qwen is busy. Try again shortly or choose a control yourself.')
  if (launch) launching.add(workspace)
  if (suggest) suggesting = true
  try {
    let session = sessions.get(workspace)
    if (!session) {
      session = open(workspace)
      sessions.set(workspace, session)
    }
    session.lastUsed = Date.now()
    await session.handle(req, res)
  } finally {
    if (launch) launching.delete(workspace)
    if (suggest) suggesting = false
  }
})
setInterval(() => {
  for (const [id, session] of sessions) {
    if (!session.busy() && !session.planning() && Date.now() - session.lastUsed > 120000) sessions.delete(id)
  }
}, 30000).unref()

process.once('SIGTERM', () => {
  for (const session of sessions.values()) session.abort(true)
  server.close()
})
server.listen(Number(process.env.PORT || 8440), process.env.FAUNUS_BIND || '127.0.0.1')
