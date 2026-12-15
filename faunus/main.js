import { mountLake } from './lake.js'

const logs = [
  {
    created: '2026-12-14T22:18:33.205Z',
    browser: '160.0.8195.19',
    shots: {
      repo: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:18:35.361Z',
        rect: [76, 84, 47, 32],
        expected: 'https://github.com/react/react',
        actual: 'https://github.com/react/react',
        from: 'https://github.com/facebook/react',
        redirect: 'https://github.com/facebook/react',
        next: { x: 827.140625, y: 261, width: 108.859375, height: 32 },
        nextIssues: { x: 99.421875, y: 128, width: 128.140625, height: 32 },
        src: new URL('./media/firstrepo.jpg', import.meta.url).href,
      },
      https: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:18:36.080Z',
        rect: [552, 386, 332, 32],
        expected: 'https://github.com/react/react.git',
        actual: 'https://github.com/react/react.git',
        next: { x: 638.796875, y: 351.5, width: 73.171875, height: 21 },
        src: new URL('./media/firsthttps.jpg', import.meta.url).href,
      },
      cli: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:18:36.771Z',
        rect: [552, 386, 332, 32],
        expected: 'gh repo clone react/react',
        actual: 'gh repo clone react/react',
        src: new URL('./media/firstcli.jpg', import.meta.url).href,
      },
      open: {
        url: 'https://github.com/react/react/issues',
        at: '2026-12-14T22:18:38.847Z',
        rect: [289, 298, 97, 30],
        expected: 'is:issue state:open',
        actual: 'is:issue state:open',
        next: { x: 481.9375, y: 297.5, width: 123.625, height: 30 },
        src: new URL('./media/firstopen.jpg', import.meta.url).href,
      },
      closed: {
        url: 'https://github.com/react/react/issues?q=is%3Aissue+state%3Aclosed',
        at: '2026-12-14T22:18:41.558Z',
        rect: [481, 298, 126, 30],
        expected: 'is:issue state:closed',
        actual: 'is:issue state:closed',
        next: { x: 321, y: 348, width: 692.359375, height: 42 },
        number: '38741',
        result: {
          label: 'Not planned',
          row: true,
          rect: { x: 281, y: 337, width: 974, height: 89, top: 337, right: 1255, bottom: 426, left: 281 },
        },
        src: new URL('./media/firstclosed.jpg', import.meta.url).href,
      },
      issue: {
        url: 'https://github.com/react/react/issues/38741',
        at: '2026-12-14T22:18:43.893Z',
        rect: [56, 332, 82, 16],
        expected: 'Closed',
        actual: 'Not planned',
        idRect: { x: 24, y: 192, width: 896, height: 120 },
        number: '38741',
        src: new URL('./media/firstissue.jpg', import.meta.url).href,
      },
    },
  },
  {
    created: '2026-12-14T22:19:25.509Z',
    browser: '160.0.8195.19',
    shots: {
      repo: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:19:27.356Z',
        rect: [76, 84, 47, 32],
        expected: 'https://github.com/react/react',
        actual: 'https://github.com/react/react',
        from: 'https://github.com/facebook/react',
        redirect: 'https://github.com/facebook/react',
        next: { x: 827.140625, y: 261, width: 108.859375, height: 32 },
        nextIssues: { x: 99.421875, y: 128, width: 128.140625, height: 32 },
        src: new URL('./media/secondrepo.jpg', import.meta.url).href,
      },
      https: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:19:28.109Z',
        rect: [552, 386, 332, 32],
        expected: 'https://github.com/react/react.git',
        actual: 'https://github.com/react/react.git',
        next: { x: 638.796875, y: 351.5, width: 73.171875, height: 21 },
        src: new URL('./media/secondhttps.jpg', import.meta.url).href,
      },
      cli: {
        url: 'https://github.com/react/react',
        at: '2026-12-14T22:19:28.801Z',
        rect: [552, 386, 332, 32],
        expected: 'gh repo clone react/react',
        actual: 'gh repo clone react/react',
        src: new URL('./media/secondcli.jpg', import.meta.url).href,
      },
      open: {
        url: 'https://github.com/react/react/issues',
        at: '2026-12-14T22:19:30.836Z',
        rect: [289, 298, 97, 30],
        expected: 'is:issue state:open',
        actual: 'is:issue state:open',
        next: { x: 481.9375, y: 297.5, width: 123.625, height: 30 },
        src: new URL('./media/secondopen.jpg', import.meta.url).href,
      },
      closed: {
        url: 'https://github.com/react/react/issues?q=is%3Aissue+state%3Aclosed',
        at: '2026-12-14T22:19:33.582Z',
        rect: [481, 298, 126, 30],
        expected: 'is:issue state:closed',
        actual: 'is:issue state:closed',
        next: { x: 321, y: 348, width: 692.359375, height: 42 },
        number: '38741',
        result: {
          label: 'Not planned',
          row: true,
          rect: { x: 281, y: 337, width: 974, height: 89, top: 337, right: 1255, bottom: 426, left: 281 },
        },
        src: new URL('./media/secondclosed.jpg', import.meta.url).href,
      },
      issue: {
        url: 'https://github.com/react/react/issues/38741',
        at: '2026-12-14T22:19:35.918Z',
        rect: [56, 332, 82, 16],
        expected: 'Closed',
        actual: 'Not planned',
        idRect: { x: 24, y: 192, width: 896, height: 120 },
        number: '38741',
        src: new URL('./media/secondissue.jpg', import.meta.url).href,
      },
    },
  },
]
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s)),
  icons = {
    diagonal: 'M5 15 15 5M5.5 5H15v9.5',
    next: 'M3 10h14m-6-6 6 6-6 6',
    back: 'M17 10H3m6 6-6-6 6-6',
    down: 'M10 3v14m-6-6 6 6 6-6',
    right: 'm8 5 5 5-5 5',
    chevron: 'm5 8 5 5 5-5',
    plus: 'M3 10h14M10 3v14',
    minus: 'M3 10h14',
    close: 'm4 4 12 12M16 4 4 16',
    screen: 'M2 3h16v11H2ZM10 14v3m-4 0h8',
    phone: 'M5.5 2h9v16h-9ZM9 15h2',
    play: 'm6 3 11 7-11 7Z',
    search: 'M14 8.5a5.7 5.7 0 1 1-11.4 0 5.7 5.7 0 1 1 11.4 0ZM13 13l4.3 4.3',
    map: 'M2 8h5V3H2ZM13 17h5v-5h-5ZM7 5.5h8.5V12M4.5 8v6.5H10',
    list: 'M3 4h.2m4 0h10M3 10h.2m4 0h10M3 16h.2m4 0h10',
    diff: 'M5.5 15.5v-9m0 0a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 0 1 0 4.5Zm9 7v-6q0-3-3-3H10m2.4-2.1L10 4.5l2.4 2.2m2.1 11.3a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 1 1 0 4.5ZM3 13l2.5 2.5L8 13',
    coverage: 'M17.5 9a7.5 7.5 0 1 1-6-6.3M10 10V2.5A7.5 7.5 0 0 1 17.5 10Z',
    check: 'm3 10 4 4L17 4',
    share: 'M10 12V2m-4 4 4-4 4 4M4 8H2v9h16V8h-2',
    expand: 'M7 3H3v4m10-4h4v4M3 13v4h4m6 0h4v-4',
    globe: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM2 10h16M10 2c-4 3-4 13 0 16 4-3 4-13 0-16Z',
    pointer: 'm3 2 5 15 2.3-6.5L17 8 3 2Zm8 9 6 6',
    lock: 'M4 9h12v8H4ZM6.5 9V6a3.5 3.5 0 0 1 7 0v3',
    copy: 'M7 7h10v10H7ZM3 13V3h10',
    image: 'M2 3h16v14H2Zm0 11 6-6 7 9m-4-5 3-3 4 4',
    book: 'M10 5Q6 2 2 4v12q4-2 8 1 4-3 8-1V4q-4-2-8 1v12',
    menu: 'M2 6h16M2 14h16',
    return: 'M4 8a7 7 0 1 1 2 7M3.5 3.5V9H9',
    trail:
      'M5 14V8a4 4 0 0 1 4-4h2M5 10h6a4 4 0 0 1 4 4v1M7 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM16 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    panel: 'M2 3h16v14H2ZM8 3v14',
    warning: 'M10 3 2 17h16ZM10 8v4m0 2v.2',
    pause: 'M7 4v12m6-12v12',
    arrowRight: 'M3 10h14m-5.5-5.5L17 10l-5.5 5.5',
    tree: 'M2 3h6v5H2z M12 12h6v5h-6zM5 8v4q0 2.5 2.5 2.5H12',
    layers: 'm10 2 8.5 4.6-8.5 4.7-8.5-4.7ZM2 10.1l8 4.4 8-4.4M2 13.6l8 4.4 8-4.4',
    grid: 'M2.5 2.5h6v6h-6zM11.5 2.5h6v6h-6zM2.5 11.5h6v6h-6zM11.5 11.5h6v6h-6z',
    compass: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM7 13l1.7-4.3L13 7l-1.7 4.3Z',
    folder:
      'M2 6.5V4.4A1.4 1.4 0 0 1 3.4 3H8l2 2.4h6.4A1.6 1.6 0 0 1 18 7v8.2A1.8 1.8 0 0 1 16.2 17H3.8A1.8 1.8 0 0 1 2 15.2ZM2 8h16',
    graph:
      'M7.2 2.5h5.6v4.8H7.2zM2 12.4h5.6v4.8H2zM12.4 12.4H18v4.8h-5.6zM10 7.3V10m-5.2 2.4v-1A1.4 1.4 0 0 1 6.2 10h7.6a1.4 1.4 0 0 1 1.4 1.4v1',
    eye: 'M1.6 10S4 4 10 4s8.4 6 8.4 6-2.4 6-8.4 6-8.4-6-8.4-6ZM12.7 10a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 1 1 5.4 0Z',
    pane: 'M3.8 2.9h12.4a1.6 1.6 0 0 1 1.6 1.6v11a1.6 1.6 0 0 1-1.6 1.6H3.8a1.6 1.6 0 0 1-1.6-1.6v-11a1.6 1.6 0 0 1 1.6-1.6ZM7.5 3v14',
    browser:
      'M4 3h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM2 7.2h16M5 5.15h.1M7.4 5.15h.1',
    dialog:
      'M3.7 3.3h12.6a1.6 1.6 0 0 1 1.6 1.6v10.2a1.6 1.6 0 0 1-1.6 1.6H3.7a1.6 1.6 0 0 1-1.6-1.6V4.9a1.6 1.6 0 0 1 1.6-1.6ZM6.6 7.5h6.8v5H6.6Z',
    tab: 'M2 14.5h16M2 5.5h7v6H2ZM12 5.5h6v6h-6Z',
    left: 'm12 5-5 5 5 5',
    skip: 'm5 5 6 5-6 5zM14 5v10',
    sun: 'M14 10a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM10 1v1.6m9 7.4h-1.6M10 19v-1.6M1 10h1.6M3.65 3.65 4.8 4.8M15.2 15.2l1.15 1.15M3.65 16.35 4.8 15.2M15.2 4.8l1.15-1.15',
    moon: 'M17.9 12.5a8 8 0 0 1-10.4-10 8 8 0 1 0 10.4 10Z',
    drop: 'm6 7 4-4 4 4m-8 6 4 4 4-4',
    target: 'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0ZM10 1v4m9 5h-4m-5 9v-4M1 10h4m5-.1v.2',
    cmd: 'M13 13H7V7h6Zm0 0v2.3A2.7 2.7 0 1 0 15.7 13H13Zm0-6V4.7A2.7 2.7 0 1 1 15.7 7H13ZM7 7V4.7A2.7 2.7 0 1 0 4.3 7H7Zm0 6v2.3A2.7 2.7 0 1 1 4.3 13H7Z',
    clock: 'M17.6 10a7.6 7.6 0 1 1-15.2 0 7.6 7.6 0 1 1 15.2 0ZM10 5.3V10l3.2 2.3',
    fit: 'M7 3H3v4m10-4h4v4M3 13v4h4m6 0h4v-4M7 8h6v4H7Z',
    info: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 9v5m0-8v.15',
    checkcircle: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-11 0 2 2 4-4',
  }
