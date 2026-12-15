function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}

const H = 440
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))
const ease = (x) => x * x * (3 - 2 * x)
function palette(dark) {
  const ink = dark ? '117,166,255' : '23,62,244',
    water = dark ? '2,5,16' : '241,246,255',
    white = dark ? '0,0,0' : '255,255,255',
    deep = dark ? '135,188,255' : '8,39,185'
  const color = (opacity = 1, rgb = ink) => 'rgba(' + rgb + ',' + opacity + ')'

  return { color, white, water, deep }
}

// Paint the coastline once per size and theme. Keep the moving silhouettes on a separate layer.
function paintBanks(cv, W, scale, { color, white, water }) {
  const g = cv.getContext('2d'),
    gen = randomStream(251),
    trees = []
  g.setTransform(scale, 0, 0, scale, 0, 0)
  const line = (x, y, z, a, weight = 1, shade = color(0.7)) => {
    g.strokeStyle = shade
    g.lineWidth = weight
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(z, a)
    g.stroke()
  }
  const dot = (x, y, r) => {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  const bump = (x, x0, r) => Math.exp(-(((x - x0) / r) ** 2))
  const wave = (x, f, amp) =>
    amp *
    (Math.sin(f * x + 81) +
      Math.sin(f * x * 2.17 + 3) * 0.49 +
      Math.sin(f * x * 4.4 + 17) * 0.29 +
      Math.sin(f * x * 9.3 + 7) * 0.15 +
      Math.sin(f * x * 17.1 + 17) * 0.086 +
      Math.sin(f * x * 47) * 0.044)
  function pine(x, y, height, half, fringe = false) {
    const move = fringe && height > 58
    const path = move ? new Path2D() : g
    const f = gen() * 0.06 - 0.03
    if (!move) g.beginPath()
    const top = y - height
    const lean = height * f
    path.moveTo(x + lean, top)
    let n = Math.max(8, Math.ceil(height * 0.57))
    for (let side of [1, -1]) {
      for (let i = 1; i <= n; i++) {
        let t = (side === 1 ? i : n - i) / n
        let spread = half * Math.pow(t, 0.9) * (0.4 + 0.6 * gen())
        let yy = top + t * height
        let xx = x + lean * (1 - t)
        path.lineTo(xx + spread * side, yy + spread * 0.46)
        path.lineTo(xx + spread * side * 0.55, yy + spread * 0.27)
        path.lineTo(xx + spread * side * 0.48, yy + spread * 0.36)
        path.lineTo(xx + spread * side * 0.27, yy)
      }
      if (side === 1) path.lineTo(x, y + height * 0.15)
    }
    if (move) trees.push({ path, x, y, color: g.fillStyle, right: g.getTransform().a < 0 })
    else g.fill()
  }

  const far = 242
  function ridge(x, k) {
    const v = x / W
    if (k === 0)
      return 148 - 66 * bump(v, 0.31, 0.128) - 81 * bump(v, 0.77, 0.12) + wave(v, 14, 14) + wave(v, 50, 3.5)
    if (k === 1) return 158 + 36 * Math.sin(9 * v + 3.8) + wave(v, 18, 9)
    if (k === 2)
      return (
        182 - 82 * bump(v, 0.05, 0.17) - 52 * bump(v, 0.95, 0.16) + 25 * Math.sin(v * 11 - 3.5) + wave(v, 17, 7)
      )
    return 233 - 68 * bump(v, 0.04, 0.19) - 49 * bump(v, 1, 0.24) + wave(v, 18, 4)
  }
  const paper = color(1, white)
  g.fillStyle = paper
  g.fillRect(0, 0, W, H)
  for (let k = 0; k < 4; k++) {
    const d = [0.17, 0.24, 0.38, 0.54][k]
    const res = 3.4
    g.fillStyle = color()
    for (let x = 0; x < W; x += res) {
      let top = ridge(x, k),
        a = (ridge(x + 8, k) - top) / 8
      for (let y = Math.ceil(top / res) * res; y < far; y += res) {
        const t = clamp((y - top) / 95),
          b = clamp((far - y) / 30)
        const al =
          d * 0.85 * (0.77 - a * 0.18 + 0.26 * gen() + 0.22 * Math.sin((x + y * 0.73) * 0.054)) * (1 - 0.88 * t) * b
        g.globalAlpha = clamp(al, 0.006)
        dot(x + (((y / res) | 0) % 2) * res * 0.45, y, 0.77 + gen() * 1.3)
      }
    }
    g.globalAlpha = 1
    if (k === 0) continue
    let q = g.createLinearGradient(0, far - 104, 0, far)
    q.addColorStop(0, color(d * 0.59))
    q.addColorStop(0.61, color(d * 0.35))
    q.addColorStop(1, color(d * 0.056))
    g.fillStyle = q
    g.beginPath()
    g.moveTo(0, far)
    for (let x = 0; x <= W + 2; x += 2) g.lineTo(x, ridge(x, k))
    g.lineTo(W, far)
    g.fill()
    g.fillStyle = color()
    for (let x = 0; x < W; x += 0.85 + gen() * 1.6) {
      let y = ridge(x, k)
      let h = (0.24 + 0.8 * gen() ** 2) * [0, 8, 21, 35][k] * (0.84 + 0.26 * Math.sin(0.17 * x) + 0.24 * gen())
      g.globalAlpha = d * (0.38 + gen() * 0.56)
      pine(x, y + 4, h, h * (0.11 + gen() * 0.106))
    }
    g.globalAlpha = 1
  }
  const veil = g.createRadialGradient(W * 0.281, 202, 5, W * 0.281, 202, 132)
  veil.addColorStop(0, color(0.79, white))
  veil.addColorStop(0.42, color(0.49, white))
  veil.addColorStop(1, color(0, white))
  g.fillStyle = veil
  g.fillRect(0, 0, W, far)
  const lake = g.createLinearGradient(0, far, 0, H)
  lake.addColorStop(0, color(1, white))
  lake.addColorStop(0.42, color(1, water))
  lake.addColorStop(1, color(0.13))
  g.fillStyle = lake
  g.fillRect(0, far, W, H - far)
  const source = document.createElement('canvas')
  source.width = cv.width
  source.height = Math.ceil(172 * scale)
  const reflection = source.getContext('2d')
  function mirror(y0, left, right, h, amount) {
    const top = Math.floor((y0 - h * 1.32 - 2) * scale)
    const x = Math.round(left * scale)
    const width = Math.floor((right - left) * scale)
    reflection.drawImage(cv, x, top, width, source.height, 0, 0, width, source.height)
    g.save()
    for (let i = 0; i < h; i++) {
      let a = i / h
      g.globalAlpha = (1 - a) ** 1.26 * amount * (0.43 + gen() * 0.74)
      const j = (gen() - 0.5) * (4 + 57 * a)
      g.drawImage(
        source,
        0,
        Math.floor((y0 - i * 1.32 - 2) * scale) - top,
        width,
        2 * scale,
        left + j,
        y0 + i,
        right - left,
        1.2,
      )
    }
    g.restore()
  }
  mirror(far, 0, W, 112, 0.42)
  for (let i = 0; i < W * 1.37; i++) {
    let x = gen() * W,
      y = far + gen() * (H - far)
    line(x, y, x + gen() ** 2 * 71 + 1, y, 0.58 + gen(), gen() > 0.45 ? color(0.078) : color(0.68, white))
  }
  function land(edge, right, y0, near = false) {
    const bank = (x) =>
      y0 - 0.33 - ((edge - x) / edge) ** 1.4 * (near ? 21 : 48) + wave(x / edge, 9, 3.8) * (1 - x / edge) ** 0.5
    g.save()
    if (right) {
      g.translate(W, 0)
      g.scale(-1, 1)
    }
    g.fillStyle = color(near ? 0.98 : 0.69)
    g.beginPath()
    g.moveTo(-5, y0)
    for (let x = 0; x < edge; x += 1) g.lineTo(x, bank(x))
    g.lineTo(edge, y0)
    g.fill()
    for (let k = 0; k < 2; k++) {
      let end = edge * (near ? 0.73 : 0.99)
      for (let x = 0; x < end; x += 0.9 + gen() * 4) {
        let h =
          (near ? 182 : 120) *
          (1 - x / end) ** 0.85 *
          (0.22 + 0.88 * gen() ** 2) *
          (0.86 + 0.23 * Math.sin(x * 0.052))
        g.fillStyle = color((near ? 0.42 : 0.28) + gen() * 0.38)
        pine(x, bank(x) + 2, h, h * (0.075 + 0.121 * gen()), true)
      }
    }
    for (let j = 0; j < edge * 1.6; j++) {
      let x = gen() * edge,
        y = bank(x)
      g.fillStyle = color(0.5 + gen() * 0.5)
      dot(x, y - gen() ** 2 * 4, 0.6 + gen() * 2.17)
    }
    g.restore()
  }
  land(W * 0.235, true, 269)
  mirror(269, W * 0.765, W, 105, 0.75)
  land(W * 0.325, false, 302, true)
  mirror(302, 0, W * 0.325, 128, 0.77)
  land(W * 0.124, true, 349, true)
  mirror(349, W * 0.876, W, 88, 0.86)

  return trees
}

const body = new Path2D(
  'M-34 -42 Q-35 -48 -25 -50 Q-13 -49 -5 -48 Q3 -47 13 -51  Q27 -53 28 -42 Q28 -36 21 -32 L19 -18 L20 -4 L23 0 H17 L15 -14 Q14 -23 13 -29 L9 -31 L5 -13 L4 -3 L6 0 H1 L1 -5 L3 -20 L3 -29 Q-10 -27 -19 -33 L-27 -17 L-27 -3 L-24 0 H-30 L-32 -19 L-30 -27 L-36 -17 L-39 -5 L-37 0 H-43 L-41 -7 L-40 -20 L-35 -30 L-34 -39 L-39 -36 Q-40 -40 -34 -44Z',
)
const neck = new Path2D(
  'M7 -47 Q10 -49 13 -51 Q23 -57 24 -68 L17 -72 Q13 -77 14 -79 L25 -74 Q30 -76 36 -73 L39 -69 L49 -65 Q50 -60 44 -60 L32 -62 Q29 -56 28 -43 Q27 -36 21 -32 Q6 -32 7 -47Z',
)
const ear = new Path2D('M29 -72 Q33 -80 39 -80 L35 -72Z')
const antlers = [
  [2.9, 'M29 -73 Q16 -81 14 -92 Q8 -94 4 -103 M24 -78 Q9 -80 2 -89 L-8 -103'],
  [
    1.9,
    'M17 -85 Q22 -88 22 -99 M13 -92 L11 -106 M9 -96 L-3 -101 M19 -80 Q6 -87 5 -99 M7 -85 L-7 -89 L-13 -94 M0 -92 L-1 -104 M6 -87 L-4 -96 M18 -82 L15 -99 M21 -86 Q27 -89 29 -96',
  ],
].map(([width, d]) => [width, new Path2D(String(d))])

function stag(g, angle, glance, paint, white) {
  g.fillStyle = g.strokeStyle = paint
  g.lineCap = 'round'
  g.fill(body)
  g.translate(13, -42)
  g.rotate(angle)
  g.translate(-13, 42)
  g.fill(neck)
  g.save()
  g.translate(30, -72)
  g.rotate(glance)
  g.translate(-30, 72)
  g.fill(ear)
  g.restore()
  for (const [width, path] of antlers) {
    g.lineWidth = width
    g.stroke(path)
  }
  g.fillStyle = white
  g.beginPath()
  g.arc(35, -68, 1.18, 0, Math.PI * 2)
  g.fill()
}

function bird(g, x, y, s, phase, ink) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  const lift = Math.sin(phase) * 7 - 3
  g.lineWidth = 2.24
  g.strokeStyle = ink
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(-14, lift + 1)
  g.quadraticCurveTo(-5, lift * 0.5 - 3, 0, 1)
  g.quadraticCurveTo(5, lift * 0.55 - 4, 14, lift)
  g.stroke()
  g.restore()
}

