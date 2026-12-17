import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUpRight, Check, Copy, FolderOpen, ChevronDown, Globe, Monitor, Smartphone, SlidersHorizontal, LoaderCircle,
  Search, RefreshCw, Map as MapIcon, MousePointer2, ScanLine, History, Play, ShieldCheck, Share2, LockKeyhole } from 'lucide-react'
import { countMap, defaults, fullDefaults, fullLimits, hostedHours, hostedStates, isLoopback, limits, minimumInterval, suggestedInterval, type Access, type MapInput, type Scope, type Snapshot, type Summary } from '../src/model.ts'
import { date, hosted, Modal, preview, request, sample } from './shared.tsx'

export type Start = (input: MapInput, previous?: string) => void
const example = location.origin + '/example/'
const scanNames = { full: 'Full scan', focused: 'Quick scan', all: 'All controls' }

function parseAddress(value: string) {
  const raw = value.trim()
  if (!raw || raw.includes('://') && !/^https?:\/\//i.test(raw)) return
  const address = /^https?:\/\//i.test(raw) ? raw :
    /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)([:/?#]|$)/.test(raw) ? 'http://' + raw : 'https://' + raw
  const link = URL.parse(address)
  if (link && !link.username && !link.password) return link
}

export async function readForms(fields: FormData) {
  const file = fields.get('forms')
  if (!(file instanceof File) || !file.name) return
  if (file.size > 12000) throw new Error('Choose a test file under 12 KB.')
  try {
    return JSON.parse(await file.text())
  } catch {
    throw new Error('Choose a valid JSON file with local test cases.')
  }
}

export function FormFile({ required, url }: { required: boolean; url?: URL }) {
  return <div className="form-file full">
    <label className="field">Local form tests {required ? '· Required' : '· Optional'}
      <input type="file" name="forms" accept=".json,application/json" required={required}/></label>
    <p className="fineprint">Use disposable data. The viewer accepts local GET forms only. Results, URLs and screenshots can contain your inputs.</p>
    {url && <details><summary>Example JSON</summary>
      <pre>{JSON.stringify({ origin: url.origin, forms: [{ name: 'Find a project', path: url.pathname + url.search + url.hash,
        submit: 'Search', method: 'GET', action: '/search', fields: { q: 'Swell' } }] }, null, 2)}</pre>
      <p className="fineprint">Match the button label, form destination and HTML field names. Keep this file for replay.</p>
    </details>}
  </div>
}

export function Setup({ start, previous, pending, compact = false, initialUrl, error }: {
  start: Start; previous?: Snapshot; pending: boolean; compact?: boolean; initialUrl?: string; error?: string
}) {
  const [url, setUrl] = useState(previous?.url ?? initialUrl ?? '')
  const [name, setName] = useState(previous?.name ?? '')
  const [access, setAccess] = useState<Access>(previous?.authenticated ? 'signed-in' : previous?.guided ? 'guided' : 'automatic')
  const signed = access === 'signed-in'
  const [device, setDevice] = useState<Scope['viewport']>(previous?.scope.viewport ?? 'desktop')
  const [expanded, setExpanded] = useState(() => !!previous && (!!previous.rateLimit || !!previous.formPlan ||
    !!previous.source || !!previous.traffic?.blockedPosts || !!previous.scope.appPostPaths?.length ||
    countMap(previous).limited > 0 || countMap(previous).grouped > 0))
  const [invalid, setInvalid] = useState('')
  const [spacing, setSpacing] = useState<string>()
  const [now, setNow] = useState(Date.now)
  const [strategy, setMode] = useState<Scope['exploration']>(previous ? previous.scope.exploration || 'focused' : 'full')
  const mode = strategy === 'full' && access !== 'automatic' ? 'focused' : strategy
  const scope = previous?.scope.exploration === mode ? previous.scope : mode === 'full' ? fullDefaults : defaults
  const bounds = mode === 'full' ? fullLimits : limits
  const background = hosted && mode === 'full'
  const maxStates = background ? hostedStates : bounds.maxStates[1]
  const stateCount = background && !previous?.background ? hostedStates : Math.min(scope.maxStates, maxStates)
  const [source, setSource] = useState(false)
  useEffect(() => {
    if (expanded && !hosted) void request<{ available: boolean }>('source').then(s => setSource(s.available)).catch(() => setSource(false))
  }, [expanded])
  const isExample = previous && sample(previous.url)
  const link = parseAddress(url)
  const minimum = link ? minimumInterval(link) : 0
  const interval = spacing ?? (link ? suggestedInterval(link, previous) : '')
  const retryAt = previous?.rateLimit && link?.origin === new URL(previous.url).origin ? previous.rateLimit.retryAt : 0
  const cooling = retryAt > now
  useEffect(() => {
    if (!cooling) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [cooling])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (cooling) return
    if (!link) {
      setInvalid(hosted ? 'Enter a public address such as https://example.com.' : 'Enter a web address such as http://localhost:3000.')
      return
    }
    if (hosted && (isLoopback(link) || link.port || !link.hostname.includes('.'))) {
      setInvalid('Use a public site on port 80 or 443. For localhost and private apps, scan locally.')
      return
    }
    if (link.origin === location.origin && (hosted || !sample(link.href))) {
      setInvalid('This address opens Faunus. Enter the address of the app to explore.')
      return
    }
    const fields = new FormData(e.currentTarget)
    const appPostPaths = String(fields.get('appPostPaths') || '').split(/[,\s]+/).filter(Boolean)
    let forms: unknown
    try {
      forms = await readForms(fields)
      if (previous?.formPlan && !forms) throw new Error('Attach the original form file for this local app.')
    } catch (error) {
      setExpanded(true)
      setInvalid((error as Error).message)
      return
    }
    start({ url: link.href, name: name.trim(), access, forms, useSource: fields.has('useSource'), scope: {
      exploration: mode,
      ...appPostPaths.length && { appPostPaths },
      viewport: device, maxStates: Number(fields.get('maxStates')), maxDepth: Number(fields.get('maxDepth')),
      maxActions: Number(fields.get('maxActions')), waitMs: Number(fields.get('waitMs')), pathIntervalSeconds: Number(interval),
    } }, previous?.id)
  }
  const submitButton = <button className="primary large" disabled={pending || cooling} type="submit">
    {pending && <LoaderCircle className="spin" />}
    {signed ? 'Open sign-in' : previous ? 'Refresh map' : hosted ? 'Start mapping' : 'Map app'}{!pending && (previous && !signed ? <RefreshCw /> : <ArrowRight/>)}</button>
  const demoUrl = (updated: number) => example + (signed ? '?member=1' + (updated ? '&v=2' : '') : updated ? '?v=2' : '')
  return <form className={'setup' + (compact ? '' : ' composer')} onSubmit={submit} onInvalid={() => setExpanded(true)}>
    {previous && <p className="sub">Revisit the app in a fresh browser. Your current map stays in history so you can compare the two versions.</p>}
    {hosted && <label className="field">Project name
      <input type="text" placeholder="Use the site address" value={name} onChange={e => setName(e.target.value)} maxLength={80}/>
    </label>}
    {isExample && <div className="revision">
      <p>Try an update to Orbit</p>
      <div className="toggle">{['Original', 'With Schedule'].map((label, i) =>
        <button type="button" key={label} aria-pressed={url === demoUrl(i)}
          onClick={() => setUrl(demoUrl(i))}>{label}</button>)}</div>
    </div>}
    <div className="access">
      {!previous?.authenticated && <div role="group" aria-label="Mapping mode" className="toggle">
        <button type="button" aria-pressed={access === 'automatic'} onClick={() => setAccess('automatic')}><Globe/>Public</button>
        <button type="button" aria-pressed={access === 'guided'} onClick={() => setAccess('guided')}><MousePointer2/>Guided</button>
        {!hosted && <button type="button" aria-pressed={signed} onClick={() => setAccess('signed-in')}><LockKeyhole/>Sign in first</button>}
      </div>}
      {access !== 'automatic' && <p className="fineprint">{signed
        ? 'Enter the URL you want to map after login. Sign in with a test account in a separate window, then choose which controls to try.'
        : 'Choose which controls Faunus can click on each new screen. You can ask for suggestions.'}
        {!hosted && !previous && <> <button type="button" className="demo-access" disabled={pending}
          onClick={() => startDemo(start, access)}>Try with Orbit <ArrowRight/></button></>}</p>}
    </div>
    <div className="address">
      <label className="field"><span className={compact ? '' : 'sr-only'}>Start URL</span>
        <span className="url-field"><Globe />
          <input required type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck="false" inputMode="url"
            placeholder={hosted ? 'https://example.com' : 'Enter a URL or localhost:3000'} value={url} onChange={e => { setUrl(e.target.value); setSpacing(undefined); setInvalid('') }} /></span>
      </label>
      {invalid && <p className="error-text" role="alert">{invalid}</p>}
      <div className="form-line">
        <div className="toggle">{(['desktop', 'mobile'] as const).map(type =>
          <button key={type} type="button" aria-pressed={device === type} onClick={() => setDevice(type)}>
            {type === 'desktop' ? <><Monitor />Desktop</> : <><Smartphone />Mobile</>}</button>)}</div>
        <button type="button" className="text-button options-toggle" title="Map options" aria-label="Options" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal />{access === 'automatic' ? scanNames[mode] : 'Options'}<ChevronDown className={expanded ? 'flip' : ''} /></button>
        {!compact && submitButton}
      </div>
    </div>
    <div className="options" hidden={!expanded}>
      {!hosted && <label className="field full">Map name<input type="text" placeholder="Use the site address" value={name}
        onChange={e => setName(e.target.value)} maxLength={80} /></label>}
      <div className="full scan-choice">
        <div className="form-line">
          <b>Exploration</b>
          <div className="toggle" role="group" aria-label="Exploration">
            {(['full', 'focused', 'all'] as const).filter(value => value !== 'full' || access === 'automatic').map(value =>
              <button key={value} type="button" aria-pressed={mode === value}
                onClick={() => setMode(value)}>{scanNames[value]}</button>)}
          </div>
        </div>
        <p className="fineprint">{background
          ? 'Runs in the background until there’s nothing left to explore within your limits or ' + hostedHours + ' hours of scanning have elapsed. Repeated actions are sampled.'
          : mode === 'full' ? 'Explore buttons, tabs and links. Sample repeated actions on similar pages. Each run can take up to 15 minutes.'
          : mode === 'focused' ? 'Prioritize new destinations, sample long option lists and set aside repeated navigation.'
          : 'Try eligible controls in page order, including repeated links and options. Scan limits still apply.'}</p>
      </div>
      {(['maxStates', 'maxDepth', 'maxActions', 'waitMs'] as const).map((key, i) =>
        <label key={key === 'waitMs' ? key : mode + key} className="field">{[background ? 'Total state limit' : mode === 'full' ? 'States per run' : 'State limit', 'Max clicks deep', 'Controls per state', 'Settle time (ms)'][i]}
          <input name={key} type="number" required min={bounds[key][0]} max={key === 'maxStates' ? maxStates : bounds[key][1]} defaultValue={key === 'maxStates' ? stateCount : key === 'waitMs' ? previous?.scope.waitMs ?? scope.waitMs : scope[key]}
            onInvalid={() => setExpanded(true)} /></label>)}
      <label className="field full">Seconds between paths
        <input type="number" name="pathIntervalSeconds" min={minimum} max={limits.pathIntervalSeconds[1]}
          value={interval} onChange={e => setSpacing(e.target.value)} required={!!link} onInvalid={() => setExpanded(true)}
          aria-describedby="pace-help"/></label>
      <p id="pace-help" className="fineprint full">{Number(interval) > 0
        ? 'One path at a time. Increase the gap if the site limits requests. Settle time only controls when Faunus reads the page.'
        : access !== 'automatic' ? 'Review mode opens one path at a time.' : 'Local apps can run three paths at once. Set a gap to run one at a time. Remote sites use at least 3 seconds.'}</p>
      {source && <label className="full source-switch"><input type="checkbox" name="useSource" defaultChecked={!!previous?.source}/>
        Read routes from the folder selected at startup</label>}
      {previous?.source && <p className="fineprint full">Without a fresh source scan, this refresh uses the previous list of routes.</p>}
      {!hosted && link && link.origin !== location.origin && <div className="form-file full" key={link.origin + access}>
        <label className="field">Allowed app POST paths · Optional
          <input name="appPostPaths" type="text" autoComplete="off" spellCheck="false" placeholder="/api/search, /api/list" aria-describedby="app-post-help"/>
        </label>
        <p className="fineprint" id="app-post-help">Only enter exact paths you trust for data reads on {link.host}. Requests can change data and repeat on scan, resume and replay. Omit query strings.</p>
        {previous?.scope.appPostPaths?.length && link.origin === new URL(previous.url).origin ?
          <p className="fineprint">To allow the same paths again, re-enter {previous.scope.appPostPaths.join(', ')}.</p> : null}
        {!signed && link.origin === 'https://github.com' && <p className="fineprint">Signed-out GitHub scans already allow file trees, branch metadata, commit badges, check statuses and file diffs.</p>}
      </div>}
      {!hosted && link && isLoopback(link) && !sample(link.href) && <FormFile key={link.origin} required={!!previous?.formPlan} url={link}/>}
    </div>
    {cooling && <p className="warning fineprint" role="status">HTTP 429 · Wait until {new Date(retryAt).toLocaleString()} before trying this site again.</p>}
    {error && !invalid && <p className="error-text" role="alert">{error}</p>}
    {!expanded && mode === 'full' && <p className="fineprint scan-summary">
      {hosted ? 'Runs in the background for up to ' + hostedHours + ' hours or ' + stateCount + ' states.' : 'Full scan explores links and controls, sampling repeated actions.'} <button type="button" onClick={() => setExpanded(true)}>Change limits</button>
    </p>}
    {compact && submitButton}
    <p className="fineprint caution"><ShieldCheck/>{hosted ? 'Use a public site you’re allowed to test. Clicks can change data. Screenshots and URLs are saved in your private workspace.' : signed ? 'For this run only. Screenshots, labels and URLs are saved locally.' : 'Use a test app you control. Clicks can change data.'}</p>
    {!hosted && compact && !previous && access === 'automatic' && <button type="button" disabled={pending} className="example-link" onClick={() => startDemo(start)}>
      Explore the Orbit example <ArrowRight /></button>}
  </form>
}

function startDemo(start: Start, access: Access = 'automatic') {
  const signed = access === 'signed-in'
  start({ name: signed ? 'Orbit · Member' : 'Orbit', url: example + (signed ? '?member=1' : ''), access, scope: { ...defaults, waitMs: 85 } })
}

const install = 'git clone https://github.com/vaibhav0806/faunus.git && cd faunus && npm ci && npm start'

export function LocalSetup({ close }: { close: () => void }) {
  const [result, setResult] = useState('')
  return <Modal title="Scan an app locally" close={close}>
    <div className="setup local-setup">
      <p className="sub">Faunus runs Chromium on your computer. Your maps and sign-in sessions stay there.</p>
      <div>
        <h3>Start Faunus in a terminal</h3>
        <p className="sub">Use Node.js 22.18 or newer. Already cloned the repo? Run <code>npm start</code> inside it.</p>
        <div className="install"><code>{install}</code>
          <button className="icon" aria-label="Copy setup command" title="Copy setup command" onClick={async () => {
            try { await navigator.clipboard.writeText(install); setResult('Copied') }
            catch { setResult('Select and copy the command above.') }
          }}>{result === 'Copied' ? <Check/> : <Copy/>}</button></div>
        {result && <small role="status">{result}</small>}
      </div>
      <div><h3>Open your local workspace</h3><p className="sub">When the terminal says Faunus is ready, open it and enter a test app URL.</p></div>
      <a className="primary large" href="http://127.0.0.1:4317/" target="_blank" rel="noreferrer">Open local workspace<ArrowUpRight/></a>
      <a className="text-button" href="https://github.com/vaibhav0806/faunus#run-locally" target="_blank" rel="noreferrer">Setup guide on GitHub<ArrowUpRight/></a>
    </div>
  </Modal>
}

export function Welcome({ start, pending, history, openMap, openFile, local, create }: {
  openFile: () => void; local: () => void; create: () => void
  start: Start; pending: boolean; history: Summary[]; openMap: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const projects = new Map<string, Summary[]>()
  for (const item of history) {
    if (!projects.has(item.project)) projects.set(item.project, [])
    projects.get(item.project)!.push(item)
  }
  const rows = [...projects.values()].filter(([map]) =>
    [map.name, map.url, map.viewport].join(' ').toLowerCase().includes(query.toLowerCase().trim()))
  return <main className="welcome">
    <section className="intro home-inner">
      <div className="launch">
        <h1>{hosted ? projects.size ? 'Your workspace' : 'Create your first project' : 'Map an app'}</h1>
        {hosted ? <>
          <p className="lead">{projects.size ? 'Open a project to replay a path or capture a new version.' : 'Start with a public URL. Faunus records the screens it reaches and the clicks between them.'}</p>
          <div className="open-actions">
            <button className="primary large" onClick={create} disabled={pending}>New project<ArrowRight/></button>
            <button className="secondary large" onClick={openFile} disabled={pending}><FolderOpen/>Import run</button>
          </div>
        </> : <>
          <p className="lead">Start with a test URL. Faunus records the screens it reaches and the clicks between them.</p>
          <Setup start={start} pending={pending}/>
        </>}
      </div>
      <aside className="help-rail">
        {hosted ? <>
          <h3>Testing a private app?</h3>
          <p>Use the local scanner for localhost, sign-in and form tests. Choose what to upload later.</p>
          <button className="text-button" onClick={local}>Scan locally<ArrowUpRight/></button>
        </> : <>
          <h3>Try a local scan</h3>
          <p>Explore a small project tracker, replay a path, then add a Schedule tab and compare the two versions.</p>
          <button className="text-button" disabled={pending} onClick={() => startDemo(start)}><Play/>Run local example</button>
        </>}
      </aside>
    </section>
    <section className="library home-inner">
      {history.length ? <>
        <div className="library-title">
          <h2>{hosted ? 'Projects' : 'Saved maps'} <span>{projects.size}</span></h2>
          <label className="url-field search"><Search/><input type="search" placeholder="Find a map" value={query}
            onChange={e => setQuery(e.target.value)} aria-label="Search saved maps"/></label>
        </div>
        <div className="recent-list">
          {rows.map(([map, ...other]) => <button key={map.project} className="recent" onClick={() => openMap(map.id)} disabled={pending}>
            <img src={preview(map.id)} loading="lazy" alt=""/>
            <span className="map-name"><strong>{map.authenticated && <LockKeyhole aria-label="Signed in"/>}{map.name}</strong><small title={map.url}>{map.imported && 'Imported · '}{map.resumable && 'Paused · '}{map.guided && 'Guided · '}{map.url}</small></span>
            {map.viewport && <span className="map-device">{map.viewport === 'mobile' ? <Smartphone/> : <Monitor/>}<span>{map.viewport}</span></span>}
            <span className="map-size">{map.count} {map.count === 1 ? 'state' : 'states'}</span>
            <span className="map-version"><History/>v{other.length + 1}</span>
            <time dateTime={map.createdAt}>{date(map.createdAt)}</time><ArrowUpRight/>
          </button>)}
          {!rows.length && <div className="waiting"><p>No saved maps match “{query}”.</p>
            <button className="secondary" onClick={() => setQuery('')}>Clear search</button></div>}
        </div>
      </> : <div className="example">
        <div>
          <h2>{hosted ? 'Projects' : 'Saved maps'}</h2>
          <p className="sub">{hosted ? 'Your first saved run will appear here. Refresh it to compare versions.' : 'Your scans and earlier versions will appear here.'}</p>
        </div>
        {!hosted && <a className="secondary" href="https://faunus.0xvaibhav.com/workspace/" target="_blank" rel="noreferrer">Open web workspace<ArrowUpRight/></a>}
      </div>}
    </section>
  </main>
}

export function Guide({ close }: { close: () => void }) {
  return <Modal title="How Faunus works"  close={close}>
    <div className="guide">
      <section><ScanLine/><div><h3>Start with a test URL</h3><p>Full scan follows links on the same origin and compares each rendered page. It can skip a repeated action after two similar pages give the same result. Quick scan samples fewer controls. All controls follows page order within your limits.</p></div></section>
      <section><History/><div><h3>Continue a full scan</h3><p>{hosted
        ? 'Close this tab at any time. Faunus saves progress and retries temporary delays automatically. Pause lets you resume later from Coverage. Stop ends the scan and keeps its captures.'
        : 'Pause a public scan and resume from Map details. Faunus checks the start page again before continuing. A refresh creates a new version. Scans with form files or sign-in need a fresh start.'}</p></div></section>
      {hosted ? <section><LockKeyhole/><div><h3>Keep your runs private</h3><p>Your GitHub login only opens Faunus. Hosted scans start signed out. To test a login or a private app, scan locally and use Import run to save an export with screenshots. Imported runs support review and comparison only.</p></div></section> :
      <section><LockKeyhole/><div><h3>Map a signed-in app</h3><p>Choose Sign in first and enter a stable app URL. Sign in directly in the browser that opens. Return here and enter a heading visible only on the signed-in start page. Each replay or refresh needs a fresh sign-in.</p></div></section>}
      <section><MousePointer2/><div><h3>Choose your clicks</h3><p>Guided runs pause at each new view. Select controls to explore, skip a view or finish with the map so far. Faunus can revisit an approved path to reach its next step.</p></div></section>
      <section><MapIcon/><div><h3>Find a state</h3><p>Each card is a distinct view. Press / to search by state, address or control. Use Find a journey to match words across the steps in a saved path. Open Map details to see which paths stopped and why.</p></div></section>
      <section><MousePointer2/><div><h3>Replay a path</h3><p>Select a card and move through its steps in the bottom strip. Choose another route under “Other ways here”. Replay follows the clicks up to the selected step and compares observed content and controls.</p></div></section>
      <section><RefreshCw/><div><h3>Compare versions</h3><p>Refresh map saves a new version. In Compare, pick an earlier version and click a blue outline to zoom in on a visual difference. “Not seen” means the scan didn’t reach that view. It may still exist.</p></div></section>
      <section><Share2/><div><h3>Share a review</h3><p>Choose Share path or Share comparison. Add a note and copy the text or download a file with screenshots. It opens offline. Check for private information before sharing.</p></div></section>
      {!hosted && <section><SlidersHorizontal/><div><h3>Test local forms and routes</h3><p>For a localhost app, add a JSON file in Options to test a named GET form. Start the viewer with <code>npm run serve -- --source ./app</code> to compare visited paths with source routes. Point it at the project root.</p></div></section>}
      <p className="fineprint">Use disposable test data. The viewer blocks unconfigured submissions. Clicks, scripts and allowed app POSTs can change data. URLs, labels and screenshots are stored locally.</p>
    </div>
  </Modal>
}
