import { chromium, type Browser, type BrowserContext, type Page, type Request, type Response } from 'playwright'
import { matchAddress, RateLimitError, sameControl, type Control, type RateLimit, type Screen, type Snapshot, type Step } from './model.ts'
import { click, observe, UnavailableStep } from './observe.ts'
import { linkParameterChanges } from './compare.ts'
import { checkSession, SessionError, type Session } from './session.ts'
import type { FormCase, FormPlan } from './forms.ts'

export { RateLimitError, retryWindow } from './model.ts'

export class BrowserVerification extends Error {}
export class BrowserUnavailable extends Error {}

// Request routing disables Chromium's normal cache. Share only explicitly public,
// immutable files within this scan. Documents and app data always go to the site.
export class AssetCache {
  private files = new Map<string, { headers: Record<string, string>; body: Buffer; expires: number }>()
  private remaining = 16 * 1024 * 1024

  get(request: Request) {
    const file = this.files.get(request.resourceType() + ' ' + request.url())
    if (file && file.expires > Date.now() && request.method() === 'GET' && !request.headers().range)
      return { headers: file.headers, body: file.body }
  }

  async remember(response: Response) {
    const request = response.request()
    if (response.status() !== 200 || request.method() !== 'GET' ||
        !['stylesheet', 'script', 'font', 'image'].includes(request.resourceType())) return
    const key = request.resourceType() + ' ' + request.url()
    if (this.files.has(key) || this.files.size >= 256) return
    const policy = (response.headers()['cache-control'] || '').toLowerCase().split(',').map(s => s.trim())
    if (!policy.includes('public') || !policy.includes('immutable') ||
        policy.some(s => /^(no-store|no-cache|private)\b/.test(s))) return
    const headers = await response.allHeaders()
    const maxAge = Number(policy.find(s => /^max-age=\d+$/.test(s))?.slice(8))
    const expires = Date.now() + (maxAge - Number(headers.age || 0)) * 1000
    if (!(expires > Date.now()) || 'set-cookie' in headers || headers['content-range'] ||
        headers.vary && headers.vary.toLowerCase() !== 'accept-encoding' ||
        Number(headers['content-length']) > this.remaining) return
    const body = await response.body()
    if (body.length > this.remaining || this.files.has(key)) return
    // Playwright returns the decoded bytes.
    delete headers['content-encoding']
    delete headers['content-length']
    delete headers['transfer-encoding']
    this.remaining -= body.length
    this.files.set(key, { headers, body, expires })
  }
}

export type BrowserOptions = {
  signal?: AbortSignal
  storageState?: string | Session['storageState']
  tabStorage?: Session['tabStorage']
  startText?: string
  signIn?: () => Promise<Session>
  forms?: FormPlan
  allowLocalPosts?: boolean
  onBlocked?: () => void
  onStart?: () => void
  onRateLimit?: (limit: RateLimit) => void
  traffic?: Snapshot['traffic']
  assets?: AssetCache
  viewerOrigin?: string
  needsImage?: (key: string) => boolean
  onRevisit?: (source: Screen, live: Visit['live']) => void
}

async function hostedBrowser(signal?: AbortSignal) {
  const base = process.env.FAUNUS_BROWSER_URL!
  const headers = { authorization: 'Bearer ' + process.env.FAUNUS_BROWSER_KEY }
  const release = async () => {
    await fetch(base, { method: 'DELETE', headers, signal: AbortSignal.timeout(5000) }).catch(() => {})
  }
  try {
    const result = await fetch(base, { method: 'POST', headers, signal: AbortSignal.timeout(25000) })
    if (!result.ok) throw new Error()
    const { path } = await result.json()
    if (signal?.aborted) throw signal.reason
    const browser = await chromium.connect('ws://' + new URL(base).hostname + ':3131' + path, { timeout: 10000 })
    return { browser, release }
  } catch {
    await release()
    throw new BrowserUnavailable('Could not start the isolated browser. Try again in a moment.')
  }
}

