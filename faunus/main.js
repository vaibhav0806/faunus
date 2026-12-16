import { mountLake } from './lake.js'

const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s)),
  icons = {
    copy: 'M7 7h10v10H7ZM3 13V3h10',
    sun: 'M14 10a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM10 1v1.6m9 7.4h-1.6M10 19v-1.6M1 10h1.6M3.65 3.65 4.8 4.8M15.2 15.2l1.15 1.15M3.65 16.35 4.8 15.2M15.2 4.8l1.15-1.15',
    moon: 'M17.9 12.5a8 8 0 0 1-10.4-10 8 8 0 1 0 10.4 10Z',
    done: 'M5 10.2l3.4 3.5L15.5 6',
  }
const I = (k) =>
  '<svg class="i ic-' + k + '" viewBox="0 0 20 20" aria-hidden="true"><path d="' + icons[k] + '"/></svg>'

let night = matchMedia('(prefers-color-scheme: dark)').matches
try {
  const saved = localStorage.getItem('faunus-theme')
  if (saved) night = saved === 'dark'
} catch {}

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
  'Explore states and the actions between them',
  'Inspect the screenshots for a selected path',
  'Compare captures from two runs',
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
async function shareReport(b) {
  const note = [
    'Faunus / Review note / Issue #38741',
    'Open the repository → Issues → Closed → #38741',
    'Expected badge — Closed',
    'Observed badge — Not planned',
    'Both captures show the closing reason. Review the expected text.',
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
    b.querySelector('span').textContent = 'Copy example note'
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
    shareReport(b)
    return true
  }
  if ('workspace' in d) {
    location.assign('/workspace')
    return true
  }
  if ('jump' in d) {
    goSection(d.jump)
    return true
  }
  return false
}
function outsideMenu(e) {
  if ($('.menu-open') && e.target instanceof Element && !e.target.closest('.mast'))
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
    $('.promo').setAttribute('aria-label', views[i] + '. Open your workspace.')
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
document.addEventListener('click', event => {
  const button = event.target.closest('button')
  if (button && !button.disabled) landingClick(button, button.dataset)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('.menu-open')) hideMenu()
})

$('#desk').classList.toggle('night', night)
showPalette()
startSite()