const I = (k) =>
  '<svg class="i ic-' + k + '" viewBox="0 0 20 20" aria-hidden="true"><path d="' + icons[k] + '"/></svg>'
const mark =
    '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" class="leaf"><path d="M3 19V11L10 4H30L23 11H11Z"/><path d="M3 30V22L11 14H22L15 21H11Z"/></svg>',
  word = () => '<button class="logo" data-go="site" aria-label="Faunus home">' + mark + 'Faunus</button>'
const btn = (op, icon, label, style = 'icbtn') =>
    '<button class="' +
    style +
    '" ' +
    op +
    ' title="' +
    label +
    '" aria-label="' +
    label +
    '">' +
    I(icon) +
    '</button>',
  a11 = (x) => 'aria-pressed="' + !!x + '"'

Object.assign(icons, {
  up: 'M10 17V3m-6 6 6-6 6 6',
  print: 'M3 6H1.7v8h3.5M15 14h3.3V6H3m2 0V2h10v4M5 11h10v7H5ZM14 8.5h1.5',
  done: 'M5 10.2l3.4 3.5L15.5 6',
  adjust:
    'M2 5h7m5 0h4M2 15h3m5 0h8M14 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM10 15a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  write: 'm3 13-.8 4.8 4.8-.8L18 6l-4-4L3 13Zm9-9 4 4',
  warn: 'M10 17.8a7.8 7.8 0 1 1 0-15.6 7.8 7.8 0 1 1 0 15.6ZM10 6v4.5m0 3v.1',
  replay: 'M3.3 8.5a7 7 0 1 1 1.4 6.1M2.6 4.4v4.9h4.9',
  sides: 'M2 3h16v14H2ZM10 3v14',
  download: 'M10 2v11m-4-4 4 4 4-4M3 13v4h14v-4',
  text: 'M2 16 7 3l5 13M4.5 11h5M13 10c1.5-3 5-2.7 5 1v5m0-4c-6-1-6 6 0 3',
  watch: 'M3 3h14v14H3ZM7.5 6.5l5.5 3.5-5.5 3.5Z',
  jump: 'M8 3H3v14h14v-5m-6-9h6v6m0-6-8.5 8.5',
  focus: 'M8 3H3v5M12 3h5v5M3 12v5h5m4 0h5v-5M12 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
})
const ids = ['repo', 'https', 'cli', 'open', 'closed', 'issue']
const trace = {
  repo: ['repo'],
  https: ['repo', 'https'],
  cli: ['repo', 'https', 'cli'],
  open: ['repo', 'open'],
  closed: ['repo', 'open', 'closed'],
  issue: ['repo', 'open', 'closed', 'issue'],
}
const label = {
  repo: 'Follow the redirect',
  https: 'Check the HTTPS URL',
  cli: 'Switch to GitHub CLI',
  open: 'Open the issue list',
  closed: 'Filter for closed issues',
  issue: 'Check the exact badge text',
}
const short = {
  repo: 'Repository',
  https: 'Code',
  cli: 'GitHub CLI',
  open: 'Issues',
  closed: 'Closed',
  issue: '#38741',
}
const names = {
  repo: 'Repo redirect',
  https: 'HTTPS URL',
  cli: 'CLI command',
  open: 'Open issues',
  closed: 'Closed filter',
  issue: 'Issue badge',
}
const hint = {
  repo: 'Open github.com/facebook/react and check where the browser lands.',
  https: 'Click Code and read the HTTPS clone URL.',
  cli: 'Click GitHub CLI and read the command in the clone field.',
  open: 'Click Issues and check the selected filter and query.',
  closed: 'Choose Closed and check the query and the result for #38741.',
  issue: 'Open #38741 from the closed list and read its status badge.',
}
const docsURL =
  'https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/closing-an-issue'