export async function runBrowser<T>(options: BrowserOptions, work: (browser: Browser) => Promise<T>, headless = true) {
  options.signal?.throwIfAborted()
  // When the caller handles Ctrl+C, let it finish or cancel the active step.
  const remote = process.env.FAUNUS_WORKER_KEY ? await hostedBrowser(options.signal) : undefined
  const browser = remote?.browser ?? await chromium.launch({ headless, handleSIGINT: !options.signal }).catch((error: Error) => {
    if (error.message.includes("Executable doesn't exist"))
      throw new Error('Chromium is missing. Run npm run setup in the Faunus folder.')
    throw error
  })
  const stop = () => { void browser.close() }
  options.signal?.addEventListener('abort', stop, { once: true })
  try {
    options.signal?.throwIfAborted()
    return await work(browser)
  } finally {
    options.signal?.removeEventListener('abort', stop)
    try { await browser.close() }
    finally { await remote?.release() }
  }
}

// These signed-out GitHub views request data via POST. Match the operation
// and payload together. A URL or a method override alone isn't enough.
export async function githubRead(url: URL, type: string, body: Buffer) {
  if (url.origin !== 'https://github.com' || url.username || url.password || body.length > 256 * 1024) return
  const path = /^\/[\w.-]+\/[\w.-]+\/(.+)$/.exec(url.pathname)?.[1]
  const diff = path && /^diffs\/[a-f0-9]{40}\.\.[a-f0-9]{40}$/.test(path)
  if (diff) {
    const query = url.searchParams
    if (query.size !== 2 || !/^[a-f0-9]{40}$/.test(query.get('base_sha') || '') ||
        !/^(true|false|0|1)$/.test(query.get('whitespace_ignored') || '')) return
  } else if (url.search) return
  if ((path === '_file_tree' || path === 'branches/deferred_metadata') && type.split(';')[0] === 'application/json') {
    const data = JSON.parse(body.toString())
    if (path === 'branches/deferred_metadata' && Array.isArray(data?.branches) && Object.keys(data).length === 1 &&
        data.branches.length && data.branches.every((name: unknown) => typeof name === 'string')) return 'GitHub branch metadata'
    if (path === '_file_tree' && data && Object.keys(data).length === 3 &&
        ['branch', 'start', 'stop'].every(key => typeof data[key] === 'string')) return 'GitHub file tree'
  }
  const badges = url.pathname === '/commits/badges'
  const checks = path === 'commits/checks-statuses-rollups'
  if ((!badges && !checks && !diff) || !type.startsWith('multipart/form-data;')) return
  const fields = await new globalThis.Response(new Uint8Array(body), { headers: { 'content-type': type } }).formData()
  if (fields.getAll('_method').length !== 1 || String(fields.get('_method')).toUpperCase() !== 'GET') return
  const allowed = badges ? ['id', 'badge_size', 'dropdown_direction', 'pull_request_id', 'pull_request_repository_id']
    : checks ? ['oid', 'dropdown_direction', 'disable_live_updates'] : ['path']
  let hasTarget = false
  for (const [key, value] of fields) {
    if (typeof value !== 'string') return
    if (key === '_method') continue
    const name = /^items\[item-\d+\]\[(\w+)\]$/.exec(key)?.[1]
    if (!name || !allowed.includes(name)) return
    if (name === allowed[0] && value) hasTarget = true
  }
  if (hasTarget) return badges ? 'GitHub commit badges' : checks ? 'GitHub check statuses' : 'GitHub file diffs'
}

