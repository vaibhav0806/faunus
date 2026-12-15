import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Library } from './library.ts'
import { countMap, interactionCoverage, pathInventory, routeCoverage, titleOf, type Scope } from './model.ts'
import { newMap } from './mapper.ts'
import { compare, groupNavigation } from './compare.ts'
import { start } from './server.ts'
import { readableError } from './browser.ts'

const help = [
  'Faunus · Map the visible states of a web app you control.',
  '',
  '  npm start                                       Set up Chromium and start the local viewer',
  '  npm run serve -- --source FOLDER                Enable local route hints in the viewer',
  '  npm run faunus -- map <url> [options]        Explore from an HTTP(S) URL',
  '  npm run faunus -- list                       Show saved map IDs',
  '  npm run faunus -- refresh <id> [--url URL]   Save a new version of a map',
  '  npm run faunus -- resume <id>                Continue a paused public full scan',
  '  npm run faunus -- replay <id> <state>        Revisit a state, e.g. s3',
  '  npm run faunus -- diff <older> <newer>       Compare snapshots',
  '',
  '  --name TEXT       Display name for a map',
  '  --states N        States per run (full 200, quick 20)',
  '  --depth N         Click depth (full 10, quick 4)',
  '  --actions N       Controls per state (full 200, quick 10)',
  '  --wait N          Milliseconds to settle after each step (220 by default)',
  '  --interval N      Seconds between path starts (0–60, minimum 3 outside localhost)',
  '  --mobile          Capture a 390 × 844 touch viewport',
  '  --exploration full|focused|all   Full scan, quick scan, or all controls in page order',
  '  --forms FILE      JSON test cases for a local app with disposable inputs',
  '  --source FOLDER   Read local frontend routes and compare them to visited paths',
  '  --allow-local-posts    Permit one real native POST per named local test case',
  '  --app-post PATH   Allow an exact same-origin POST path on map or refresh. Repeat for more paths.',
  '  --storage-state FILE   Playwright test session for this command only',
  '  --json            Print machine-readable output',
  '',
  'Use disposable data. Clicks and approved POST requests can have side effects.',
  'Resume and replay reuse approved paths. Refresh requires approval again.',
].join('\n')