const jsafe = (x) =>
  String(x).replace(/[&<>"']/g, (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k])
const num = (n) => String(n).padStart(2, '0')
const shot = (key, run = which) => logs[run].shots[key]
const time = (key, r = which) => shot(key, r).at.slice(11, 19)
const expected = (k) => edits[k] ?? shot(k).expected
const ok = (k, r = which) => expected(k) === shot(k, r).actual
const source = (k) => shot(k).url.replace('https://', '')
const pass = (k) => shot(k).expected === shot(k).actual
const cap = (k, run = which, css = '') =>
  `<img alt="${names[k]} on GitHub, capture ${run + 1}" class="${css}" width="1280" height="800" draggable="false" src="${shot(k, run).src}">`
const status = (value, s = true) =>
  `<span class="status ${value ? 'good' : 'warn'}">${I(value ? 'checkcircle' : 'warn')}${s ? (value ? 'Matched' : 'Needs review') : ''}</span>`
const cssbox = ([x, y, w, h], padX = 6, padY = 5) =>
  `left:${(x - padX) / 12.8}%;top:${(y - padY) / 8}%;width:${(w + 2 * padX) / 12.8}%;height:${(h + 2 * padY) / 8}%`
const corners = () => '<i></i><i></i><i></i><i></i>'
const frame = (k, r = which, recorded = false) => {
  let rect = shot(k, r).rect
  if (k === 'issue') rect = [24, 324, 128, 32]
  if (k === 'repo') rect = [21, 86, 103, 30]
  return `<span aria-hidden="true" class="focusbox at-${k} ${(recorded ? pass(k) : ok(k)) ? '' : 'reviewbox'}" style="${cssbox(rect, 6, 5)}">${corners()}${k === 'issue' ? `<span class="loupe">${cap(k, r)}</span>` : ''}</span>`
}
const link = (url, txt, cls = 'source') =>
  `<a class="${cls}" href="${url}" target="_blank" rel="noopener noreferrer">${txt} ${I('diagonal')}</a>`

let section = 'site',
  night = matchMedia('(prefers-color-scheme: dark)').matches,
  frameOn = true,
  which = 1
try {
  const saved = localStorage.getItem('faunus-theme')
  if (saved) night = saved === 'dark'
} catch {}
const landing = $('#out').innerHTML
const pageTitle = document.title
let previousScroll = 0
let panel = 'checks',
  flow = 'cli',
  index = 2,
  popup = '',
  rail = false,
  edits = {},
  timer = null,
  replayMode = '',
  selectedPhoto = 1,
  zoomed = true
const here = () => trace[flow][index]

function refresh() {
  if (disposeScene) {
    disposeScene()
    disposeScene = null
  }
  const workspace = section === 'work'
  if (workspace && location.hash !== '#sample') {
    previousScroll = window.scrollY
    history.pushState(null, '', '#sample')
  } else if (!workspace && location.hash === '#sample') {
    history.pushState(null, '', location.pathname + location.search)
  }
  document.title = workspace ? 'GitHub sample run — Faunus' : pageTitle

  $('#desk').classList.toggle('night', night)
  if (workspace) $('#out').innerHTML = work()
  else if (!$('.landing')) $('#out').innerHTML = landing
  if (!workspace) {
    showPalette()
    startSite()
  }
}

const gh =
  '<svg class="gh" aria-hidden="true" width="18" height="18" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">\n<path fill-rule="evenodd" clip-rule="evenodd" d="M16 0C7.16 0 0 7.16 0 16C0 23.08 4.58 29.06 10.94 31.18C11.74 31.32 12.04 30.84 12.04 30.42C12.04 30.04 12.02 28.78 12.02 27.44C8 28.18 6.96 26.46 6.64 25.56C6.46 25.1 5.68 23.68 5 23.3C4.44 23 3.64 22.26 4.98 22.24C6.24 22.22 7.14 23.4 7.44 23.88C8.88 26.3 11.18 25.62 12.1 25.2C12.24 24.16 12.66 23.46 13.12 23.06C9.56 22.66 5.84 21.28 5.84 15.16C5.84 13.42 6.46 11.98 7.48 10.86C7.32 10.46 6.76 8.82 7.64 6.62C7.64 6.62 8.98 6.2 12.04 8.26C13.32 7.9 14.68 7.72 16.04 7.72C17.4 7.72 18.76 7.9 20.04 8.26C23.1 6.18 24.44 6.62 24.44 6.62C25.32 8.82 24.76 10.46 24.6 10.86C25.62 11.98 26.24 13.4 26.24 15.16C26.24 21.3 22.5 22.66 18.94 23.06C19.52 23.56 20.02 24.52 20.02 26.02C20.02 28.16 20 29.88 20 30.42C20 30.84 20.3 31.34 21.1 31.18C27.42 29.06 32 23.06 32 16C32 7.16 24.84 0 16 0V0Z" fill="currentColor"/>\n</svg>'

const whyText = (k, isSite = false) => {
  if (k !== 'issue')
    return 'This value differs from your local expectation. Review the screenshot before reporting a bug.'
  if (!isSite && edits[k] !== undefined)
    return ok(k)
      ? 'Your edit matches the recorded badge. The original check still needs review.'
      : 'This issue is closed. GitHub displays the closing reason instead of your expected text.'
  return 'The issue is closed. Our check looked for “Closed” but GitHub shows the reason instead.'
}
const evidenceTitle = (k) => (k === 'issue' && edits[k] === undefined ? 'Issue badge text differs' : label[k])

const contextNote = {
  repo: 'The old facebook/react address redirected to react/react.',
  https: 'Code opened with HTTPS selected. The field contains the repository URL.',
  cli: 'The field changed to a CLI command. No command was executed.',
  open: 'The Open filter was selected. The browser read the query in the search box.',
  closed: 'The Closed filter was selected. Issue #38741 appeared in the results.',
}

function values(k, r = which, recorded = false) {
  const exp = recorded ? shot(k, r).expected : expected(k),
    obs = shot(k, r).actual
  return `<dl class="values"><div><dt>Expected${k === 'issue' ? ' badge' : ''}</dt><dd>${jsafe(exp)}</dd></div><div><dt>Observed${k === 'issue' ? ' badge' : ''}</dt><dd>${k === 'issue' ? '<span class="bracketed ' + (exp === obs ? 'same' : '') + '">' + corners() + jsafe(obs) + '</span>' : jsafe(obs)}</dd></div></dl>`
}

let redrawInk,
  disposeScene,
  animating = true

const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}
function landscape(canvas, depth) {
  const h = Math.round(canvas.clientHeight),
    w = Math.round(canvas.clientWidth),
    mobile = w < 625
  if (!w || !h) return
  const density = Math.min(2.2, Math.max(1.4, devicePixelRatio), 3200 / w)
  canvas.width = Math.floor(w * density)
  canvas.height = Math.floor(h * density)
  const g = canvas.getContext('2d')
  g.scale(density, density)
  let gen = randomStream(209 + depth)
  const blue = night ? '108,157,255' : '16,57,251',
    color = (o) => 'rgba(' + blue + ',' + o + ')'
  const wave = (x, f, amp) =>
    amp *
    (Math.sin(f * x + 81) +
      Math.sin(f * x * 2.17 + 3) * 0.49 +
      Math.sin(f * x * 4.4 + 17) * 0.29 +
      Math.sin(f * x * 9.3 + 7) * 0.15 +
      Math.sin(f * x * 17.1 + 17) * 0.086 +
      Math.sin(f * x * 47) * 0.044)

  const ridge = (x, k) => {
    let a = x / w,
      b = Math.abs(a * 2 - 1),
      y
    if (k === 0) y = 0.52 - 0.24 * b - 0.21 * Math.exp(-((a - 0.88) ** 2) / 0.024) + wave(a, 15, 0.036)
    if (k === 1) y = 0.51 - 0.19 * b + 0.063 * Math.sin(14 * a + 5.8) + wave(a, 19, 0.025)
    if (k === 2) y = 0.64 - 0.2 * b - 0.063 * Math.cos(13 * a - 0.8) + wave(a, 16, 0.023)
    if (k === 3) y = 0.78 - 0.25 * b - 0.04 * Math.sin(15 * a) + wave(a, 22, 0.018)
    if (k === 4) y = 0.97 - 0.36 * b * b + wave(a, 20, 0.016)

    return (y + (mobile ? 0.094 : 0) + 0.21 * Math.max(0, Math.min(1, (a - 0.51) * 6)) * (k === 0 ? 1 : 0.48)) * h
  }
  const dot = (x, y, r) => {
    g.fillRect(x, y, r, r)
  }
  function pine(x, y, height, half) {
    const f = gen() * 0.06 - 0.03
    g.beginPath()
    const top = y - height
    const lean = height * f
    g.moveTo(x + lean, top)
    let n = Math.max(8, Math.ceil(height * 0.57))
    for (let side of [1, -1]) {
      for (let i = 1; i <= n; i++) {
        let t = (side === 1 ? i : n - i) / n
        let spread = half * Math.pow(t, 0.9) * (0.4 + 0.6 * gen())
        let yy = top + t * height
        let xx = x + lean * (1 - t)
        g.lineTo(xx + spread * side, yy + spread * 0.46)
        g.lineTo(xx + spread * side * 0.55, yy + spread * 0.27)
        g.lineTo(xx + spread * side * 0.48, yy + spread * 0.36)
        g.lineTo(xx + spread * side * 0.27, yy)
      }
      if (side === 1) g.lineTo(x, y + height * 0.15)
    }
    g.fill()
  }
  for (let k of [[0, 1], [2, 3], [4]][depth]) {
    const strength = [0.17, 0.29, 0.51, 0.77, 0.99][k] * (night ? 0.84 : 1)
    const step = k === 0 ? 1.85 : 1.62
    if (k < 3) {
      g.fillStyle = color(1)
      for (let x = 0; x < w; x += step) {
        let base = ridge(x, k)
        let limit = ridge(x, k + 1) + h * 0.18
        let slope = (ridge(x + step * 2, k) - base) / (step * 2)
        for (let y = base; y < limit; y += step) {
          let dist = (y - base) / h
          let brightness = 0.58 + 0.33 * Math.sin(x * 0.069 - y * 0.052) + slope * 0.24 + gen() * 0.72
          g.globalAlpha = Math.min(0.95, Math.max(0.025, strength * brightness * (0.9 - 1.85 * dist)))
          dot(x, Math.round(y / step) * step, step * (0.46 + 0.57 * gen()))
        }
      }
    }
    const isNear = k >= 3
    g.globalAlpha = 1
    if (k === 0) continue
    let amp = [0, 0.023, 0.057, 0.129, 0.25][k] * h
    let stride = Math.max(0.86, amp * 0.066)
    let count = k > 2 ? 2 : 1
    for (let r = 0; r < count; r++) {
      let baseShift = r * amp * 0.36
      g.fillStyle = color(strength * (isNear ? 0.58 : 0.39))
      g.beginPath()
      g.moveTo(0, h)
      for (let x = 0; x <= w + 2; x += 2) g.lineTo(x, ridge(x, k) + baseShift + gen() * 2)
      g.lineTo(w, h)
      g.fill()
      g.fillStyle = color(strength * (isNear ? 0.96 : 0.74))
      for (let x = 0; x < w; x += stride * (0.39 + gen())) {
        let y = ridge(x, k) + baseShift
        let height = amp * (0.2 + gen() ** 2 * 0.84) * (0.92 + 0.3 * Math.sin(x * 0.057 + k))
        if (k === 4 && gen() < 0.08) height *= 1.47
        pine(x, y + height * 0.07, height, height * (0.088 + 0.144 * gen()))
      }
    }
  }

  const step = Math.max(1.6, Math.min(3.3, w / 410))
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = '#000'
  for (let x = 0; x < w + step; x += step) {
    let f = 0.74 - 0.039 * Math.sin((x / w) * 10 + depth) + 0.045 * (depth - 1)
    for (let y = Math.floor((h * 0.6) / step) * step; y < h + step; y += step) {
      let power = (y / h - f) / (0.985 - f)
      if (power <= 0) continue
      let v = Math.min(1.1, power * 0.74 + gen() * 0.63 * power ** 0.68)
      if (v > 0.9 || gen() < power ** 1.6) g.fillRect(x - 0.1, y - 0.1, step + 0.3, step + 0.3)
      else g.fillRect(x, y, step * v, step * v)
    }
  }
}

function mountView() {
  const page = $('.landing'),
    sky = $('.air'),
    field = $('.field'),
    ridges = $$('.terrain canvas'),
    q = matchMedia('(prefers-reduced-motion: reduce)')
  const g = sky.getContext('2d'),
    gen = randomStream(1931)
  const birds = Array.from({ length: 7 }, () => ({
    x: gen() * 0.289,
    y: gen() * 0.12,
    depth: gen(),
    phase: gen() * 6.3,
  }))
  let w = 0,
    h = 0,
    live = false,
    t = 0,
    drawAt = 0,
    handle,
    landWidth = 0,
    resizeID
  function size() {
    let nw = field.clientWidth
    if (nw === landWidth || !nw) return
    landWidth = nw
    if (nw > 705 && page.querySelector('.menu-open')) hideMenu(false)
    w = sky.clientWidth
    h = sky.clientHeight
    let scale = Math.min(devicePixelRatio * 1.25, 2.3)
    sky.width = w * scale
    sky.height = h * scale
    g.setTransform(scale, 0, 0, scale, 0, 0)
    ridges.forEach(landscape)

    etch($('.contours'))
    paint(t)
  }
  function paint(s) {
    if (!w) return
    g.clearRect(0, 0, w, h)
    g.fillStyle = g.strokeStyle = night ? '#70a3ff' : '#123dff'
    const bScale = Math.min(w * 0.0017, 1.16)
    for (const a of birds) {
      const v = (a.x + 0.28 + s * 0.054) % 1
      const x = (0.965 - v * 0.334) * w,
        y = (0.253 - a.y + 0.051 * Math.cos(5 * v + 1.5 * a.depth)) * h
      const flap = Math.cos(s * 4.05 + a.phase) * 0.73 + 0.38,
        b = (2.8 + a.depth * 5.6) * bScale
      g.globalAlpha = 0.8 * Math.min(1, Math.min(1 - v, v) * 7.5)
      g.lineWidth = Math.max(0.6, b * 0.166)
      g.beginPath()
      g.moveTo(x - b, y - b * flap * 0.6)
      g.quadraticCurveTo(x - b * 0.42, y - b * 0.51 * flap, x, y)
      g.quadraticCurveTo(x + b * 0.34, y - b * 0.89 * flap, x + b, y - b * 0.84 * flap)
      g.stroke()
    }
    g.globalAlpha = 1
  }
  function frameAt(now) {
    if (!live || !animating || document.hidden || t >= 4.6) return
    if (!drawAt || now - drawAt >= 15) {
      const delta = drawAt ? Math.min(62, now - drawAt) : 0

      t = Math.min(t + delta * 0.001, 4.6)
      drawAt = now
      paint(t)
    }
    handle = requestAnimationFrame(frameAt)
  }
  function sync() {
    animating = !q.matches
    page.classList.toggle('paused', !animating)
    drawAt = 0
    cancelAnimationFrame(handle)
    if (live && animating && !document.hidden) handle = requestAnimationFrame(frameAt)
    page.dispatchEvent(new Event('motionchange'))
  }
  const watch = new IntersectionObserver(
    (entries) => {
      for (let entry of entries) {
        if (entry.target === field) {
          if (!live && entry.isIntersecting) t = 0
          live = entry.isIntersecting
          sync()
        } else if (entry.isIntersecting && entry.intersectionRatio >= 0.3) {
          entry.target.classList.add('seen')
          watch.unobserve(entry.target)
        }
      }
    },
    { threshold: [0.01, 0.3] },
  )
  watch.observe(field)
  $$('[data-reveal]').forEach((x) => watch.observe(x))
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(resizeID)
    resizeID = requestAnimationFrame(size)
  })
  ro.observe(field)
  redrawInk = () => {
    landWidth = 0
    size()
  }
  size()
  sync()
  document.addEventListener('visibilitychange', sync)
  q.addEventListener('change', sync)

  disposeScene = () => {
    ro.disconnect()
    watch.disconnect()
    cancelAnimationFrame(handle)
    cancelAnimationFrame(resizeID)
    document.removeEventListener('visibilitychange', sync)
    q.removeEventListener('change', sync)
    disposeScene = null
  }
}
function etch(canvas) {
  let w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  let d = Math.min(2, devicePixelRatio * 1.5, 3400 / w)
  canvas.width = w * d
  canvas.height = h * d
  let g = canvas.getContext('2d')
  g.scale(d, d)
  for (let j = 0; j < 114; j++) {
    let progress = j / 114
    g.strokeStyle = 'rgba(60,102,255,' + (0.08 + 0.49 * progress * progress) + ')'
    g.lineWidth = j % 8 === 1 ? 1.24 : 0.66
    g.beginPath()
    for (let x = -1; x <= w + 6; x += 5) {
      let a = x / w
      let mid = w < 680 ? 0.61 : 0.5
      let high =
        0.86 -
        0.09 * progress +
        0.19 * Math.sin(5.6 * a + 0.6 + progress * 0.76) +
        0.067 * Math.sin(14 * a - 1.6 - progress * 1.7) +
        0.045 * Math.cos(9 * a + 2.5)
      let r = (high - 0.74 * a * a + 0.1) * 0.69 + mid - 0.12
      let y = h * (r + Math.pow(1 - progress, 1.65) * 0.69 + 0.075 * Math.sin(a * 12 + progress * 2))
      if (x < 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.stroke()
  }
}

const views = [
  ['map', 'flow map', 'Explore map', 'Six GitHub screens connected by the actions that led to them'],
  ['checks', 'check', 'Inspect check', 'GitHub CLI shows the expected clone command'],
  ['compare', 'comparison', 'Compare runs', 'The issue badge reads Not planned in both runs'],
]

function hideMenu(focus = true) {
  const control = $('[data-menu]')
  if (!control) return
  control.setAttribute('aria-expanded', 'false')
  $('#pnav').hidden = true
  $('.mast').classList.remove('menu-open')
  if (focus) control.focus({ preventScroll: true })
}
let resetCopy
async function shareSample(b) {
  const note = [
    'Faunus / react/react / Issue #38741',
    'Needs review · Run 02 · Chromium · Signed out',
    shot('issue', 1).url,
    '',
    ...trace.issue.map((k, i) => i + 1 + '. ' + hint[k]),
    '',
    'Expected badge — ' + shot('issue', 1).expected,
    'Observed badge — ' + shot('issue', 1).actual,
    'Both recordings showed the closing reason. Review the exact-text expectation.',
    'Source — Saved GitHub browser recording, ' + shot('issue', 1).at,
  ].join('\n')
  let done = false
  const wrap = b.parentElement
  let backup = wrap.querySelector('.backup')
  try {
    await navigator.clipboard.writeText(note)
    done = true
  } catch {}
  if (!done) {
    if (!backup) {
      backup = document.createElement('textarea')
      backup.className = 'backup'
      backup.rows = 6
      backup.readOnly = true
      backup.setAttribute('aria-label', 'Report text')
      wrap.append(backup)
    }
    backup.value = note
    backup.select()
    try {
      done = document.execCommand('copy')
    } catch {}
    if (done) {
      backup.remove()
      b.focus({ preventScroll: true })
    }
  }
  b.querySelector('span').textContent = done ? 'Report copied' : 'Report selected · Copy manually'
  b.classList.toggle('copied', done)
  if (done) b.querySelector('svg').outerHTML = I('done')
  clearTimeout(resetCopy)
  resetCopy = setTimeout(() => {
    b.querySelector('span').textContent = 'Copy the report'
    b.classList.remove('copied')
    b.querySelector('svg').outerHTML = I('copy')
  }, 3000)
}
function landingClick(b, d) {
  if ('menu' in d) {
    const panel = $('#pnav'),
      open = panel.hidden
    panel.hidden = !open
    b.setAttribute('aria-expanded', String(open))
    $('.mast').classList.toggle('menu-open', open)
    return true
  }
  if ($('.menu-open')) hideMenu(false)
  if (b.classList.contains('lake')) return true
  if ('night' in d) {
    switchTheme(b)
    return true
  }
  if ('chapter' in d) {
    toChapter(+d.chapter)
    return true
  }
  if (d.go === 'site') {
    goSection('desk')
    return true
  }
  if ('copyRun' in d) {
    shareSample(b)
    return true
  }
  if ('enter' in d) {
    requestAnimationFrame(bringInWorkspace)
    return false
  }
  if ('journey' in d) {
    section = 'work'
    setflow(d.journey)
    panel = d.view
    popup = ''
    rail = false
    which = 1
    frameOn = true
    zoomed = true
    compareKind =
      b.closest('.pin,.landingfoot') && panel === 'compare' && matchMedia('(max-width:600px)').matches ? 1 : 0
    scope = 'all'
    slider = 50
    draw(true)
    bringInWorkspace()
    const title = $('.work h1')
    if (title) {
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    }
    return true
  }
  if ('jump' in d) {
    goSection(d.jump)
    return true
  }
  return false
}
function outsideMenu(e) {
  if (section === 'site' && $('.menu-open') && e.target instanceof Element && !e.target.closest('.mast'))
    hideMenu(false)
}
document.addEventListener('pointerdown', outsideMenu)
document.addEventListener('focusin', outsideMenu)
function startSite() {
  mountView()
  const unmount = disposeScene,
    unwire = wireScroll(),
    unclick = wireTouch(),
    unlake = mountLake($('.lake'), () => night)
  disposeScene = () => {
    unwire()
    unclick()
    unlake()
    unmount()
  }
}
let goSection, toChapter
function wireScroll() {
  const page = $('.landing'),
    target = document,
    host = document.scrollingElement
  const walk = $('.walk'),
    pin = $('.pin'),
    display = $('.display'),
    hero = $('.field'),
    menu = $('.mast>nav:not(#pnav)'),
    bar = $('.toplock'),
    progress = $('.reading'),
    deck = $('.chapters')
  const shots = $$('.promo picture'),
    choices = $$('.chapter'),
    areas = [$('#example'), $('#how'), $('#qa')],
    links = $$('.mast nav [data-jump]')
  const layers = $$('.storycopy,.plate,.paper,.lastcall,.faqrow'),
    contours = $('.handoff'),
    tail = $('.outro')
  const limit = (n) => Math.max(0, Math.min(1, n))
  const css = (el, k, v) => {
    if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v)
  }
  const top = (el) => el.getBoundingClientRect().top

  const now = () => host.scrollTop
  const jumpTo = (y) => host.scrollTo({ top: Math.max(0, y), behavior: animating ? 'smooth' : 'instant' })
  let selected = -1,
    at = 0,
    height = 0,
    travel = 0,
    pinTop = 0,
    raf = 0,
    lastMotion = null,
    currentArea = -2,
    clearBeam,
    hovered = false
  function select(i, animate) {
    if (i === selected) return
    const [key, title, action, desc] = views[i]
    const prev = selected
    $('.promo').classList.remove('tracking')
    selected = i
    shots.forEach((p, k) => {
      p.classList.remove('pass')
      p.classList.toggle('before', k === prev)
      p.classList.toggle('current', i === k)
      choices[k].setAttribute('aria-pressed', String(i === k))
    })
    css(deck, '--chapter', String(i))
    display.classList.toggle('backward', i < prev)
    display.classList.remove('scanning')
    clearTimeout(clearBeam)
    if (animate && animating && prev !== -1) {
      void display.offsetWidth
      display.classList.add('scanning')
      shots[i].classList.add('pass')
      clearBeam = setTimeout(() => {
        shots[i].classList.remove('pass')
        display.classList.remove('scanning')
      }, 660)
    }
    for (const btn of $$('.promo,.viewopen')) {
      btn.dataset.journey = i === 2 ? 'issue' : 'cli'
      btn.dataset.view = key
    }
    $('.promo').setAttribute('aria-label', 'Open ' + title + ' in the workspace. ' + desc + '.')
    $('.peek span').textContent = title
    $('.viewopen span').textContent = action
  }
  function track(btn) {
    if (!btn) {
      menu.classList.remove('moving')
      return
    }
    css(menu, '--x', btn.offsetLeft + 'px')
    css(menu, '--button', btn.offsetWidth + 'px')
    menu.classList.add('moving')
  }
  const follow = () => track(hovered || menu.querySelector('[aria-current]'))
  menu.onpointerover = (e) => {
    if (e.pointerType === 'touch') return
    let b = e.target.closest('button')
    if (b) {
      hovered = b
      follow()
    }
  }
  menu.onpointerleave = () => {
    hovered = false
    follow()
  }
  menu.onfocusin = (e) => {
    if (e.target.matches(':focus-visible')) track(e.target)
  }
  menu.onfocusout = () => {
    hovered = false
    follow()
  }
  function paint() {
    raf = 0
    const y = now(),
      rect = top
    const dist = rect(walk),
      start = dist + y - pinTop,
      ratio = limit(y / Math.max(1, start)),
      portion = limit((pinTop - dist) / Math.max(1, travel))
    at = start
    const entered = animating ? ratio : 1
    css(display, '--lean', String(+(1 - entered).toFixed(4)))
    const dy = animating ? Math.min(y, hero.offsetHeight) : 0
    css(hero, '--open-brackets', Math.min(1, dy / 190).toFixed(3))
    css(hero, '--drop', (dy * 0.185).toFixed(1) + 'px')
    css(hero, '--animal-a', String(animating ? +limit((1.04 - ratio) / 0.38).toFixed(3) : 1))
    css(hero, '--ledge-y', (dy * 0.054).toFixed(1) + 'px')
    css(hero, '--air-y', (dy * 0.14).toFixed(1) + 'px')
    css(hero, '--text-y', (-dy * 0.116).toFixed(1) + 'px')
    css(hero, '--ink-a', String(+(1 - 0.64 * limit((dy - 82) / 320)).toFixed(3)))
    if (travel > 0)
      select(portion < 0.28 ? 0 : portion < 0.69 ? 1 : 2, dist < height && dist + walk.offsetHeight > 0)
    bar.classList.toggle('fixed', y > 32)
    css(progress, '--pct', String(+limit(y / Math.max(1, host.scrollHeight - height)).toFixed(5)))
    const index =
      rect(tail) < height * 0.4 || host.scrollHeight - height - y < 1
        ? -1
        : areas.reduce((last, area, n) => (rect(area) < Math.max(pinTop + 10, height * 0.31) ? n : last), -1)
    if (index !== currentArea) {
      currentArea = index
      for (let b of links) {
        if (b.dataset.jump === areas[index]?.id) b.setAttribute('aria-current', 'location')
        else b.removeAttribute('aria-current')
      }
      follow()
    }
    const after = rect(contours)
    css(
      contours,
      '--tilt',
      (!animating ? 0 : (limit((height - after) / (height + contours.offsetHeight)) - 0.5) * 72).toFixed(1) + 'px',
    )

    for (const e of layers) {
      const prior = parseFloat(e.style.getPropertyValue('--lift')) || 0
      const extra = e.matches('.plate,.paper') ? 89 : e.matches('.faqrow') ? 26 : 58
      const pos = rect(e) - extra * prior
      let f = animating ? limit((pos - height * 0.57) / (height * 0.39)) : 0
      css(e, '--lift', String(+(f * f).toFixed(4)))
    }
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(paint)
  }
  function measure() {
    if (!page.isConnected) return
    const y = now(),
      ph = pin.offsetHeight,
      prevEnd = at + travel + ph
    const w = page.clientWidth,
      vh = innerHeight,
      narrow = w <= 600
    if (!vh || !w) return
    const wasMoving = lastMotion !== null && lastMotion !== animating
    const oldTravel = travel
    height = vh
    lastMotion = animating
    const low = narrow && vh < 647
    walk.classList.toggle('short', low)
    css(
      page,
      '--maxshot',
      Math.floor(
        Math.max(
          narrow ? 248 : Math.min(648, w * 0.82),
          (vh - (low ? 145 : narrow ? 211 : 176)) * (narrow ? 0.625 : 1.6917),
        ),
      ) + 'px',
    )
    const h = pin.offsetHeight
    pinTop = Math.round(Math.min(152, Math.max(75, (vh - h + 58) * 0.5)))
    travel = animating && h + pinTop <= vh + 7 ? Math.round(Math.max(680, 1.23 * vh)) : 0
    css(walk, '--pin', pinTop + 'px')
    css(walk, '--track', travel + 'px')
    const anchor = y + top(walk) - pinTop
    if (wasMoving || (oldTravel !== travel && ph > 0 && at > 0)) {
      if (y > prevEnd - ph + 4) host.scrollTop = y + travel - oldTravel
      else if (y >= at - 3) host.scrollTop = anchor + travel * Math.max(0, selected) * 0.5
    }
    paint()
    follow()
  }
  goSection = (id) => {
    const anchor = document.getElementById(id)
    if (!anchor) return
    anchor.tabIndex = -1
    anchor.focus({ preventScroll: true })
    if (id === 'desk') {
      jumpTo(0)
      return
    }
    jumpTo(now() + top(anchor) - (id === 'example' ? pinTop : 85))
  }
  toChapter = (i) => {
    if (travel) jumpTo(at + travel * [0.015, 0.475, 0.965][i])
    else select(i, true)
  }
  select(0, false)
  measure()
  let resizeFrame
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(measure)
  })
  ro.observe(pin)
  ro.observe(hero)
  ro.observe($('.questions'))
  ro.observe(page)
  target.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', measure, { passive: true })
  page.addEventListener('motionchange', motion)
  function motion() {
    if (lastMotion !== animating) measure()
  }
  document.fonts.ready.then(() => {
    if (page.isConnected) measure()
  })
  return () => {
    cancelAnimationFrame(raf)
    cancelAnimationFrame(resizeFrame)
    clearTimeout(clearBeam)
    ro.disconnect()
    target.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', measure)
    page.removeEventListener('motionchange', motion)
  }
}