async function restrict(context: BrowserContext, origin: string, options: BrowserOptions, appPostPaths?: string[]) {
  let post: FormCase | undefined
  let postError: string | undefined
  function recordPost(operation: string, status: number | 'blocked') {
    if (!options.traffic) return
    if (status === 'blocked') options.traffic.blockedPosts = (options.traffic.blockedPosts || 0) + 1
    const rows = options.traffic.appPosts ??= []
    const row = rows.find(row => row.operation === operation && row.status === status)
    if (row) row.count++
    else rows.push({ operation, status, count: 1 })
  }
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (process.env.FAUNUS_WORKER_KEY && (!['https:', 'http:'].includes(url.protocol) || url.port || url.username || url.password)) {
      options.onBlocked?.()
      return route.abort('blockedbyclient').catch(() => {})
    }
    const external = url.origin !== origin
    const viewer = url.origin === options.viewerOrigin && !url.pathname.startsWith('/example/')
    if (options.allowLocalPosts && post && !external && !viewer && request.method() === 'POST' && origin + post.action === url.href &&
        request.isNavigationRequest() && !request.frame().parentFrame()) {
      const fields = Object.entries(post.fields)
      post = undefined
      const body = new URLSearchParams(request.postData() || '')
      if (request.headers()['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded' ||
          body.size !== fields.length || fields.some(([key, value]) => body.get(key) !== value.replace(/\r\n?|\n/g, '\r\n'))) {
        postError = 'The submitted fields changed. Faunus blocked the local POST.'
      } else {
        if (options.traffic) options.traffic.requests++
        try {
          const response = await route.fetch({ maxRedirects: 0, timeout: 12000 })
          if (![307, 308].includes(response.status())) return await route.fulfill({ response })
          postError = 'The local POST returned a redirect that would repeat the write. Faunus stopped after the first request.'
        } catch {
          postError = 'The local POST could not be confirmed. Check the test app before trying again.'
        }
      }
      options.onBlocked?.()
      return route.abort('blockedbyclient').catch(() => {})
    }
    const appPost = !external && request.method() === 'POST' && ['fetch', 'xhr'].includes(request.resourceType())
    if (appPost && !viewer && origin !== options.viewerOrigin && !request.isNavigationRequest() &&
        !request.frame().parentFrame() && URL.parse(request.frame().url())?.origin === origin &&
        !Object.keys(request.headers()).some(name => /^x-(http-)?method(-override)?$/i.test(name))) {
      const operation = !url.search && appPostPaths?.includes(url.pathname) ? url.pathname :
        !options.storageState && origin === 'https://github.com' &&
        await githubRead(url, request.headers()['content-type'] || '', request.postDataBuffer() || Buffer.alloc(0)).catch(() => undefined)
      if (operation) {
        if (options.traffic) options.traffic.requests++
        // Never let a redirect resend a POST to a second endpoint.
        const response = await route.fetch({ maxRedirects: 0, timeout: 12000 }).catch(() => undefined)
        const status = response?.status() ?? 0
        recordPost(operation, status)
        if (response && (status < 300 || status >= 400)) return route.fulfill({ response })
        return route.abort('failed').catch(() => {})
      }
    }
    if (viewer || !['GET', 'HEAD'].includes(request.method()) ||
        (external && options.storageState && url.hostname === new URL(origin).hostname) ||
        (external && !['image', 'font', 'stylesheet', 'script', 'media'].includes(request.resourceType()))) {
      if (appPost) {
        // Unknown paths, query values and payloads can contain private data.
        const reason = origin === 'https://github.com' && url.pathname === '/users/set_protocol' ? 'GitHub clone preference'
          : url.search ? 'Path with query parameters' : 'Unapproved app request'
        recordPost(reason, 'blocked')
      }
      options.onBlocked?.()
      return route.abort('blockedbyclient')
    }
    if (!external && options.traffic) {
      const file = options.assets?.get(request)
      if (file) {
        options.traffic.reused++
        return route.fulfill(file)
      }
      options.traffic.requests++
    }
    return route.continue()
  })
  await context.routeWebSocket('**/*', socket => { options.onBlocked?.(); void socket.close() })
  await context.addInitScript(tests => {
    document.addEventListener('submit', event => {
      const button = event.submitter
      const form = event.target
      if (button && form instanceof HTMLFormElement && window === window.top && tests.some(t =>
        location.href === t.source && t.name === button.getAttribute('data-statewalk-submit') &&
        t.dest === form.action && t.method === form.method.toUpperCase())) {
        button.removeAttribute('data-statewalk-submit')
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
    }, true)
    window.open = () => null
  }, options.forms?.forms.map(t => ({ source: origin + t.path, dest: origin + t.action, method: t.method, name: t.name })) || [])
  context.on('dialog', dialog => { void dialog.dismiss().catch(() => {}) })
  return {
    arm(test: FormCase) { post = test },
    check() {
      if (postError) throw new Error(postError)
      if (post) throw new Error('No matching native POST reached the test endpoint. Check the submit handler.')
    },
  }
}

