import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, request } from 'playwright'
import { Client } from 'pg'

const secret = () => randomBytes(24).toString('hex')
async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const { port } = socket.address()
  socket.close()
  return port
}

test('GitHub sessions isolate hosted workspaces, images and imports', { timeout: 120000 }, async t => {
  const home = mkdtempSync(join(tmpdir(), 'faunus-test-'))
  const children = []
  const clients = []
  let browser, postgres
  t.after(async () => {
    await browser?.close()
    await Promise.all(clients.map(c => c.dispose()))
    for (const proc of children) proc.kill()
    if (postgres) execFileSync('docker', ['stop', '-t', '2', postgres])
    rmSync(home, { recursive: true, force: true })
  })

  const password = secret()
  postgres = execFileSync('docker', ['run', '--rm', '-d', '-e', 'POSTGRES_PASSWORD', '-p', '127.0.0.1::5432', 'postgres:17-alpine'],
    { env: { ...process.env, POSTGRES_PASSWORD: password } }).toString().trim()
  const dbPort = execFileSync('docker', ['port', postgres, '5432/tcp']).toString().trim().split(':').pop()
  const port = await freePort(), api = await freePort(), worker = await freePort()
  const baseURL = 'http://127.0.0.1:' + port
  const env = {
    PATH: process.env.PATH, HOME: home, NEXT_TELEMETRY_DISABLED: '1',
    DATABASE_URL: 'postgres://postgres:' + password + '@127.0.0.1:' + dbPort + '/postgres',
    BETTER_AUTH_URL: baseURL, BETTER_AUTH_SECRET: secret(), GITHUB_CLIENT_ID: 'faunus-test', GITHUB_CLIENT_SECRET: secret(),
    FAUNUS_ORIGIN: baseURL, FAUNUS_HOME: join(home, 'evidence'), FAUNUS_LISTEN: '127.0.0.1:' + api,
    FAUNUS_API_URL: 'http://127.0.0.1:' + api, FAUNUS_API_KEY: secret(), FAUNUS_DENY_IPS: '192.0.2.1',
    FAUNUS_WORKER_URL: 'http://127.0.0.1:' + worker, FAUNUS_WORKER_KEY: secret(), PORT: String(worker),
    FAUNUS_BROWSER_URL: 'http://127.0.0.1:1', FAUNUS_BROWSER_KEY: secret(), FAUNUS_MODEL: 'off',
  }
  async function ready(check) {
    for (let i = 0; i < 120; i++) {
      if (children.some(p => p.exitCode !== null)) throw new Error('Test service exited early')
      if (await check().catch(() => false)) return
      await delay(200)
    }
    throw new Error('Test service did not become ready')
  }
  const probe = url => fetch(url, { signal: AbortSignal.timeout(1500) }).then(r => r.status === 401)
  const start = (...args) => children.push(spawn(args[0], args.slice(1), { env, stdio: 'inherit' }))
  const go = join(home, 'api')
  execFileSync('go', ['build', '-o', go, '.'], { cwd: 'api' })
  await ready(async () => {
    const db = new Client({ connectionString: env.DATABASE_URL })
    try { await db.connect(); return true } finally { await db.end() }
  })
  execFileSync(process.execPath, ['site/migrate.ts'], { env })
  start(go)
  start(process.execPath, 'src/worker.ts')
  start(process.execPath, '--import', './tests/fixtures/github-oauth.mjs', 'node_modules/next/dist/bin/next',
    'start', 'site', '-H', '127.0.0.1', '-p', String(port))
  await ready(() => probe(env.FAUNUS_API_URL + '/api/maps'))
  await ready(() => probe(baseURL + '/api/maps'))

  async function login(code) {
    const client = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } })
    clients.push(client)
    const res = await client.post('/api/auth/sign-in/social', { data: { scopes: ['repo'], callbackURL: 'https://example.com' } })
    const url = new URL((await res.json()).url)
    assert.equal(url.origin, 'https://github.com')
    assert.equal(url.searchParams.get('scope'), 'read:user user:email')
    assert.equal(url.searchParams.get('redirect_uri'), baseURL + '/api/auth/callback/github')
    const query = new URLSearchParams({ state: url.searchParams.get('state'), code })
    const back = await client.get('/api/auth/callback/github?' + query, { maxRedirects: 0 })
    assert.equal(new URL(back.headers().location, baseURL).pathname, '/workspace')
    assert.equal((await (await client.get('/api/auth/get-session')).json()).user.email, code + '@example.invalid')
    return client
  }
  const alice = await login('alice'), bob = await login('bob')
  const db = new Client({ connectionString: env.DATABASE_URL })
  await db.connect()
  try {
    assert.equal((await db.query('SELECT count("accessToken") FROM account')).rows[0].count, '0')
  } finally { await db.end() }
  const archive = JSON.parse(readFileSync('tests/fixtures/examples/github.json', 'utf8'))
  const data = { ...archive, consent: true }
  const id = archive.map.id, path = '/api/maps/' + id, image = path + '/s1.jpg'
  const upload = client => client.post('/api/import', { data })
  assert.equal((await alice.post('/api/import', { data: archive })).status(), 400)
  assert.equal((await alice.post('/api/import', { headers: { origin: 'https://example.com' }, data })).status(), 403)
  assert.equal((await upload(alice)).status(), 201)
  assert.equal((await upload(alice)).status(), 409)
  assert.deepEqual(await (await bob.get('/api/maps')).json(), [])
  for (const resource of [path, image]) assert.equal((await bob.get(resource)).status(), 404)
  assert.equal((await bob.post('/api/remove', { data: { id } })).status(), 404)
  assert.equal((await alice.post('/api/replay', { data: { map: id, state: 's1' } })).status(), 400)
  assert.equal((await alice.post('/api/resume', { data: { map: id } })).status(), 400)
  assert.equal((await alice.post('/api/scan', { data: { url: 'http://localhost' } })).status(), 400)
  assert.equal((await upload(bob)).status(), 201)
  assert.equal((await bob.post('/api/remove', { data: { id } })).status(), 200)
  assert.equal((await bob.get(image)).status(), 404)
  assert.equal((await alice.get(image)).status(), 200)
  assert.equal((await (await alice.get(path)).json()).imported, true)

  browser = await chromium.launch()
  const page = await browser.newPage({ storageState: await alice.storageState(), viewport: { width: 390, height: 844 } })
  // The broker is deliberately offline. No request can reach the target.
  await page.goto(baseURL + '/workspace')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByRole('button', { name: 'Options' }).click()
  assert.equal(await page.getByLabel('Total state limit').inputValue(), '500')
  await page.getByLabel('Start URL').fill('https://1.1.1.1/')
  await page.getByRole('button', { name: 'Start mapping' }).click()
  await page.getByText(/Automatic retry/).waitFor()
  const running = await (await alice.get('/api/job')).json()
  assert.equal(running.phase, 'waiting')
  assert.equal(running.snapshot.background, true)
  assert.equal(await (await bob.get('/api/job')).json(), null)
  assert.equal((await bob.post('/api/stop', { data: { job: running.id } })).status(), 404)
  // The API can be reachable a few seconds before the worker is ready.
  await page.route('**/api/job', route => route.fulfill({ status: 503, json: { error: 'Worker restarting' } }), { times: 1 })
  await page.reload()
  await page.getByText(/Automatic retry/).waitFor()
  assert.equal((await (await alice.get('/api/job')).json()).id, running.id)
  await page.route('**/api/job?waiting=*', route => route.abort(), { times: 1 })
  await page.getByText(/Reconnecting to your scan/).waitFor()
  await page.getByText(/Reconnecting to your scan/).waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('button', { name: 'Pause' }).isDisabled(), true)
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByRole('button', { name: 'New project' }).waitFor()
  assert.equal((await (await alice.get('/api/job')).json()).status, 'canceled')
  await page.goto(baseURL + '/workspace#' + id)
  await page.getByRole('button', { name: 'Export map' }).waitFor()
  await page.getByLabel('Your account').click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL(baseURL + '/')
  // A second client still holds the old cookie. The database session must have been revoked.
  assert.equal((await alice.get(path)).status(), 401)
  assert.equal((await alice.get(image)).status(), 401)
})