function showPalette() {
  const btn = $('[data-night]')
  btn.dataset.night = String(+!night)
  btn.setAttribute('aria-label', 'Switch to ' + (night ? 'light' : 'dark') + ' mode')
  btn.innerHTML = I(night ? 'sun' : 'moon')
  for (const p of $$('.promo picture')) {
    const [mobile, desktop] = p.querySelectorAll('source')
    mobile.media = night ? '(max-width:600px)' : 'not all'
    desktop.media = night ? 'all' : 'not all'
  }
  for (const tag of $$('meta[name="theme-color"]')) tag.content = night ? '#000000' : '#ffffff'
}
function switchTheme(btn) {
  const bounds = btn.getBoundingClientRect(),
    x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2
  function apply() {
    if (!btn.isConnected) return
    night = !night
    $('#desk').classList.toggle('night', night)
    try {
      localStorage.setItem('faunus-theme', night ? 'dark' : 'light')
    } catch {}
    showPalette()
    btn.classList.add('turned')
    $('.lake').dispatchEvent(new Event('palette'))

    redrawInk()
  }
  if (!animating || !document.startViewTransition) {
    apply()
    return
  }
  const transition = document.startViewTransition(apply)
  transition.ready
    .then(() => {
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      document.documentElement.animate(
        { clipPath: ['circle(16px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 515, easing: 'cubic-bezier(.26,.68,.24,1)', pseudoElement: '::view-transition-new(root)' },
      )
    })
    .catch(() => {})
}
function wireTouch() {
  const page = $('.landing'),
    product = $('.promo'),
    events = new AbortController(),
    opt = { signal: events.signal }
  for (let b of $$('.go,.blackgo')) {
    const label = b.firstChild.textContent.trim(),
      wrap = document.createElement('span')
    wrap.className = 'roll'
    wrap.innerHTML = `<span>${label}</span><span aria-hidden="true">${label}</span>`
    b.firstChild.replaceWith(wrap)
  }
  page.addEventListener(
    'pointerover',
    (ev) => {
      if (!animating) return
      const btn = ev.target.closest('.go,.blackgo,.copyline')
      if (btn && !btn.contains(ev.relatedTarget)) {
        const r = btn.getBoundingClientRect()
        btn.style.setProperty('--u', ev.clientX - r.left + 'px')
        btn.style.setProperty('--v', ev.clientY - r.top + 'px')
      }
    },
    opt,
  )
  page.addEventListener(
    'pointerdown',
    (ev) => {
      if (!animating || ev.button !== 0) return
      const btn = ev.target.closest('.go,.blackgo,.copyline,.round,.chapter')
      if (!btn) return
      const r = btn.getBoundingClientRect(),
        s = r.width * 2.12,
        ring = document.createElement('i')
      ring.className = 'inkdrop'
      ring.setAttribute('aria-hidden', 'true')
      Object.assign(ring.style, {
        width: s + 'px',
        height: s + 'px',
        left: ev.clientX - r.left + 'px',
        top: ev.clientY - r.top + 'px',
      })
      btn.append(ring)
      setTimeout(() => ring.remove(), 550)
    },
    opt,
  )
  const glass = $('.scopeglass'),
    lens = glass.querySelector('canvas'),
    pen = lens.getContext('2d')
  let lastX = 0,
    lastY = 0,
    waitLens,
    readLens,
    restLens
  function closeLens() {
    clearTimeout(waitLens)
    cancelAnimationFrame(readLens)
    clearTimeout(restLens)
    product.classList.remove('tracking')
  }
  function focusLens() {
    const pic = product.querySelector('picture.current img')
    if (
      !pic?.naturalWidth ||
      !glass.offsetWidth ||
      !animating ||
      product.closest('.scanning') ||
      !product.matches(':hover')
    )
      return
    const area = product.getBoundingClientRect(),
      gx = glass.offsetWidth,
      gy = glass.offsetHeight
    const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
    const px = ((lastX - area.left) * product.clientWidth) / area.width,
      py = ((lastY - area.top) * product.clientHeight) / area.height
    const left = clamp(px - gx * 0.5, 10, product.clientWidth - gx - 10),
      top = clamp(py - gy * 0.5, 10, product.clientHeight - gy - 10)
    const density = Math.min(3, devicePixelRatio),
      ratio = pic.naturalWidth / product.clientWidth
    const zoom = clamp(gx / (product.clientWidth * 0.168), 1.45, 2.18)
    if (lens.width !== Math.round(gx * density) || lens.height !== Math.round(gy * density)) {
      lens.width = Math.round(gx * density)
      lens.height = Math.round(gy * density)
      pen.imageSmoothingQuality = 'high'
    }
    const cropW = (gx * ratio) / zoom,
      cropH = (gy * ratio) / zoom
    pen.drawImage(
      pic,
      clamp(px * ratio - ((px - left) * ratio) / zoom, 0, pic.naturalWidth - cropW),
      clamp(py * ratio - ((py - top) * ratio) / zoom, 0, pic.naturalHeight - cropH),
      cropW,
      cropH,
      0,
      0,
      lens.width,
      lens.height,
    )
    glass.style.translate = Math.round(left) + 'px ' + Math.round(top) + 'px'
    product.style.setProperty('--label-x', left + gx / 2 + 'px')
    product.style.setProperty('--label-y', (top + gy + 54 > product.clientHeight ? top - 28 : top + gy + 28) + 'px')
    product.classList.add('tracking')
    clearTimeout(restLens)
    restLens = setTimeout(closeLens, 3800)
  }
  product.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || !animating || (!event.movementX && !event.movementY)) return
      lastX = event.clientX
      lastY = event.clientY
      cancelAnimationFrame(readLens)
      if (product.classList.contains('tracking')) readLens = requestAnimationFrame(focusLens)
      else {
        clearTimeout(waitLens)
        waitLens = setTimeout(focusLens, 106)
      }
    },
    opt,
  )
  for (let reason of ['pointerleave', 'pointercancel', 'blur']) product.addEventListener(reason, closeLens, opt)
  for (let reason of ['scroll', 'motionchange', 'pointerdown'])
    (reason === 'scroll' ? document : page).addEventListener(reason, closeLens, { ...opt, passive: true })
  const accordion = new Map()
  for (const sum of $$('.faqrow summary')) {
    sum.addEventListener(
      'click',
      (ev) => {
        if (!animating) return
        ev.preventDefault()
        const el = sum.parentElement,
          active = accordion.get(el),
          opening = active ? !active.opening : !el.open
        const from = el.offsetHeight
        if (active) active.animation.cancel()
        el.style.overflow = 'clip'
        el.open = true
        el.classList.toggle('closing', !opening)
        el.classList.toggle('opening', opening)
        const to = opening ? el.offsetHeight : sum.offsetHeight + 1
        const animation = el.animate(
          { height: [from + 'px', to + 'px'] },
          { duration: opening ? 360 : 270, easing: 'cubic-bezier(.22,.68,.25,1)' },
        )
        accordion.set(el, { animation, opening })
        animation.onfinish = () => {
          if (accordion.get(el)?.animation !== animation) return
          el.open = opening
          el.style.removeProperty('overflow')
          el.classList.remove('closing', 'opening')
          accordion.delete(el)
        }
      },
      opt,
    )
  }
  page.addEventListener(
    'motionchange',
    () => {
      if (!animating) for (let { animation } of accordion.values()) animation.finish()
    },
    opt,
  )
  return () => {
    closeLens()
    events.abort()
    for (let { animation } of accordion.values()) animation.cancel()
  }
}
function bringInWorkspace() {
  if (!animating || quiet()) return
  $('.work')?.animate(
    [
      { opacity: 0.54, transform: 'translateY(10px) scale(.988)', transformOrigin: 'center top' },
      { opacity: 1, transform: 'none', transformOrigin: 'center top' },
    ],
    { duration: 365, easing: 'cubic-bezier(.17,.7,.22,1)' },
  )
}

