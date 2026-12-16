import { createServer } from 'node:http'
import { join } from 'node:path'
import { Library } from './library.ts'
import { createSession } from './server.ts'

const { FAUNUS_HOME: home, FAUNUS_WORKER_KEY: secret, FAUNUS_ORIGIN: origin } = process.env
if (!home || !origin || !secret || !process.env.FAUNUS_BROWSER_URL || !process.env.FAUNUS_BROWSER_KEY)
  throw new Error('Missing worker configuration.')

type Session = ReturnType<typeof createSession> & { lastUsed: number }
const sessions = new Map<string, Session>()
let launching = false
let suggesting = false

const server = createServer(async (req, res) => {
  function reject(code: number, error: string) {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error }))
  }
  const workspace = req.headers['x-workspace']
  if (req.headers.authorization !== 'Bearer ' + secret || typeof workspace !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(workspace))
    return reject(403, 'Private worker.')
  const path = req.url?.split('?')[0]
  const launch = path === '/api/scan' || path === '/api/resume' || path === '/api/replay'
  const suggest = path === '/api/suggest' || path === '/api/terms'
  if (launch && (launching || [...sessions.values()].some(s => s.busy())))
    return reject(409, 'The browser is busy. Try again in a few minutes.')
  if (suggest && suggesting)
    return reject(409, 'Qwen is busy. Try again shortly or choose a control yourself.')
  if (launch) launching = true
  if (suggest) suggesting = true
  try {
    let session = sessions.get(workspace)
    if (!session) {
      const library = new Library(join(home, workspace), home)
      session = { ...createSession(library, origin, undefined, true), lastUsed: Date.now() }
      sessions.set(workspace, session)
    }
    session.lastUsed = Date.now()
    await session.handle(req, res)
  } finally {
    if (launch) launching = false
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
