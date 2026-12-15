import type { Browser, BrowserContext, Page } from 'playwright'
import { RateLimitError, type Snapshot } from './model.ts'

export type Session = {
  storageState: Awaited<ReturnType<BrowserContext['storageState']>>
  tabStorage: [string, string][]
  startText: string
}

export class SessionError extends Error {}

export function sensitiveAddress(url: URL) {
  const fragment = new URLSearchParams(url.hash.slice(1).split('?').at(-1))
  return !!(url.username || url.password || [...url.searchParams.keys(), ...fragment.keys()].some(key =>
    /^(?:access_token|refresh_token|id_token|token|code|session(?:_?id)?|password|api_key|signature|x-amz-signature)$/i.test(key)))
}

export function checkStartAddress(address: string) {
  if (sensitiveAddress(new URL(address)))
    throw new SessionError('Use a stable app URL without sign-in codes, tokens or credentials.')
}

export async function checkSession(page: Page, origin: string, startText?: string, blockedPost = false) {
  const url = new URL(page.url())
  if (url.origin !== origin)
    throw new SessionError('Return to ' + origin + ' after signing in. Faunus can only map the original site.')
  checkStartAddress(url.href)
  const view = await page.evaluate(expected => ({
    challenge: [...document.querySelectorAll('input[type=password], input[autocomplete=one-time-code]')]
      .some(input => input.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
    heading: document.querySelector('h1,[role=heading]')?.textContent?.trim(),
    found: !expected || document.body?.innerText.replace(/\s+/g, ' ').toLowerCase().includes(expected),
  }), startText?.toLowerCase())
  if (view.challenge || /(?:^|\/)(?:log-?in|sign-?in|oauth\/authorize|auth\/callback|mfa)(?:\/|$|\?)/i.test(url.pathname + url.hash.replace(/^#/, '/')) ||
      /^(?:log in|sign in|login|verify your identity)(?: to .*)?$/i.test(view.heading || ''))
    throw new SessionError('Faunus reached a sign-in or verification screen. Sign in again and open the app before continuing.')
  if (!view.found)
    throw new SessionError('The signed-in start page didn’t show the expected text. ' + (blockedPost
      ? 'Faunus blocked app POST requests that may load this data. Check the test app’s data access.'
      : 'Check the start URL and sign in again.'))
}

// The login browser never produces evidence. Only the app's session is handed to the isolated explorer.
export async function signIn(browser: Browser, map: Snapshot, viewer: string, signal: AbortSignal,
  ask: (signal: AbortSignal, problem?: string) => Promise<string>): Promise<Session> {
  const { origin, hostname } = new URL(map.url)
  const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' })
  await context.route(viewer + '/**', route => origin === viewer && new URL(route.request().url()).pathname.startsWith('/example/')
    ? route.continue() : route.abort())
  const closed = new AbortController()
  const stop = () => closed.abort(new SessionError('The sign-in window closed. Start again and leave it open until you continue.'))
  browser.once('disconnected', stop)
  context.on('page', tab => tab.on('close', () => { if (!context.pages().length) stop() }))
  const page = await context.newPage()
  const waiting = AbortSignal.any([signal, closed.signal, AbortSignal.timeout(10 * 60_000)])
  try {
    const response = await page.goto(map.url, { waitUntil: 'commit', timeout: 20000 })
    if (response?.status() === 429) throw new RateLimitError('Start page', response.headers()['retry-after'])
    let problem: string | undefined
    for (;;) {
      const startText = await ask(waiting, problem)
      try {
        const app = context.pages().findLast(tab => new URL(tab.url()).origin === origin)
        if (!app) throw new SessionError('Finish signing in and return to ' + origin + ' in the separate window.')
        await checkSession(app, origin, startText)
        const tabStorage = await app.evaluate(expected => {
          if (location.origin !== expected) throw new Error('The sign-in page changed.')
          return Object.entries(sessionStorage) as [string, string][]
        }, origin)
        const state = await context.storageState({ indexedDB: true })
        const cookies = state.cookies.filter(cookie => cookie.domain === hostname ||
          cookie.domain.startsWith('.') && ('.' + hostname).endsWith(cookie.domain))
          .map(cookie => ({ ...cookie, domain: hostname }))
        const origins = state.origins.filter(item => item.origin === origin)
        if (!cookies.length && !tabStorage.length && !origins.some(item => item.localStorage.length ||
            'indexedDB' in item && Array.isArray(item.indexedDB) && item.indexedDB.length))
          throw new SessionError('No reusable browser session found. Finish signing in, then open the app in this window.')
        return { storageState: { cookies, origins }, tabStorage, startText }
      } catch (error) {
        if (!(error instanceof SessionError)) throw error
        problem = error.message
      }
    }
  } catch (error) {
    if (waiting.aborted) {
      if (waiting.reason?.name === 'TimeoutError') throw new SessionError('Sign-in timed out after 10 minutes. Start again.')
      throw waiting.reason
    }
    if (error instanceof SessionError || error instanceof RateLimitError) throw error
    throw new SessionError('Couldn’t open or read the sign-in window. Check the app URL and try again.')
  }
}