let query = '',
  scope = 'all',
  compareKind = 0,
  slider = 50
const currentRun = () => `Run ${num(which + 1)}`
const panelList = [
  ['checks', 'checkcircle', 'Checks'],
  ['map', 'graph', 'Flow map'],
  ['compare', 'diff', 'Compare runs'],
  ['scope', 'coverage', 'Coverage'],
]
const navlist = () =>
  panelList
    .map(
      ([v, ic, t]) =>
        `<button class="alink" data-panel="${v}" ${a11(panel === v)}>${I(ic)}<span>${t}</span>${v === 'checks' && ids.some((x) => !ok(x)) ? `<small>${ids.filter((x) => !ok(x)).length}</small>` : ''}</button>`,
    )
    .join('')
/** @type {[string, string[]][]} */
const groups = [
  ['Start', ['repo']],
  ['Clone options', ['https', 'cli']],
  ['Issue search', ['open', 'closed', 'issue']],
]
const checkList = () =>
  groups
    .map(
      ([n, items]) =>
        `<section class="gcheck"><div>${n}</div>${items.map((k) => `<button data-check="${k}" ${a11(here() === k)} title="${label[k]}">${status(ok(k), false)}<span>${names[k]}</span>${edits[k] !== undefined ? I('write') : ''}</button>`).join('')}</section>`,
    )
    .join('')