function ring(g, x, y, r, alpha, color) {
  g.strokeStyle = color(alpha)
  g.lineWidth = 1.62
  g.beginPath()
  g.ellipse(x, y, r, r * 0.157, 0, 0.22, 6.02)
  g.stroke()
  g.strokeStyle = color(alpha * 0.71)
  g.lineWidth = 1.35
  g.beginPath()
  g.ellipse(x + 1, y + 1, r * 0.92, r * 0.13, 0, 0.26, 2.64)
  g.stroke()
}

function ripple(g, x, y, age, size, { color, white }) {
  if (age < 0 || age >= 3) return
  const progress = age / 3
  const a = (1 - progress) ** 1.4
  const radius = (12 + 134 * Math.sqrt(progress)) * size
  ring(g, x, y, radius, a, color)
  ring(g, x, y, radius * 0.59, a * 0.74, color)
  ring(g, x, y, radius * 0.32, a * 0.78, color)
  g.fillStyle = color(0.75 * a, white)
  g.fillRect(x - radius * 0.42, y, radius * 0.87, 1.5)
  if (age >= 0.47) return
  g.save()
  g.translate(x, y)
  const f = age / 0.47
  g.scale(size, size)
  g.fillStyle = color((1 - f ** 2) * 0.94)
  if (f < 0.6) {
    g.save()
    g.scale(1, Math.sin((Math.PI * f) / 0.6))
    g.beginPath()
    g.moveTo(-19, 0)
    g.quadraticCurveTo(-7, -1, -15, -16)
    g.quadraticCurveTo(-3, -14, -1, -7)
    g.quadraticCurveTo(4, -17, 10, -18)
    g.quadraticCurveTo(5, -4, 19, 0)
    g.fill()
    g.restore()
  }
  for (const [dx, dy, r] of [
    [9, -35, 2.1],
    [-24, -27, 2.5],
    [-33, -20, 1.8],
    [-8, -29, 1.4],
    [29, -14, 2.2],
    [19, -16, 1.55],
    [4, -24, 2],
  ]) {
    g.beginPath()
    g.arc(2 * dx * f, 4 * dy * f * (1 - f), r, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()
}

// Contacts get closer together as a stone loses speed.
function throwPath(x, y, start) {
  const direction = x < 0.5 ? 1 : -1
  const count = Math.abs(x - 0.5) < 0.22 && y > 305 && y < 405 ? 5 : 3
  const distance = direction === 1 ? 0.83 - x : x - 0.34
  const path = [{ x, y, at: start }]
  let elapsed = 0
  for (let i = 1; i < count; i++) {
    elapsed += 0.52 * 0.79 ** (i - 1)
    path.push({ x: x + distance * (1 - 0.66 ** i), y: 277 + (y - 277) * 0.74 ** i, at: start + elapsed })
  }
  return path
}

const openingThrow = [
  { x: 0.366, y: 384, at: 0 },
  { x: 0.535, y: 353, at: 0.58 },
  { x: 0.662, y: 335, at: 1.07 },
  { x: 0.758, y: 322, at: 1.45 },
]

function drawThrow(g, path, t, W, colors) {
  const size = clamp(W / 1456, 0.72, 1.3)
  for (let i = 0; i < path.length; i++) {
    const step = path[i],
      next = path[i + 1]
    const age = t - step.at
    if (age < 0) break
    ripple(g, step.x * W, step.y, age, size * (1 - i * 0.066), colors)
    if (!next || t >= next.at) continue
    const f = age / (next.at - step.at)
    const dx = (next.x - step.x) * W
    const height = 54 * 0.64 ** i
    const dy = next.y - step.y
    g.save()
    g.translate(step.x * W + dx * f, step.y + dy * f - 4 * height * f * (1 - f))
    g.scale(Math.sign(dx) * size, size)
    g.rotate(Math.atan2(dy - 4 * height * (1 - 2 * f), Math.abs(dx)) * 0.52)
    g.fillStyle = colors.color(1, colors.deep)
    g.beginPath()
    g.ellipse(0, 0, 8.6, 4.5, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = colors.color(0.74, colors.white)
    g.fillRect(-4, -2, 5, 1.4)
    g.fillStyle = colors.color(0.6)
    g.fillRect(-29, 1, 13, 1.35)
    g.restore()
  }
}

export function mountLake(button, isDark) {
  const cv = button.querySelector('canvas')
  const overlay = document.createElement('canvas')
  overlay.setAttribute('aria-hidden', 'true')
  button.append(overlay)
  const g = overlay.getContext('2d')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController(),
    options = { signal: events.signal }
  const status = document.getElementById('lake-status')
  let near = false,
    visible = false,
    frame = 0,
    last = 0,
    W = 0,
    scale = 1,
    trees = [],
    colors,
    clock = 0
  let pose = 0,
    watching = false,
    look = 0,
    interest = -10,
    flockAt = -10,
    origin = 0.5
  let paths = [],
    reducedPath = [],
    sizeKey = ''
  const landscape = () => {
    const width = button.clientWidth,
      height = button.clientHeight
    const key = [width, height, isDark(), devicePixelRatio].join('-')
    if (!near || !width || !height || key === sizeKey) return
    sizeKey = key
    colors = palette(isDark())
    W = (H * width) / height
    scale = Math.min(2.5, Math.max(1.1, (height / H) * Math.max(1.7, devicePixelRatio)), 4000 / W)
    for (const c of [cv, overlay]) {
      c.width = Math.round(W * scale)
      c.height = Math.round(H * scale)
    }
    trees = paintBanks(cv, W, scale, colors)
    g.setTransform(scale, 0, 0, scale, 0, 0)
    draw(0)
  }

  function draw(dt) {
    const still = motion.matches
    const t = still ? 0 : clock
    const { color, white, deep } = colors
    g.clearRect(0, 0, W + 1, H + 1)
    for (const tree of trees) {
      g.save()
      if (tree.right) {
        g.translate(W, 0)
        g.scale(-1, 1)
      }
      const sway = 0.016 * Math.sin(t * 1.59 - tree.x * 0.014) + 0.009 * Math.cos(t * 2.53 - tree.x * 0.045)
      g.transform(1, 0, sway, 1, -tree.y * sway, 0)
      g.fillStyle = tree.color
      g.fill(tree.path)
      g.restore()
    }
    const size = Math.min(1.14, (W / 1456) ** 0.38) * 0.97
    const grazing = ease(clamp(((t % 13) - 3.9) / 1.45)) * ease(clamp((9.3 - (t % 13)) / 1.35))
    const alert = watching || t - interest < 2.4
    const target = alert
      ? -0.12 + look * 0.13
      : grazing * (1.83 + 0.021 * Math.sin(6 * t)) + 0.035 * Math.sin(t * 2)
    pose = still ? 0 : pose + (target - pose) * (1 - Math.exp(-(alert ? 7 : 4) * dt))
    const twitch = still ? 0 : Math.sin(23 * t) * Math.max(0, Math.sin(t * 2)) ** 18 * 0.36
    for (const mirror of [true, false]) {
      g.save()
      g.translate(W * 0.268, mirror ? 305 : 301)
      if (mirror) {
        g.globalAlpha = 0.18
        g.transform(size, 0, 0.05 * Math.cos(2 * t), -0.69 * size, 0, 0)
        g.beginPath()
        for (let y = 0; y <= 108; y += 4) g.rect(-84, -y - 3, 175, 2.55)
        g.clip()
      } else g.scale(size, size)
      stag(g, pose, twitch, color(1, deep), color(1, white))
      g.restore()
    }
    const v = (t + 7) % 23
    for (const [x, y, q] of [
      [0.51, 115, 1],
      [0.548, 98, 0.64],
      [0.573, 138, 0.79],
      [0.469, 140, 0.5],
    ]) {
      bird(g, (x + (v - 7) * 0.088) * W, y + 8 * Math.sin(0.9 * t + y), q, 5.8 * t + y, color(0.79))
    }
    const rise = t - flockAt
    if (!still && rise >= 0 && rise < 5) {
      for (let i = 0; i < 9; i++) {
        const a = rise - i * 0.061
        if (a < 0) break
        const x = origin + Math.sin(i * 12.18) * 0.065 + a * (0.085 + 0.011 * i) * (i % 3 ? 1 : -1)
        const y = 242 - a * (58 + 5 * i) + 8 * Math.sin(i + a * 3)
        bird(g, x * W, y, 0.34 + 0.45 * clamp(a * 0.75), a * 13 + i * 2, color(0.92))
      }
    }
    if (still && reducedPath.length) {
      for (const point of reducedPath) ripple(g, point.x * W, point.y, 0.74, 0.77, colors)
    } else if (still || interest < 0) {
      drawThrow(g, openingThrow, still ? 1.23 : t, W, colors)
    }
    if (!still) for (const path of paths) drawThrow(g, path, t, W, colors)
  }

  function tick(now) {
    frame = requestAnimationFrame(tick)
    const elapsed = last ? (now - last) / 1000 : 0
    if (last && elapsed < (paths.length ? 0.0135 : 0.029)) return
    last = now
    const dt = Math.min(0.08, elapsed)
    clock += dt
    if (paths.length) paths = paths.filter((path) => clock - path.at(-1).at < 3)
    draw(dt)
  }
  function sync() {
    cancelAnimationFrame(frame)
    last = 0
    if (!visible || document.hidden || !W) return
    if (motion.matches) {
      draw(0)
      return
    }
    frame = requestAnimationFrame(tick)
  }
  const prepare = new IntersectionObserver(
    ([entry]) => {
      near = entry.isIntersecting
      if (near) landscape()
    },
    { rootMargin: '400px' },
  )
  const viewing = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) {
      near = true
      landscape()
    }
    sync()
  })
  const resize = new ResizeObserver(landscape)
  prepare.observe(button)
  viewing.observe(button)
  resize.observe(button)
  document.addEventListener('visibilitychange', sync, options)
  motion.addEventListener('change', sync, options)
  button.addEventListener('palette', landscape, options)
  button.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return
      const box = button.getBoundingClientRect()
      const x = (e.clientX - box.left) / box.width
      look = (e.clientY - box.top) / box.height - 0.58
      watching = Math.abs(x - 0.268) < 0.22 && Math.abs(look) < 0.27
    },
    options,
  )
  button.addEventListener(
    'pointerleave',
    () => {
      watching = false
    },
    options,
  )
  button.addEventListener(
    'click',
    (e) => {
      const box = button.getBoundingClientRect()
      const x = e.detail ? clamp((e.clientX - box.left) / box.width, 0.065, 0.935) : 0.41
      const y = e.detail
        ? clamp(((e.clientY - box.top) * H) / box.height, x < 0.34 ? 325 : x > 0.866 ? 369 : 293, 415)
        : 374
      const path = throwPath(x, y, clock)
      interest = clock
      status.textContent =
        path.length === 5 ? 'Five skips. The birds take flight.' : 'Three skips across the water.'
      if (motion.matches) {
        reducedPath = path
        if (W) draw(0)
        return
      }
      paths.push(path)
      if (paths.length > 5) paths.shift()
      if (path.length === 5) {
        flockAt = clock + 0.49
        origin = path[1].x
      }
    },
    options,
  )
  return () => {
    cancelAnimationFrame(frame)
    events.abort()
    resize.disconnect()
    prepare.disconnect()
    viewing.disconnect()
    overlay.remove()
  }
}
