import { createServer } from 'node:http'
import { chromium, type BrowserServer } from 'playwright'

const { FAUNUS_BROWSER_KEY: key, FAUNUS_PROXY: proxy } = process.env
if (!key || !proxy) throw new Error('The browser requires a control key and an outbound proxy.')
const host = process.env.FAUNUS_BIND || '127.0.0.1'
let current: BrowserServer | undefined
let starting = false
let timer: NodeJS.Timeout | undefined

async function release() {
  clearTimeout(timer)
  if (current) await current.kill().catch(() => {})
  current = undefined
}

const server = createServer(async (req, res) => {
  if (req.headers.authorization !== 'Bearer ' + key || req.url !== '/') return res.writeHead(403).end()
  if (starting) return res.writeHead(409).end()
  if (req.method === 'DELETE') {
    await release()
    return res.writeHead(204).end()
  }
  if (req.method !== 'POST') return res.writeHead(405).end()
  starting = true
  try {
    await release()
    current = await chromium.launchServer({
      host, port: 3131, timeout: 20000, chromiumSandbox: true, headless: true,
      proxy: { server: proxy, bypass: '<-loopback>' },
      args: ['--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
      env: { HOME: '/tmp', PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'C.UTF-8' },
    })
    timer = setTimeout(release, 21 * 60000)
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ path: new URL(current.wsEndpoint()).pathname }))
  } catch (error) {
    console.error(error instanceof Error ? error.message.split('Call log:')[0].slice(0, 700) : 'Failed to launch Chromium')
    res.writeHead(503).end()
  } finally {
    starting = false
  }
})
process.once('SIGTERM', () => { server.close(); void release() })
server.listen(3120, host)