function toolbar() {
  return `<header class="wbar flex">${btn('data-toggle-rail', 'menu', 'Browse checks', 'icbtn raisemenu')}${word()}<span class="sep">/</span><button class="repohead flex" data-popup="runs">${gh}<span>react/react</span>${I('chevron')}</button><span class="runref">${currentRun()}</span>
 <div class="right actions flex"><button data-popup="share" class="tool" aria-label="Share evidence">${I('share')}<span>Share</span></button>
 <button class="primary" data-play="work" aria-label="${replayMode === 'work' ? 'Pause' : 'Replay path'}"><i class="key" aria-hidden="true">${I(replayMode === 'work' ? 'pause' : 'play')}</i> <span>${replayMode === 'work' ? 'Pause' : 'Replay'}</span></button></div></header>`
}
function sidebar() {
  return `<aside class="rail" aria-label="Browse verification results"><nav>${navlist()}</nav><div class="railbar"><span>By journey</span><span class="meta"></span>${btn('data-popup="search"', 'search', 'Find a check /')}</div><div class="checktree">${checkList()}</div><footer><button class="alink" data-popup="runs">${I('clock')}Run history</button><button class="alink" data-popup="new">${I('adjust')}Try an expectation</button></footer></aside>`
}
function checkWrap(k) {
  return `<div class="wtitle flex"><div class="grow"><div class="checkmeta flex" aria-live="polite">${status(ok(k))}<span>·</span><span>${edits[k] !== undefined ? 'Local preview · both runs' : currentRun() + ' · Recorded'}</span></div><h1>${evidenceTitle(k)}</h1></div>
 <div class="editbar flex">${edits[k] !== undefined ? btn('data-reset="' + k + '"', 'replay', 'Reset expectation') : ''}<button class="tool" data-popup="expect" aria-label="Edit expectation">${I('write')}<span>Edit expectation</span></button></div></div>
 <div class="conditions"><div class="conditionintro"><h2>What was checked</h2><p>${hint[k]}</p></div>${values(k)}${edits[k] !== undefined ? `<p class="original">Original · ${pass(k) ? 'Matched' : 'Needs review'}<br><span>Expected ${jsafe(shot(k).expected)}</span></p>` : ''}${!ok(k) || k === 'issue' ? `<div class="why ${ok(k) ? '' : 'notice'}">${I('info')}<p>${whyText(k)} ${k === 'issue' ? link(docsURL, 'GitHub Docs') : ''}</p></div>` : `<div class="why quietnote">${I('info')}<p>${contextNote[k]}</p></div>`}<dl class="underdata"><div><dt>Source</dt><dd>GitHub · Signed out</dd></div><div><dt>Browser</dt><dd>Chromium</dd></div><div><dt>Capture</dt><dd>${time(k)} UTC</dd></div></dl></div>`
}
function drawerControl() {
  return `<div class="mininav flex"><button data-toggle-rail>${I('list')}${panelList.find((x) => x[0] === panel)[2]} ${I('chevron')}</button><button data-popup="runs">${currentRun()} ${I('chevron')}</button>${btn('data-popup="search"', 'search', 'Search checks')}</div>`
}
function stepbar() {
  const seq = trace[flow]
  return `<div class="steprow flex"><div class="steptracker flex">${seq.map((k, i) => (i ? '<span class="stepjoin"></span>' : '') + `<button class="step" data-step="${i}" ${a11(index === i)}><span>${i + 1}</span>${short[k]}</button>`).join('')}</div>
 <div class="stepctrl right flex">${btn('data-back ' + (index === 0 ? 'disabled' : ''), 'left', 'Previous step', 'tool')}${btn('data-next ' + (index === seq.length - 1 ? 'disabled' : ''), 'right', 'Next step', 'tool')}</div></div>`
}
function focusCapture(k, r = which) {
  let [x, y, w, h] = shot(k, r).rect
  if (k === 'issue') y = 238
  if (k === 'open' || k === 'closed') y = 280
  if (k === 'open') x = 430
  let size = k === 'issue' ? 1.355 : k === 'repo' ? 1.4 : k === 'cli' || k === 'https' ? 2.0 : 1.49
  const midx = Math.min(100 - 50 / size, Math.max(50 / size, (x + w / 2) / 12.8)),
    midy = Math.min(100 - 50 / size, Math.max(50 / size, (y + h / 2) / 8))
  return `<div class="imagewrap" style="--preview-width:${size * 100}%;--preview-left:${50 - midx * size}%;--preview-top:${50 - midy * size}%">${cap(k, r)}${frameOn ? frame(k, r) : ''}</div>`
}
function evidence(k) {
  return `<section class="capture"><div class="captools flex"><div class="capdetail flex"><button class="minirow" data-popup="context" aria-label="Check details">${I('info')}<span>Details</span></button><span class="piped"></span><span class="muted cut">${jsafe(source(k))}</span></div><div class="captoggles flex"><button data-lens ${a11(zoomed)} title="${zoomed ? 'Show entire capture' : 'Focus on the checked field'}">${I(zoomed ? 'fit' : 'search')}<span>${zoomed ? 'Full page' : 'Focus'}</span></button><button data-frame ${a11(frameOn)} aria-label="Highlight observation" title="Highlight observation">${I('focus')}</button>${btn('data-zoom', 'expand', 'Open full capture')}</div></div><button class="mainwindow ${zoomed ? 'focused' : ''}" data-zoom aria-label="Enlarge ${names[k]} screenshot">${focusCapture(k)}</button></section>`
}
function checkview() {
  const k = here()
  return `<div class="reviewcol"><div class="reviewinner">${checkWrap(k)}${evidence(k)}</div>${stepbar()}</div>`
}
function work() {
  const screens = {
    checks: checkview,
    map: () => mapview(),
    compare: () => compareview(),
    scope: () => scopeview(),
  }
  return `<div class="mock work ${rail ? 'opened' : ''}">${toolbar()}${drawerControl()}<div class="playarea">${rail ? '<button class="shade" data-toggle-rail aria-label="Close menu"></button>' : ''}${sidebar()}<main class="rightside">${screens[panel]()}</main></div>${typeof modal === 'function' ? modal() : ''}</div>`
}