async function main() {
  const { positionals: [command, id, target], values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' }, states: { type: 'string' }, depth: { type: 'string' },
      actions: { type: 'string' }, wait: { type: 'string' }, interval: { type: 'string' }, url: { type: 'string' },
      'storage-state': { type: 'string' }, port: { type: 'string' },
      exploration: { type: 'string' }, forms: { type: 'string' }, 'allow-local-posts': { type: 'boolean' },
      'app-post': { type: 'string', multiple: true },
      source: { type: 'string' },
      mobile: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
  if (!command || values.help || command === 'help') return console.log(help)
  if (values['app-post'] && command !== 'map' && command !== 'refresh')
    throw new Error('Use --app-post with map or refresh. Resume and replay use saved POST settings.')
  if (command === 'setup') {
    const cli = fileURLToPath(new URL('cli.js', import.meta.resolve('playwright/package.json')))
    execFileSync(process.execPath, [cli, 'install', 'chromium'], {
      stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: '1' },
    })
    return
  }
  if (command === 'serve') return start(Number(values.port || process.env.FAUNUS_PORT || process.env.STATEWALK_PORT || 4317), values.source)

  const library = new Library()
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  let forms
  if (values.forms) {
    const file = await readFile(values.forms, 'utf8')
    try { forms = JSON.parse(file) }
    catch { throw new Error('Provide a valid JSON file with --forms.') }
  }
  const options = { signal: controller.signal, storageState: values['storage-state'], forms,
    allowLocalPosts: values['allow-local-posts'] }
  const print = (data: unknown) => console.log(JSON.stringify(data, null, 2))
  if (command === 'list') {
    const entries = await library.list()
    if (values.json) return print(entries)
    if (!entries.length) return console.log('No maps yet. Run npm start or use the map command.')
    return console.table(entries.map(({ id, name, count, createdAt }) => ({ id, name, states: count, createdAt })))
  }
  if (!id || !['map', 'refresh', 'resume', 'replay', 'diff'].includes(command))
    throw new Error('Expected a command and URL or map ID. Use --help for examples.')

  if (command === 'replay') {
    const map = await library.map(id)
    const state = map.states.find(s => s.id === target)
    if (!state) throw new Error('Choose a state ID such as s1 from the map.')
    const trace = await library.replay(map, state, options)
    const folder = join(library.folder(map.id), 'replay-' + target + '-' + Date.now())
    await mkdir(folder)
    for (const [i, step] of trace.steps.entries()) {
      await writeFile(join(folder, i + '.jpg'), Buffer.from(step.image, 'base64'))
      step.image = i + '.jpg'
    }
    await writeFile(join(folder, 'replay.json'), JSON.stringify(trace, null, 2))
    if (values.json) print({ folder, ...trace })
    else {
      console.table(trace.steps.map(({ label, match, difference }) => ({ label, observation: match ? 'Same' : difference || 'Changed' })))
      if (trace.error) console.error(trace.error)
      console.log('Replay saved in ' + folder)
    }
    if (trace.error) process.exitCode = 1
    return
  }
  if (command === 'diff') {
    const [a, b] = await Promise.all([library.map(id), library.map(target)])
    const delta = compare(a, b)
    if (values.json) return print(delta)
    if (a.formPlan?.digest !== b.formPlan?.digest) console.log('These maps used different form tests.')
    for (const s of delta.added) console.log('+ New: ' + titleOf(s))
    for (const s of delta.missing) console.log('− Not seen: ' + titleOf(s))
    for (const [reason, states] of groupNavigation(delta.changed)) console.log('~ ' + reason + ' — ' + states.length + ' states')
    for (const c of delta.changed) if (c.reasons.length) console.log('~ ' + titleOf(c.after) + ' — ' + c.reasons.join(', '))
    console.log(delta.same + ' content matches')
    return
  }
  const saved = command === 'resume' ? await library.map(id) : undefined
  if (saved && (!saved.resumable || Object.keys(values).some(key => key !== 'json')))
    throw new Error('Resume a paused public full scan with its saved settings. Only --json is optional.')
  const old = command === 'refresh' ? await library.map(id) : undefined
  if (old?.authenticated && !options.storageState) throw new Error('Provide the test session with --storage-state.')
  if (old?.formPlan && !options.forms) throw new Error('Provide the test cases with --forms.')
  const scope: Partial<Scope> = { ...old?.scope, pathIntervalSeconds: values.interval === undefined ? undefined : Number(values.interval) }
  scope.appPostPaths = values['app-post']
  if (!old && !options.storageState && !options.allowLocalPosts) scope.exploration = 'full'
  if (values.exploration && old && values.exploration !== old.scope.exploration) {
    delete scope.maxStates
    delete scope.maxActions
    delete scope.maxDepth
  }
  if (values.states !== undefined) scope.maxStates = Number(values.states)
  if (values.actions !== undefined) scope.maxActions = Number(values.actions)
  if (values.depth !== undefined) scope.maxDepth = Number(values.depth)
  if (values.wait !== undefined) scope.waitMs = Number(values.wait)
  if (values.mobile) scope.viewport = 'mobile'
  if (values.exploration !== undefined) scope.exploration = values.exploration as Scope['exploration']
  const map = saved || newMap({ url: values.url || old?.url || id, name: values.name || old?.name, scope }, old)
  if (values.source) {
    const { sourceRoutes } = await import('./routes.ts')
    map.source = await sourceRoutes(values.source)
  }
  let pause = false
  if (map.scope.exploration === 'full' && !options.storageState && !options.forms) {
    process.off('SIGINT', stop)
    process.once('SIGINT', () => { pause = true; process.once('SIGINT', stop) })
  }
  await library.scan(map, { ...options, pause: () => pause, progress: message => {
    if (!values.json) console.error('  ' + message)
  } })
  if (values.json) return print(map)
  console.log('\n' + map.name + ' · ' + map.id)
  console.table(map.states.map(s => ({ id: s.id, state: titleOf(s), steps: s.path.length })))
  console.log(countMap(map))
  const { links, controls, depth } = interactionCoverage(map)
  console.log('Link clicks · ' + links + ' · Other interactions · ' + controls + ' · Longest path · ' + depth)
  if (map.traffic?.appPosts?.length) console.table(map.traffic.appPosts.map(({ operation, status, count }) =>
    ({ operation, status: status || 'No response', count })))
  const paths = pathInventory(map)
  console.log(paths.visited + ' of ' + paths.total + ' known paths visited')
  if (map.resumable) console.log(map.stopReason + ' · Continue with npm run faunus -- resume ' + map.id)
  if (map.source) {
    const routes = routeCoverage(map)
    const gaps = routes.filter(r => !r.reached)
    console.log((routes.length - gaps.length) + ' of ' + routes.length + ' source patterns matched a visited URL' +
      (map.source.reused ? ' (previous source list)' : '') + (map.source.truncated ? ' (partial list)' : ''))
    for (const r of gaps) console.log('  Not seen · ' + r.path + ' · ' + r.file)
  }
  if (map.rateLimit) console.log('HTTP 429 · ' + map.rateLimit.source + ' rate limited. Try again after ' +
    new Date(map.rateLimit.retryAt).toLocaleString() + '.')
  console.log('Saved in ' + library.folder(map.id) + '\nRun npm start to explore this map.')
}

main().catch(error => {
  console.error(error.code === 'EADDRINUSE' ? 'Port is busy. Try npm run serve -- --port 4318.' : readableError(error))
  process.exitCode = 1
})
