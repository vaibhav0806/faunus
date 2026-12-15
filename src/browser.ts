import { chromium, type Browser, type BrowserContext, type Page, type Request, type Response } from 'playwright'
import { matchAddress, RateLimitError, type RateLimit, type Screen, type Snapshot, type Step } from './model.ts'
import { click, observe } from './observe.ts'
import { linkParameterChanges } from './compare.ts'
import { checkSession, SessionError, type Session } from './session.ts'
import type { FormCase, FormPlan } from './forms.ts'

export { RateLimitError, retryWindow } from './model.ts'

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

export async function runBrowser<T>(options: BrowserOptions, work: (browser: Browser) => Promise<T>, headless = true) {
  options.signal?.throwIfAborted()
  // When the caller handles Ctrl+C, let it finish or cancel the active step.
  const browser = await chromium.launch({ headless, handleSIGINT: !options.signal }).catch((error: Error) => {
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
    await browser.close()
  }
}

async function restrict(context: BrowserContext, origin: string, options: BrowserOptions) {
  let post: FormCase | undefined
  let postError: string | undefined
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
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
    if (viewer || !['GET', 'HEAD'].includes(request.method()) ||
        (external && options.storageState && url.hostname === new URL(origin).hostname) ||
        (external && !['image', 'font', 'stylesheet', 'script', 'media'].includes(request.resourceType()))) {
      if (!external && request.method() === 'POST' && options.traffic && ['fetch', 'xhr'].includes(request.resourceType()))
        options.traffic.blockedPosts = (options.traffic.blockedPosts || 0) + 1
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

type PriorView = Pick<Visit['live'], 'key' | 'observation'> & { destination?: string }

async function readView(page: Page, origin: string, waitMs: number, inFlight: Set<Request>, options: BrowserOptions,
  before: PriorView | undefined, takeImage: (key: string) => boolean) {
  const until = Date.now() + waitMs + 2000
  const marker = before ? undefined : options.startText?.toLowerCase()
  let routeDeadline: number | undefined
  let delay = waitMs
  let captures = 0
  for (;;) {
    try {
      await page.waitForLoadState('domcontentloaded')
      await page.waitForTimeout(delay)
      delay = 80
      while (Date.now() < until && (inFlight.size || await page.evaluate(expected =>
        !document.body || !!document.querySelector('main[aria-busy=true],[role=main][aria-busy=true]') ||
        /^(loading|loading[. …]+|please wait[. …]*)$/i.test(document.body.innerText.trim()) ||
        !!expected && !document.body.innerText.replace(/\s+/g, ' ').toLowerCase().includes(expected), marker))) {
        await page.waitForTimeout(80)
      }
      // A router may fetch the linked page with its own query parameters. Ignore unrelated background traffic here.
      if (before?.destination) {
        while ([...inFlight].some(request => {
          const url = new URL(request.url())
          return url.origin === origin && url.pathname === before.destination
        })) {
          if (Date.now() >= until + 4000) throw new Error('The linked page was still loading when observation ended.')
          await page.waitForTimeout(80)
        }
      }
      if (options.storageState) await checkSession(page, origin, marker, !!options.traffic?.blockedPosts)
      else if (new URL(page.url()).origin !== origin) throw new Error('Navigation left the starting origin.')
      const live = await observe(page, options.forms, !!options.storageState)
      const sameView = live.key === before?.key
      if (sameView && before.destination && Date.now() < until) continue
      // A client-side router may update history before replacing the previous view.
      const previous = before?.observation
      if (previous && previous.url.split('#')[0] !== live.observation.url.split('#')[0] && previous.bodyHash === live.observation.bodyHash &&
          previous.heading === live.observation.heading) {
        routeDeadline ??= Date.now() + 650
        if (Date.now() < routeDeadline) continue
      }
      if (!takeImage(live.key)) return { live, sameView }
      const image = await capture(page)
      const after = await observe(page, options.forms, !!options.storageState)
      if (live.shape === after.shape && live.observation.url === after.observation.url) return { live, sameView, image }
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
    const forms = await restrict(context, origin, options)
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
      const view = await readView(page, origin, map.scope.waitMs, inFlight, options, beforeAction,
        key => everyStep || visiting && beforeAction?.key !== key && !!options.needsImage?.(key)).finally(forms.check)
      const { live } = view
      if (documentStatus >= 400) throw new Error('The destination page returned HTTP ' + documentStatus + '.')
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
          source.actions.length !== live.actions.length ? 'Control count changed from ' + source.actions.length + ' to ' + live.actions.length + '.' :
          source.statusHash !== live.observation.statusHash ? 'The status or alert changed.' : 'The active view or controls changed.'
        throw new Error('The starting view changed while exploring this path. ' + detail)
      }
      if (!exact) {
        if (matchAddress(source.url) !== matchAddress(live.observation.url) || source.kind !== live.observation.kind ||
            source.background !== live.observation.background || source.focus !== live.observation.focus)
          throw new Error('The path reached a different view. Refresh the map to explore it.')
      }
      const href = source.actions[target.index].href
      const destination = href && href.split('#')[0] !== live.observation.url.slice(origin.length).split('#')[0]
        ? new URL(href, origin).pathname : undefined
      beforeAction = { key: live.key, observation: live.observation, destination }
      await click(page, live.actions, source.actions, target, exact, options.forms, forms.arm).catch(error => {
        forms.check()
        throw error
      })
      if (!everyStep && source.structureHash !== live.observation.structureHash)
        source.adjusted = (source.adjusted || 0) + 1
      // A click can leave the pointer over a different row after a re-render.
      if (!mobile) await page.mouse.move(-1, -1)
    }
  } finally {
    await context.close()
    if (limited) throw limited
    if (expired) throw expired
  }
}

export function readableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (/ERR_CONNECTION_REFUSED/.test(message)) return 'Could not connect. Check the URL and make sure the app is running.'
  if (/ERR_NAME_NOT_RESOLVED/.test(message)) return 'This address could not be found. Check the hostname.'
  if (/ERR_BLOCKED_BY_CLIENT/.test(message)) return 'Navigation was blocked by the exploration policy. Try the final URL after redirects.'
  if (/ERR_CERT/.test(message)) return 'The site’s HTTPS certificate is invalid. Use a trusted test URL.'
  if (/Execution context was destroyed/.test(message)) return 'The page navigated during inspection and did not settle in time.'
  if (message.includes('intercepts pointer events')) return 'Another element covered the control and intercepted the click.'
  if (message.includes('outside of the viewport')) return 'The browser could not scroll the control into view.'
  if (message.includes('element is not stable')) return 'The control was still moving when Faunus tried to click.'
  if (message.includes('element is not visible')) return 'The control stopped being visible before the click.'
  if (/Timeout .* exceeded/.test(message)) return message.includes('click')
    ? 'The control was covered, unavailable or took too long to respond.'
    : 'The page took too long to load.'
  return message.split('\n')[0].replace(/^elementHandle\.evaluate(?:Handle)?: Error: /, '').slice(0, 320)
}