function innerHead(title, desc) {
  return `<header class="sectionTitle"><h1>${title}</h1><p>${desc}</p></header>`
}
const layoutxy = {
  repo: [17, 50],
  https: [50, 18],
  cli: [83, 18],
  open: [50, 50],
  closed: [50, 82],
  issue: [83, 82],
}
function mapview() {
  let seq = trace[here()]
  return `<section class="subview mapview">${innerHead('Flow map', Object.keys(edits).length ? 'Check markers include your local edits. Choose a screen to inspect the original result.' : 'Choose a screen to inspect the check behind it. Lines show the paths recorded in this run.')}
 <div class="mapstage"><div class="maparea">
 <svg viewBox="0 0 1000 760" preserveAspectRatio="none" class="paths" aria-hidden="true">${Object.entries({
   https: 'M170 380V202Q170 137 235 137H500',
   cli: 'M500 137H830',
   open: 'M170 380H500',
   closed: 'M500 380V623',
   issue: 'M500 623H830',
 })
   .map(
     ([k, v]) => `<path vector-effect="non-scaling-stroke" class="${seq.includes(k) ? 'active' : ''}" d="${v}"/>`,
   )
   .join('')}</svg>
 ${ids
   .map((k) => {
     let [x, y] = layoutxy[k]
     return `<button class="mapnode" data-check="${k}" ${a11(here() === k)} style="left:${x}%;top:${y}%" title="${label[k]}"><div>${cap(k)}</div><span class="nodecap flex">${status(ok(k), false)}<b>${short[k]}</b></span></button>`
   })
   .join('')}
 </div></div>
 <div class="mapbottom flex spread"><span>6 screens · 5 clicks</span><button class="source" data-panel="checks">Inspect ${short[here()]} ${I('arrowRight')}</button></div></section>`
}
function compareview() {
  let k = here(),
    same = shot(k, 0).actual === shot(k, 1).actual
  return `<section class="subview compareview"><header class="flex spread differ">${innerHead('Compare runs', edits[k] !== undefined ? 'Local preview · Your edit applies to both recordings.' : 'GitHub · Recorded while signed out')}<div class="pillbox">${btn('data-kind="0" ' + a11(!compareKind), 'sides', 'Side by side', '')}${btn('data-kind="1" ' + a11(compareKind), 'layers', 'Overlay', '')}</div></header>
 <div class="chooser flex spread"><button data-popup="search" class="tool">${names[k]}${I('chevron')}</button>${status(ok(k))}</div>
 <p class="asideNote">${same ? (ok(k) ? (edits[k] !== undefined ? 'Both runs matched your local edit.' : 'Both runs matched the expected value. Check the screenshots for visual differences.') : `Both runs showed “${jsafe(shot(k).actual)}”. Neither matched “${jsafe(expected(k))}”.`) : 'The value changed. Use the screenshots to inspect each result.'}${edits[k] !== undefined ? ` The original check expected “${jsafe(shot(k).expected)}”.` : ''}</p>
 <div class="rundata">${[0, 1].map((n) => `<section><span>Run ${num(n + 1)}<span> · ${time(k, n)} UTC</span></span><code>${jsafe(shot(k, n).actual)}</code></section>`).join('')}</div>
 ${compareKind ? `<div class="overlay"><div class="overlayview"><div>${focusCapture(k, 1)}</div><div id="slice" style="clip-path:inset(0 ${100 - slider}% 0 0)">${focusCapture(k, 0)}</div><span id="stick" style="left:${slider}%">${I('sides')}</span><input type="range" id="splitSlider" min="0" max="100" value="${slider}" aria-label="Screenshot split position"></div></div>` : `<div class="dual">${[0, 1].map((n) => `<button class="half" data-photo="${n}" title="Expand run ${n + 1}"><span class="photo">${focusCapture(k, n)}</span><span class="flex spread">Run ${num(n + 1)} ${I('expand')}</span></button>`).join('')}</div>`}
 <div class="flex spread endnav"><span class="comparefoot">${edits[k] !== undefined ? 'Original · ' + (pass(k) ? 'Matched' : 'Needs review') : 'Recorded check'}</span><button class="source" data-panel="checks">Back to check ${I('arrowRight')}</button></div></section>`
}
function scopeview() {
  let matches = ids.filter((k) => ok(k)),
    warns = ids.filter((k) => !ok(k))
  return `<div class="subview scopeview">${innerHead('Coverage', 'This sample covers two paths in one public repository, both starting at the same redirect.')}
 <div class="statsline">${[
   [ids.length, 'Checks'],
   [matches.length, 'Matched'],
   [warns.length, 'Need review'],
 ]
   .map(([n, s]) => `<div><strong>${n}</strong><span>${s}</span></div>`)
   .join('')}</div>
 <div class="scopefilters checktabs flex">${[
   ['all', 'All checks'],
   ['warn', 'Needs review'],
   ['ok', 'Matched'],
 ]
   .map(([id, x]) => `<button data-scope="${id}" ${a11(scope === id)}>${x}</button>`)
   .join('')}</div>
 <div class="runlist">${(scope === 'all' ? ids : scope === 'ok' ? matches : warns).map((k) => `<button class="flex" data-check="${k}"><span>${label[k]}</span>${status(ok(k))}${I('right')}</button>`).join('') || '<p>No checks in this group.</p>'}</div>
 <p class="asideNote">The recordings cover the redirect, clone options and issue views. Signing in, cloning the repository and editing issues were outside the runs.${Object.keys(edits).length ? ' Counts include your local expectation edits.' : ''}</p></div>`
}
function matches(searchText) {
  return ids.filter((x) =>
    [names[x], label[x], hint[x], short[x], source(x), shot(x).actual, expected(x)]
      .join(' ')
      .toLowerCase()
      .includes(searchText.toLowerCase().trim()),
  )
}
function searchResults(t) {
  return (
    matches(t)
      .map(
        (k) =>
          `<button data-found="${k}">${status(ok(k), false)}<span><b>${label[k]}</b><small>${jsafe(shot(k).actual)}</small></span>${I('right')}</button>`,
      )
      .join('') || '<p>No matches. Try “issue” or “clone”.</p>'
  )
}
function summaryTxt(k) {
  return [
    'Faunus  /  GitHub · react/react',
    label[k],
    ok(k) ? 'Matched' : 'Needs review',
    '',
    currentRun() + ' · ' + shot(k).at,
    'Chromium · signed out · 1280 × 800',
    shot(k).url,
    '',
    'Steps',
    ...trace[k].map((p, i) => `${i + 1}. ${hint[p]}`),
    '',
    `Expected${edits[k] !== undefined ? ' (local edit for both runs)' : ''} — ${expected(k)}`,
    `Observed — ${shot(k).actual}`,
    ...(edits[k] !== undefined
      ? [`Original expectation — ${shot(k).expected}`, `Original verdict — ${pass(k) ? 'Matched' : 'Needs review'}`]
      : []),
    ...(k === 'issue' ? ['', 'GitHub lists this issue as closed. The badge describes the reason.', docsURL] : []),
    '',
    'Based on a saved browser recording.',
  ].join('\n')
}
function contextBody(k) {
  return `<div class="popbody"><p>${hint[k]}</p><p>A separate browser script recorded these values and screenshots. This sample replays the saved session in your browser.</p><dl class="fields">
 ${[
   ['Page', link(shot(k).url, source(k))],
   ['Captured', `14 Dec 2026 · ${time(k)} UTC`],
   ['Browser', 'Chromium · 1280 × 800'],
   ['Session', 'Signed out'],
   [
     'Compared',
     k === 'repo'
       ? 'Final URL'
       : k === 'issue'
         ? 'Exact badge text'
         : k === 'closed' || k === 'open'
           ? 'Filter query, trimmed'
           : 'Clone field value',
   ],
 ]
   .map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`)
   .join('')}</dl>
 <div class="popbtns"><button class="tool" data-zoom>${I('expand')}Screenshot</button><button class="primary" data-popup="expect">Edit expectation</button></div></div>`
}
function modal() {
  if (!popup) return ''
  let k = here(),
    r = selectedPhoto
  const title = {
    share: 'Share evidence',
    expect: 'Edit expectation',
    search: 'Find a check',
    context: 'Check details',
    photo: names[k] + ' · Run ' + num(r + 1),
    runs: 'Run history',
    new: 'Try an expectation',
  }[popup]
  let content = ''
  if (popup === 'search')
    content = `<div class="popbody"><div class="searchinput flex">${I('search')}<input id="find" aria-label="Find a check" placeholder="Search checks, URLs or values" autocomplete="off" value="${jsafe(query)}"></div><div class="results" id="found">${searchResults(query)}</div></div>`
  if (popup === 'expect')
    content = `<form id="editForm" class="popbody"><p>${hint[k]}</p><label class="entry">Expected ${k === 'issue' ? 'badge' : 'value'}<input required maxlength="160" id="newtext" value="${jsafe(expected(k))}" spellcheck="false" autocomplete="off"></label><div class="readval"><span>Observed in ${currentRun()}</span><code>${jsafe(shot(k).actual)}</code></div><div id="instant" aria-live="polite">${status(ok(k))}</div><p class="smallprint">Applies to both recordings until you reload. Your edit only changes the local comparison.</p><div class="popbtns"><button class="tool" type="button" data-close>Cancel</button><button class="primary" type="submit">Apply locally</button></div></form>`
  if (popup === 'runs')
    content = `<div class="popbody"><p class="ghsummary">${gh} react/react</p><p>Two recordings from 14 December 2026, both signed out. Each covered the same two paths.</p>
 <div class="runoptions">${[1, 0].map((n) => `<button data-run="${n}" class="flex" ${a11(n === which)}><span>Run ${num(n + 1)}<small>${time('repo', n)} UTC · 6 checks</small></span>${I(n === which ? 'check' : 'right')}</button>`).join('')}</div>
 <div class="popbtns"><button class="tool" data-panel="compare">Compare runs ${I('arrowRight')}</button></div></div>`
  if (popup === 'context') content = contextBody(k)
  if (popup === 'photo')
    content = `<div class="popbody"><div class="gallery">${cap(k, r)}${frameOn ? frame(k, r) : ''}</div><div class="photometa flex spread"><button class="lnk" data-lightframe>${I('focus')}${frameOn ? 'Hide highlight' : 'Show highlight'}</button><span>1280 × 800</span><a class="lnk" download="faunus-${k}-${r + 1}.jpg" href="${shot(k, r).src}">${I('download')}Save</a></div></div>`
  if (popup === 'share')
    content = `<div class="popbody"><p>Copy the steps and values, or save the original screenshot. Nothing is published.</p><textarea readonly id="report" aria-label="Evidence report">${jsafe(summaryTxt(k))}</textarea><div class="popbtns"><a class="tool" download="faunus-${k}-${which + 1}.jpg" href="${shot(k).src}">${I('download')}Screenshot</a><button class="primary" data-copy>${I('copy')}Copy report</button></div><small id="copyresult" role="status"></small></div>`
  if (popup === 'new')
    content = `<div class="popbody"><p>Choose a step and try a new expected value against both recordings.</p><label class="entry">Recorded journey<select id="selectflow">${[
      ['issue', 'Find a closed issue'],
      ['cli', 'Switch clone options'],
    ]
      .map(([f, n]) => `<option value="${f}" ${flow === f ? 'selected' : ''}>${n}</option>`)
      .join(
        '',
      )}</select></label><label class="entry">Step<select id="newstep">${stepoptions(flow, here())}</select></label><div class="popbtns"><button data-newsel class="primary">Set expectation ${I('next')}</button></div></div>`
  return `<div class="dimmer"><section class="modal ${popup === 'photo' ? 'big' : ''}" role="dialog" aria-modal="true" aria-label="${title}"><div class="pophead flex spread"><h2>${title}</h2>${btn('data-close', 'close', 'Close')}</div>${content}</section></div>`
}
function stepoptions(f, k) {
  return trace[f]
    .map((x, i) => `<option value="${x}" ${x === k ? 'selected' : ''}>${i + 1}. ${label[x]}</option>`)
    .join('')
}

window.addEventListener('resize', () => {
  for (const x of $$('.rsummary, .reviewinner')) x.style.removeProperty('min-height')
})
let cmFocus = '',
  savedY = 0,
  pauseAt = '',
  pauseId = ''
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function jump(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' })
}
function stop() {
  if (timer) clearInterval(timer)
  timer = null
  replayMode = ''
}
function setflow(k) {
  flow = k === 'repo' ? flow : ['cli', 'https'].includes(k) ? 'cli' : 'issue'
  index = trace[flow].indexOf(k)
}
function focusFirst() {
  const el =
    $('#find') || $('#newtext') || $('.modal input,.modal select,.modal button,.modal a') || $('.rail button')
  el?.focus({ preventScroll: true })
  if (el?.id === 'newtext') el.select()
}
function remember(elem) {
  let a = Array.from(elem?.attributes || []).find((a) => a.name.startsWith('data-'))
  return a ? '[' + a.name + '="' + CSS.escape(a.value) + '"]' : ''
}
function focusEl(selector) {
  if (selector) $(selector)?.focus({ preventScroll: true })
}
function draw(top = false, selector = '') {
  const steady = panel === 'checks' && !Object.keys(edits).length ? '.reviewinner' : ''
  const previous = steady && $(steady)?.getBoundingClientRect().height
  const hold = !!previous && replayMode
  const root = $('.mock')?.className || ''
  const opens = Array.from(document.querySelectorAll('details')).map((d, i) => (d.open ? i : -1))
  const focus = selector || remember(document.activeElement)
  refresh()
  if (hold && $(steady)) $(steady).style.minHeight = previous + 'px'
  if (root === $('.mock')?.className)
    $$('details').forEach((d, i) => {
      if (opens.includes(i)) d.open = true
    })
  if (top) window.scrollTo(0, 0)
  if (popup || rail) {
    if (popup) {
      const pop = $('.modal')

      const r = pop.getBoundingClientRect()
      if ((r.y < 0 || r.bottom > innerHeight) && window.self === window.top) pop.scrollIntoView({ block: 'center' })
    }
    if (selector) focusEl(selector)
    else focusFirst()
  } else focusEl(focus)
}
function closeModal() {
  popup = ''
  rail = false
  query = ''
  draw(false, cmFocus)
  if (window.self === window.top && savedY > 0) window.scrollTo(0, savedY)
  cmFocus = ''
  savedY = 0
}
function openModal(v, b) {
  if (!popup) {
    cmFocus = remember(b)
    savedY = window.scrollY
  }
  popup = v
  rail = false
  query = ''
  draw()
}
function playback(where) {
  if (where === replayMode) {
    pauseAt = where
    pauseId = flow
    stop()
    draw()
    return
  }
  stop()
  replayMode = where
  popup = ''
  rail = false
  const seq = trace[flow]
  if (pauseAt !== where || pauseId !== flow) index = 0
  pauseAt = ''
  panel = 'checks'
  draw(true)
  timer = setInterval(
    () => {
      index++
      if (index >= seq.length - 1) stop()
      draw()
    },
    reduced() ? 1700 : 1475,
  )
}
async function copyreport() {
  const report = $('#report'),
    res = $('#copyresult')
  try {
    if (!navigator.clipboard) throw Error('no clipboard')
    await navigator.clipboard.writeText(report.value)
    res.textContent = 'Report copied.'
  } catch {
    report.focus()
    report.select()
    try {
      if (document.execCommand('copy')) {
        res.textContent = 'Report copied.'
        return
      }
    } catch {}
    res.textContent = 'Report selected. Use ⌘C or Ctrl+C to copy.'
  }
}
document.addEventListener('click', (ev) => {
  if (!(ev.target instanceof Element)) return
  if (ev.target.classList.contains('dimmer')) {
    closeModal()
    return
  }
  const b = ev.target.closest('button')
  if (!b || b.disabled || (b.type === 'submit' && b.form)) return
  const d = b.dataset
  if (section === 'site' && landingClick(b, d)) return
  if ('play' in d) {
    playback(d.play)
    return
  }
  if ('copy' in d) {
    copyreport()
    return
  }
  if ('jump' in d) {
    jump(d.jump)
    return
  }
  if ('close' in d) {
    closeModal()
    return
  }
  if ('lightframe' in d) {
    frameOn = !frameOn
    draw(false, '[data-lightframe]')
    return
  }
  stop()
  pauseAt = ''
  let move = false,
    focus = ''
  if ('go' in d) {
    section = d.go
    popup = ''
    rail = false
    move = true
  } else if ('popup' in d) {
    openModal(d.popup, b)
    return
  } else if ('enter' in d) {
    section = 'work'
    move = true
    rail = false
    popup = ''

    if (d.enter !== 'session') panel = d.enter
  } else if ('panel' in d) {
    panel = d.panel
    move = true
    rail = false
    popup = ''
  } else if ('toggleRail' in d) {
    if (rail) {
      closeModal()
      return
    }
    cmFocus = remember(b)
    savedY = window.scrollY
    rail = true
  } else if ('check' in d || 'found' in d) {
    setflow(d.check || d.found)
    if (panel !== 'compare' || (rail && 'check' in d)) panel = 'checks'
    rail = false
    popup = ''
    move = true
  } else if ('kind' in d) {
    compareKind = +d.kind
    slider = 50
  } else if ('scope' in d) scope = d.scope
  else if ('lens' in d) zoomed = !zoomed
  else if ('frame' in d) frameOn = !frameOn
  else if ('reset' in d) delete edits[d.reset]
  else if ('step' in d) index = +d.step
  else if ('back' in d) index = Math.max(0, index - 1)
  else if ('next' in d) index = Math.min(trace[flow].length - 1, index + 1)
  else if ('zoom' in d || 'photo' in d) {
    selectedPhoto = 'photo' in d ? +d.photo : which
    openModal('photo', b)
    return
  } else if ('run' in d) {
    which = +d.run
    panel = 'checks'
    popup = ''
    move = true
  } else if ('newsel' in d) {
    flow = $('#selectflow').value
    setflow($('#newstep').value)
    panel = 'checks'
    popup = 'expect'
  } else return
  draw(move, focus)
})
document.addEventListener('submit', (e) => {
  if (!(e.target instanceof HTMLFormElement)) return
  e.preventDefault()
  if (e.target.id !== 'editForm') return
  const val = $('#newtext').value
  if (!val.trim()) {
    $('#newtext').focus()
    return
  }
  const k = here()
  if (val === shot(k).expected) delete edits[k]
  else edits[k] = val
  closeModal()
})
document.addEventListener('input', (e) => {
  const el = e.target
  if (!(el instanceof HTMLInputElement)) return
  if (el.id === 'find') {
    query = el.value
    $('#found').innerHTML = searchResults(query)
  }
  if (el.id === 'newtext') {
    $('#instant').innerHTML = status(el.value === shot(here()).actual)
    $('#editForm button[type=submit]').disabled = !el.value.trim()
  }
  if (el.id === 'splitSlider') {
    slider = +el.value
    $('#slice').style.clipPath = 'inset(0 ' + (100 - slider) + '% 0 0)'
    $('#stick').style.left = slider + '%'
  }
})

document.addEventListener('change', (e) => {
  const el = e.target
  if (el instanceof HTMLSelectElement && el.id === 'selectflow')
    $('#newstep').innerHTML = stepoptions(el.value, el.value)
})
document.addEventListener('keydown', (e) => {
  if (!(e.target instanceof Element)) return
  if (e.key === 'Escape') {
    if (section === 'site' && $('.menu-open')) {
      hideMenu()
      return
    }
    if (rail || popup) closeModal()
    else if (replayMode) {
      stop()
      draw()
    }
    return
  }
  if (popup || rail) {
    if (e.key === 'Tab') {
      const options = Array.from(
        (popup ? $('.modal') : $('.rail')).querySelectorAll('button:not([disabled]),input,select,textarea,a[href]'),
      ).filter((x) => x.offsetWidth)
      if (!options.length) return
      let n = options.indexOf(document.activeElement)
      if (n === -1 || (!e.shiftKey && n === options.length - 1) || (e.shiftKey && n === 0)) {
        e.preventDefault()
        options[e.shiftKey ? options.length - 1 : 0].focus()
      }
    }
    if (popup === 'search' && e.key === 'Enter' && e.target.id === 'find') {
      e.preventDefault()
      $('[data-found]')?.click()
    }
    return
  }
  if (e.target.closest('select,input,textarea,details,summary') || e.altKey || section !== 'work') return
  if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
    e.preventDefault()
    stop()
    pauseAt = ''
    openModal('search', e.target)
    return
  }
  if (e.metaKey || e.ctrlKey || panel !== 'checks') return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    $(e.key === 'ArrowLeft' ? '[data-back]' : '[data-next]')?.click()
  }
})

window.addEventListener('popstate', () => {
  const next = location.hash === '#sample' ? 'work' : 'site'
  if (section === next) return
  stop()
  section = next
  popup = ''
  rail = false
  draw(true)
  if (next === 'site') window.scrollTo(0, previousScroll)
})
if (location.hash === '#sample') section = 'work'
refresh()
