import { createHash } from 'node:crypto'
import type { Page } from 'playwright'
import { fillForm, type FormCase, type FormPlan } from './forms.ts'
import { sensitiveAddress } from './session.ts'
import { ambiguousClick, matchAddress, sameControl, type Control, type Observation, type Step } from './model.ts'

type Sample = Pick<Observation, 'url' | 'title' | 'heading' | 'focus' | 'kind' | 'background'> & {
  content: string
  discoveryText: string
  body: string
  images: string[]
  statuses: string[]
  stateNames: string[]
  layout: string[][]
  behind?: string[][]
  backdrop?: string
  controls: Control[]
  omitted: number
}

// Runs in the page. Resolve the element again before a click, never by stale screen coordinates.
function inspect(target: { index: number; expected: Control } | null): Sample | HTMLElement | null {
  const clean = (raw?: string | null) => (raw || '').trim().replace(/\s+/g, ' ').slice(0, 180)
  // A translated drawer or a collapsed section can give its children nonzero rectangles.
  // Keep offscreen content when scrolling the document or a nested list can reveal it.
  const containers = new Map<HTMLElement, { style: CSSStyleDeclaration; box: DOMRect }>()
  const visible = (el: HTMLElement) => {
    if (el.closest('[inert], [hidden], [aria-hidden="true"]')) return false
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    let { left, right, top, bottom } = el.getBoundingClientRect()
    if (right <= left || bottom <= top) return false
    for (let node: HTMLElement | null = el; node && node !== document.body; node = node.parentElement) {
      let frame = containers.get(node)
      if (!frame) {
        frame = { style: getComputedStyle(node), box: node.getBoundingClientRect() }
        containers.set(node, frame)
      }
      const { style, box } = frame
      if (node !== el) {
        if (style.overflowX === 'hidden' || style.overflowX === 'clip') {
          if (!box.width || right <= box.left || left >= box.right) return false
        } else if (style.overflowX !== 'visible') { left = box.left; right = box.right }
        if (style.overflowY === 'hidden' || style.overflowY === 'clip') {
          if (!box.height || bottom <= box.top || top >= box.bottom) return false
        } else if (style.overflowY !== 'visible') { top = box.top; bottom = box.bottom }
      }
      if (style.position === 'fixed') return right > 0 && left < innerWidth && bottom > 0 && top < innerHeight
    }
    return true
  }
  const label = (el: HTMLElement) => {
    const references = el.getAttribute('aria-labelledby')?.split(/\s+/)
    const named = references?.map(id => el.getRootNode() instanceof ShadowRoot
      ? (el.getRootNode() as ShadowRoot).getElementById(id)?.textContent
      : document.getElementById(id)?.textContent).join(' ')
    return clean(named) || clean(el.getAttribute('aria-label')) ||
      (el instanceof HTMLInputElement ? clean(el.labels?.[0]?.innerText) ||
        clean(el.placeholder) || (['button', 'submit'].includes(el.type) ? clean(el.value) : '') : '') ||
      clean(el.innerText) || clean(el.title) || clean(el.querySelector('img')?.alt)
  }
  const all = (root: ParentNode, selector: string): HTMLElement[] => {
    const matches = Array.from(root.querySelectorAll<HTMLElement>(selector))
    for (const host of root.querySelectorAll('*')) {
      if (host.shadowRoot) matches.push(...all(host.shadowRoot, selector))
    }
    return matches
  }
  const dialog = all(document, 'dialog[open],[role=dialog],[role=alertdialog]').filter(visible).at(-1)
  const root = dialog || document.body
  if (!root) throw new Error('There is no document body on this page.')
  const headings = all(document, 'h1,h2,h3,[role=heading]').filter(visible)
  const heading = clean((headings.find(h => h.matches('h1,[aria-level="1"]')) || headings[0])?.innerText)
  const elements = all(root, 'a[href],button,input:not([type=hidden]),summary,select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=radio],[role=option],[onclick],[aria-expanded]')
    .filter(el => el instanceof HTMLElement && visible(el))
  const controls: Control[] = []
  const optionGroups = new Map<Element, number>()
  const radioGroups = new Map<Node, Map<string, number>>()
  let focus = ''
  let kind: Sample['kind'] = 'Page'
  // Leave room for other sections below long lists, preserving display order for replay.
  const owner = (el: HTMLElement) => el.closest('[role=listbox],[role=combobox]') || el.parentElement
  const interactive = '[onclick],[data-action],[aria-controls],[aria-expanded],[aria-haspopup]'
  const extra = new Set<HTMLElement>()
  if (elements.length > 200) {
    const lists = new Set<Element>()
    const sections = new Set<string>()
    for (const el of elements) {
      if (el instanceof HTMLAnchorElement && !el.matches(interactive)) {
        const folder = el.pathname.replace(/\/$/, '').split('/').slice(0, -1).join('/')
        const section = el.origin + folder
        if (sections.has(section)) extra.add(el)
        else sections.add(section)
      }
      if (el.getAttribute('role') !== 'option') continue
      const list = owner(el)
      if (list && lists.has(list)) extra.add(el)
      else if (list) lists.add(list)
    }
  }
  let slots = Math.max(0, 200 - (elements.length - extra.size))
  const selected = elements.filter(el => !extra.has(el) || slots-- > 0).slice(0, 200)
  for (const el of selected) {
    const link = el instanceof HTMLAnchorElement
    const input = el instanceof HTMLInputElement
    const summary = el.tagName === 'SUMMARY'
    const role = clean(el.getAttribute('role')) || (link ? 'link' : summary ? 'disclosure'
      : input ? el.type : el.matches('select,textarea') ? 'field' : 'button')
    const name = label(el)
    const values: string[] = []
    for (const key of ['expanded', 'pressed', 'selected', 'checked', 'current']) {
      if (el.hasAttribute('aria-' + key)) values.push(key + '=' + el.getAttribute('aria-' + key))
    }
    if (summary) values.push('expanded=' + !!el.closest('details')?.open)
    if (input && ['radio', 'checkbox'].includes(el.type)) values.push('checked=' + el.checked)
    if (el.matches(':required,[aria-required=true]')) values.push('required=true')
    if (el.matches('[readonly],[aria-readonly=true]')) values.push('readonly=true')
    if (el.matches('[aria-invalid=true]')) values.push('invalid=true')
    if (role === 'tab' && values.includes('selected=true') && !focus) {
      kind = 'Tab'
      focus = name
    }
    if (values.includes('expanded=true')) {
      kind = 'Panel'
      focus = name
    }
    const control: Control = { role, name: name || 'Unlabeled ' + role }
    if (role === 'radio') {
      const owner = input && el.name ? el.form || el.getRootNode() : el.closest('[role=radiogroup]')
      if (owner) {
        const key = input ? el.name : ''
        const groups = radioGroups.get(owner) || new Map<string, number>()
        if (!groups.has(key)) groups.set(key, controls.length)
        control.radioGroup = groups.get(key)
        radioGroups.set(owner, groups)
      }
    }
    if (role === 'option') {
      const list = owner(el)
      if (list) {
        if (!optionGroups.has(list)) optionGroups.set(list, optionGroups.size)
        control.optionGroup = optionGroups.get(list)
      }
    }
    if (values.length) control.flags = values.join(' ')
    if (el.closest('nav,[role=navigation]')) control.navigation = true
    const group = el.closest<HTMLElement>('li,tr,article,[role=row],[role=listitem]')
    const context = clean(group?.querySelector<HTMLElement>('h2,h3,h4,th,[role=heading],[role=rowheader]')?.innerText)
      || clean(group?.querySelector<HTMLElement>('td,[role=cell],[role=gridcell]')?.innerText)
      || clean(group?.innerText.replace(name, ''))
    if (context && context !== name) control.context = context
    if (!name) control.skip = 'Unlabeled control'
    else if (el.matches(':disabled,[aria-disabled=true]')) control.skip = 'Disabled'
    else if (el.matches('select,textarea') || (input && !['button', 'checkbox', 'radio', 'submit'].includes(el.type)))
      control.skip = 'Needs input'
    else if (el.matches('button,input') && (el as HTMLButtonElement).form &&
      ['submit', 'reset', 'image'].includes((el as HTMLButtonElement).type)) control.skip = 'Form action'
    else if (el.hasAttribute('download') || el.hasAttribute('formaction')) control.skip = 'Download or form action'
    else if (el.getAttribute('target') && el.getAttribute('target') !== '_self') control.skip = 'Opens another window'
    if (link) {
      if (el.matches(interactive)) control.interactiveLink = true
      const dest = URL.parse(el.href, location.href)
      if (!dest) control.skip = 'Invalid link'
      else if (dest.origin !== location.origin || !['http:', 'https:'].includes(dest.protocol))
        control.skip = 'Outside this origin'
      else {
        control.href = dest.pathname + dest.search + dest.hash
        if (el.hash && !el.hash.startsWith('#/') && dest.pathname === location.pathname &&
          dest.search === location.search && document.getElementById(el.hash.slice(1))) control.skip = 'Page anchor'
      }
    }
    if (!control.skip && (values.includes('selected=true') && (role === 'tab' || role === 'option') ||
      values.includes('current=page') && control.href === location.pathname + location.search + location.hash))
      control.skip = 'Already selected'
    if (target && controls.length === target.index) {
      const check = target.expected
      const allowed = check.formCase ? control.skip === 'Form action' : !control.skip
      return allowed && check.role === control.role && check.name === control.name &&
        check.href === control.href && check.context === control.context && check.flags === control.flags &&
        check.navigation === control.navigation ? el : null
    }
    controls.push(control)
  }
  if (target) return null
  let background: string | undefined
  let behind: string[][] | undefined
  if (dialog) {
    kind = 'Dialog'
    focus = clean(dialog.getAttribute('aria-label')) || clean(dialog.querySelector<HTMLElement>('h1,h2,h3,[role=heading]')?.innerText) || 'Dialog'
    // A shared dialog can dismiss to different tabs even when its own contents match.
    background = all(document, '[aria-selected=true],[aria-pressed=true],[aria-expanded=true],details[open] > summary')
      .filter(el => !dialog.contains(el) && el.getClientRects().length).map(label).filter(Boolean).join(' · ') || undefined
    behind = all(document, 'button,a[href],summary,[role=button],input[type=checkbox],input[type=radio]')
      .filter(el => !dialog.contains(el) && el.getClientRects().length).slice(0, 200)
      .map(el => [label(el), el instanceof HTMLInputElement ? String(el.checked) : ''])
  }
  const readText = (el: HTMLElement) => {
    let value = el.innerText.slice(0, 16000)
    for (const timer of all(el, '[role=timer],time[aria-label*="time" i],[aria-label*="clock" i]').filter(visible)) {
      if (timer.innerText) value = value.replace(timer.innerText, '<clock>')
    }
    return value
  }
  const content = readText(root)
  let discoveryText = content
  for (const el of all(root, '[data-faunus-volatile],[data-statewalk-volatile]').filter(visible)) {
    if (el.childElementCount || el.closest('button,a,summary,h1,h2,h3,[role=heading],[role=status],[role=alert],[data-faunus-state],[data-statewalk-state]') ||
        elements.some(control => control.contains(el))) continue
    const value = el.innerText.trim()
    if (value && content.indexOf(value) >= 0 && content.indexOf(value) === content.lastIndexOf(value))
      discoveryText = discoveryText.replace(value, '<variable>')
  }
  const backdrop = dialog ? readText(document.body).replace(content, '') : undefined
  let body = content
  for (const nav of all(root, 'nav,[role=navigation]').filter(visible)) {
    if (nav.innerText) body = body.replace(nav.innerText, '')
  }
  const images = all(root, 'img').filter(visible).slice(0, 80)
    .map(el => (el.getAttribute('src') || '').slice(0, 1024) + ' ' + el.getAttribute('alt'))
  const statuses = all(root, '[role=status],[role=alert],[data-faunus-state],[data-statewalk-state]').filter(visible).map(readText)
  const stateNames = all(root, '[data-faunus-state],[data-statewalk-state]').filter(visible).map(el => clean(el.dataset.faunusState ?? el.dataset.statewalkState))
  // Compare the shape of the rendered page without saving field values or article text.
  const layout = all(root, 'main,article,aside,form,fieldset,details,table,h1,h2,h3,[role=main],[role=tablist],[role=listbox]')
    .filter(visible).slice(0, 200).map(el => [el.tagName, el.getAttribute('role') || '',
      el instanceof HTMLFormElement ? el.method : '', el.getAttribute('action') || ''])
  for (const el of selected) {
    if (el.matches('input,textarea,select,[role=textbox],[role=combobox]'))
      layout.push([el.tagName, el.getAttribute('type') || '', el.getAttribute('name') || '',
        el.getAttribute('autocomplete') || '', el.getAttribute('pattern') || ''])
    if (el.matches('[onclick],[data-action],[aria-haspopup]'))
      layout.push([el.tagName, el.getAttribute('onclick') || '', el.getAttribute('data-action') || '', el.getAttribute('aria-haspopup') || ''])
  }
  return { url: location.href, title: clean(document.title), heading, kind, focus, background, behind, backdrop,
    controls, content, discoveryText, body, images, statuses, stateNames, layout,
    omitted: Math.max(0, elements.length - controls.length) }
}