async function capture(page: Page) {
  return page.screenshot({ type: 'jpeg', quality: 78, animations: 'disabled', caret: 'hide',
    mask: [page.locator('input[type=password], input[autocomplete=one-time-code]')], timeout: 5000 })
}

export type Visit = {
  image?: Buffer
  live: Awaited<ReturnType<typeof observe>>
  step: number
  sameView: boolean
}

type PriorView = Pick<Visit['live'], 'key' | 'observation' | 'defaults'> & { destination?: string; panel?: string }

async function readView(page: Page, origin: string, waitMs: number, inFlight: Set<Request>, options: BrowserOptions,
  before: PriorView | undefined, takeImage: (key: string) => boolean, expected?: { screen: Screen; action: Control }) {
  const until = Date.now() + waitMs + 2000
  const marker = before ? undefined : options.startText?.toLowerCase()
  // Wait longer for the linked view and approved app POSTs than for background traffic.
  const loading = () => Date.now() < until ? inFlight.size > 0 : [...inFlight].some(request => {
    const url = new URL(request.url())
    return url.origin === origin && (url.pathname === before?.destination || request.method() === 'POST')
  })
  let routeDeadline: number | undefined
  let controlDeadline: number | undefined
  let delay = waitMs
  let captures = 0
  for (;;) {
    try {
      await page.waitForLoadState('domcontentloaded')
      await page.waitForTimeout(delay)
      delay = 80
      let waited = false
      while (loading() || Date.now() < until && await page.evaluate(({ marker, panel }) => {
        // aria-expanded can flip before the controlled panel is mounted.
        if (panel && !Array.from(document.querySelectorAll(panel)).some(el =>
          el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.matches('[aria-busy=true]'))) return true
        return !document.body || !!document.querySelector('main[aria-busy=true],[role=main][aria-busy=true]') ||
          /^(loading|loading[. …]+|please wait[. …]*)$/i.test(document.body.innerText.trim()) ||
          !!marker && !document.body.innerText.replace(/\s+/g, ' ').toLowerCase().includes(marker)
      }, { marker, panel: before?.panel })) {
        if (Date.now() >= until + 10000) throw new Error('The page was still loading data when observation ended.')
        waited = true
        await page.waitForTimeout(80)
      }
      // A slow route can start its data requests just after it mounts.
      if (waited) {
        delay = Math.min(waitMs, 220)
        continue
      }
      if (options.storageState) await checkSession(page, origin, marker, !!options.traffic?.blockedPosts)
      else {
        const current = new URL(page.url())
        if (current.protocol === 'http:' && origin.startsWith('https:'))
          throw new Error('Navigation switched from HTTPS to HTTP.')
        if (current.origin !== origin) throw new Error('Navigation left the starting origin.')
      }
      const live = await observe(page, options.forms, !!options.storageState, before?.defaults)
      const sameView = live.key === before?.key
      if (sameView && before.destination && Date.now() < until) continue
      // A client-side router may update history before replacing the previous view.
      const previous = before?.observation
      if (previous && previous.url.split('#')[0] !== live.observation.url.split('#')[0] && previous.bodyHash === live.observation.bodyHash &&
          previous.heading === live.observation.heading) {
        routeDeadline ??= Date.now() + 650
        if (Date.now() < routeDeadline) continue
      }
      // Hydration can restore a tab or add a button after the URL and text arrive.
      if (expected && !expected.action.formCase && matchAddress(expected.screen.url) === matchAddress(live.observation.url) &&
          (expected.screen.contextHash !== live.observation.contextHash ||
          !expected.action.href && !live.actions.some(a => !a.skip && sameControl(a, expected.action)))) {
        controlDeadline ??= Math.min(until, Date.now() + 800)
        if (Date.now() < controlDeadline) continue
      }
      if (loading()) continue
      if (!takeImage(live.key)) return { live, sameView }
      const image = await capture(page)
      const after = await observe(page, options.forms, !!options.storageState, before?.defaults)
      if (!loading() && live.shape === after.shape && live.observation.url === after.observation.url) return { live, sameView, image }
      // Even if loading used the entire wait, allow a fresh capture of the settled page, never a second click.
      if (++captures >= 3) throw new Error('The view changed while taking its screenshot. Increase the settle time.')
    } catch (error) {
      // Read the new document if a late redirect interrupted inspection. Never retry a click.
      if (Date.now() >= until || !/Execution context was destroyed|There is no document body/.test(String(error))) throw error
    }
  }
}