export function normalize(text: string) {
  return text.replace(/\b\d+ (seconds?|minutes?) ago\b/gi, '<recent>').replace(/\s+/g, ' ').trim()
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24)
}

const writes = /\b(delete|remove|destroy|discard|erase|uninstall|reset|revoke|disable|deactivate|logout|log out|sign out|sign up|sign in|login|log in|purchase|checkout|pay|buy|order now|donate|submit|publish|send|invite|upload|download|share|create|save|update|confirm|subscribe|unsubscribe|install|deploy|execute|run|start trial|join|accept|allow|apply|add to|mark as|duplicate|move to|enable|connect|unlink|approve|reject|ban|restore|merge|redeem|follow|like|post|book now)\b/i

export function skipReason(control: Control): string | undefined {
  if (control.skip) return control.skip
  let url = control.href || ''
  try { url = decodeURIComponent(url) } catch { return 'Invalid link' }
  const words = (control.name + ' ' + url).replace(/[_-]/g, ' ')
  if (writes.test(words) || /\bclear (all|completed|history|data|cache|cart|messages|notifications)\b/i.test(words) ||
      /^(archive|cancel|clear|close|end|stop|leave)\s+(account|project|task|subscription|workspace|job|membership|order|plan|session|team)\b/i.test(control.name))
    return 'Potential write or account action'
  if (/\.(pdf|zip|exe|dmg|csv|tar|docx?|xlsx?|mp[34])([?#]|$)/i.test(url)) return 'File link'
}

export async function observe(page: Page, plan?: FormPlan, signedIn = false) {
  const sample = await page.evaluate(inspect, null) as Sample
  const { content, controls, omitted, body, images, behind, backdrop, statuses, stateNames, discoveryText, layout, ...labels } = sample
  const foreground = normalize(content)
  const text = backdrop ? foreground + ' ' + normalize(backdrop) : foreground
  const contentHash = digest([foreground, images])
  const bodyHash = digest([normalize(body), images])
  const actions = controls.map(c => {
    if (signedIn && c.href && sensitiveAddress(new URL(c.href, labels.url)))
      return { ...c, href: undefined, skip: 'Link contains a possible credential' }
    return { ...c, skip: skipReason(c) }
  })
  for (const test of plan?.forms || []) {
    if (labels.url !== plan!.origin + test.path) continue
    const matches = actions.filter(c => c.name === test.submit && c.skip === 'Form action')
    for (const control of matches) {
      if (matches.length > 1) control.skip = 'Ambiguous form button'
      else {
        control.formCase = test.name
        control.skip = undefined
      }
    }
  }
  const statusHash = statuses.length ? digest([statuses.map(normalize), stateNames]) : undefined
  const frame = [normalize(labels.heading), normalize(labels.focus), labels.background, behind, labels.kind]
  const signature = (c: Control, href = c.href) => [c.role, normalize(c.name), c.context, href, c.flags, c.skip, ...c.formCase ? [c.formCase] : []]
  const structureHash = digest([labels.url, ...frame, actions.map(c => signature(c)), omitted])
  const detail = [contentHash, ...(backdrop ? [normalize(backdrop)] : [])]
  const fingerprint = digest([structureHash, ...detail, ...stateNames])
  // A different carousel or footer must not block an unrelated, still unique control.
  const stable = actions.map(c => signature(c, c.href && matchAddress(c.href)))
  const contextHash = digest([matchAddress(labels.url), ...frame, statusHash, backdrop && normalize(backdrop),
    stable.filter((_, i) => actions[i].flags?.includes('=true') || actions[i].flags?.includes('current=page'))])
  const shape = digest([contextHash, stable, omitted, actions.map(c => c.navigation)])
  const key = digest([shape, normalize(discoveryText), images])
  return { observation: { ...labels, fingerprint, structureHash, contextHash, statusHash, contentHash, bodyHash },
    actions, omitted, text, images, shape, key, layout: digest(layout) }
}

export class AmbiguousClick extends Error {
  outcome: ReturnType<typeof ambiguousClick>
  constructor(name: string, step: Step) {
    const outcome = ambiguousClick(name, step)
    super(outcome.reason)
    this.outcome = outcome
  }
}

export function resolveControl(live: Control[], source: Control[], step: Step, exact: boolean) {
  const { index } = step
  const expected = source[index]
  const repeated = source.filter(c => sameControl(c, expected)).length > 1
  const same = (c: Control) => sameControl(c, expected) && (!(repeated || !exact) || c.navigation === expected.navigation)
  const options = live.filter(same)
  if (!options.length) throw new Error('Could not find “' + expected.name + '” in this view.')
  if (options.length !== source.filter(same).length)
    throw new Error('The number of matching “' + expected.name + '” controls changed.')
  if (!exact && options.length > 1) throw new AmbiguousClick(expected.name, step)
  const match = options[source.slice(0, index).filter(same).length]
  if (match.skip) throw new Error(match.skip)
  return live.indexOf(match)
}

export async function click(page: Page, live: Control[], source: Control[], step: Step, exact: boolean,
  plan?: FormPlan, arm?: (test: FormCase) => void) {
  const index = resolveControl(live, source, step, exact)
  const handle = await page.evaluateHandle(inspect, { index, expected: live[index] })
  try {
    const element = handle.asElement()
    if (!element) throw new Error('The control changed before it could be clicked.')
    if (live[index].formCase) {
      const test = plan?.forms.find(f => f.name === live[index].formCase)
      if (!test || !plan) throw new Error('Provide the original form file for this step.')
      await fillForm(element, test, plan.origin)
      if (test.method === 'POST') arm?.(test)
    }
    await element.click({ timeout: 2500 })
  } finally {
    await handle.dispose()
  }
}