export async function walk(
  browser: Browser, map: Snapshot, path: Step[], options: BrowserOptions,
  onVisit: (visit: Visit) => Promise<Step | void>, everyStep = false,
) {
  options.signal?.throwIfAborted()
  const mobile = map.scope.viewport === 'mobile'
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile, hasTouch: mobile, storageState: options.storageState,
    reducedMotion: 'reduce', colorScheme: 'light', acceptDownloads: false, serviceWorkers: 'block',
  })
  let limited: RateLimitError | undefined
  let expired: SessionError | undefined
  try {
    const origin = new URL(map.url).origin
    const forms = await restrict(context, origin, options, map.scope.appPostPaths)
    const page = await context.newPage()
    let opening = true
    let documentStatus = 0
    page.on('response', response => {
      if (new URL(response.url()).origin !== origin) return
      const request = response.request()
      const document = request.isNavigationRequest() && request.frame() === page.mainFrame()
      if (document) documentStatus = response.status()
      if (options.storageState && response.status() === 401 && (document || ['xhr', 'fetch'].includes(request.resourceType()))) {
        expired = new SessionError('The app returned HTTP 401. Your session may have expired. Sign in again to continue.')
        void page.close().catch(() => {})
        return
      }
      if (response.status() !== 429) {
        void options.assets?.remember(response).catch(() => {})
        return
      }
      const source = document
        ? opening ? 'Start page' : 'Destination page'
        : ['fetch', 'xhr'].includes(request.resourceType()) ? 'App request' : 'Page resource'
      const error = new RateLimitError(source, response.headers()['retry-after'])
      if (!limited || error.limit.retryAt > limited.limit.retryAt) {
        limited = error
        options.onRateLimit?.(error.limit)
      }
      void page.close().catch(() => {})
    })
    const inFlight = new Set<Request>()
    page.on('request', request => {
      if (['fetch', 'xhr', 'script'].includes(request.resourceType()) || request.isNavigationRequest() && request.frame() === page.mainFrame())
        inFlight.add(request)
    })
    page.on('requestfinished', request => inFlight.delete(request))
    page.on('requestfailed', request => inFlight.delete(request))
    context.on('page', popup => { if (popup !== page) void popup.close().catch(() => {}) })
    page.setDefaultTimeout(6000)
    const seed = options.tabStorage?.length && await page.addInitScript(({ origin, entries }) => {
      if (window === window.top && location.origin === origin)
        for (const [key, value] of entries) sessionStorage.setItem(key, value)
    }, { origin, entries: options.tabStorage })
    options.onStart?.()
    const response = await page.goto(map.url, { waitUntil: 'domcontentloaded', timeout: 12000 })
    if (seed) await seed.dispose()
    if (!response?.ok()) throw new Error('The start page returned HTTP ' + (response?.status() ?? 'error') + '.')
    opening = false
    let beforeAction: PriorView | undefined
    for (let step = 0; ; step++) {
      options.signal?.throwIfAborted()
      const visiting = everyStep || step >= path.length
      const saved = path[step]
      const screen = saved && map.states.find(s => s.id === saved.from)
      const expected = screen && { screen, action: screen.actions[saved.index] }
      const view = await readView(page, origin, map.scope.waitMs, inFlight, options, beforeAction,
        key => everyStep || visiting && beforeAction?.key !== key && !!options.needsImage?.(key), expected).finally(forms.check)
      const { live } = view
      if (documentStatus >= 400) throw new Error('The destination page returned HTTP ' + documentStatus + '.')
      // A verification interstitial can return HTTP 200. Never treat a short
      // heading or an empty app view alone as evidence of a challenge.
      const { title, heading } = live.observation
      if (/^client challenge$/i.test(title) && !heading && !live.text && !live.actions.length ||
          /^just a moment[. …]*$/i.test(title) && /verify (you are|you're) human|checking your browser/i.test(live.text))
        throw new BrowserVerification('The site requested browser verification. Faunus stopped without recording the verification page.')
      const next = visiting ? await onVisit({ ...view, step }) : undefined
      const target = path[step] || next
      if (!target) break
      const source = map.states.find(state => state.id === target.from)!
      options.onRevisit?.(source, live)
      const exact = source.fingerprint === live.observation.fingerprint
      const formCase = source.actions[target.index].formCase
      const write = formCase && options.forms?.forms.some(test => test.name === formCase && test.method === 'POST')
      if ((!everyStep || write) && (source.contextHash !== live.observation.contextHash ||
          source.structureHash !== live.observation.structureHash && !source.contextHash)) {
        const params = linkParameterChanges(source.actions, live.actions)
        const detail = params ? 'URL parameters · ' + params + '.' :
          source.url !== live.observation.url ? 'A different URL opened.' :
          source.heading !== live.observation.heading ? 'The page heading changed.' :
          source.statusHash !== live.observation.statusHash ? 'The status or alert changed.' :
          source.actions.length !== live.actions.length ? 'Control count changed from ' + source.actions.length + ' to ' + live.actions.length + '.' :
          'The active view or controls changed.'
        throw new UnavailableStep('The starting view changed while exploring this path. ' + detail, target)
      }
      if (!exact) {
        if (matchAddress(source.url) !== matchAddress(live.observation.url) || source.kind !== live.observation.kind ||
            source.background !== live.observation.background || source.focus !== live.observation.focus)
          throw new UnavailableStep('The path reached a different view. Refresh the map to explore it.', target)
      }
      const href = source.actions[target.index].href
      const destination = href && href.split('#')[0] !== live.observation.url.slice(origin.length).split('#')[0]
        ? new URL(href, origin).pathname : undefined
      beforeAction = { key: live.key, observation: live.observation, defaults: live.defaults, destination }
      beforeAction.panel = await click(page, live.actions, source.actions, target, exact, options.forms, forms.arm).catch(error => {
        forms.check()
        throw error
      })
      if (!everyStep && source.structureHash !== live.observation.structureHash)
        source.adjusted = (source.adjusted || 0) + 1
      // Moving away from an expanded menu can close it. Clear incidental
      // hover effects only when we weren't opening a disclosure.
      if (!mobile && !source.actions[target.index].flags?.includes('expanded=false')) await page.mouse.move(-1, -1)
    }
  } finally {
    await context.close()
    if (limited) throw limited
    if (expired) throw expired
  }
}

export function readableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED/.test(message)) return 'The hosted browser couldn’t reach this site. Check its public address or scan locally.'
  if (/ERR_CONNECTION_REFUSED/.test(message)) return 'Could not connect. Check the URL and make sure the app is running.'
  if (/ERR_NAME_NOT_RESOLVED/.test(message)) return 'This address could not be found. Check the hostname.'
  if (/ERR_BLOCKED_BY_CLIENT/.test(message)) return 'Navigation was blocked by the exploration policy. Try the final URL after redirects.'
  if (/ERR_CERT/.test(message)) return 'The site’s HTTPS certificate is invalid. Use a trusted test URL.'
  if (/Execution context was destroyed/.test(message)) return 'The page navigated during inspection and did not settle in time.'
  if (message.includes('intercepts pointer events')) return 'Another element covered the control and intercepted the click.'
  if (message.includes('outside of the viewport')) return 'The browser could not scroll the control into view.'
  if (message.includes('Element is not attached to the DOM')) return 'The page replaced the control before the click finished.'
  if (message.includes('element is not stable')) return 'The control was still moving when Faunus tried to click.'
  if (message.includes('element is not visible')) return 'The control stopped being visible before the click.'
  if (/Timeout .* exceeded/.test(message)) return message.includes('click')
    ? 'The control was covered, unavailable or took too long to respond.'
    : 'The page took too long to load.'
  return message.split('\n')[0].replace(/^elementHandle\.evaluate(?:Handle)?: Error: /, '').slice(0, 320)
}
