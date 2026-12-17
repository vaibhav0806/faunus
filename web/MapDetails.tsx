import { useEffect, useState } from 'react'
import { ArrowRight, ChevronDown, Clock3, Play } from 'lucide-react'
import { linkParameterChanges } from '../src/compare.ts'
import { controlLabel, countMap, describeAmbiguity, groupReasons, hostedHours, hostedStates, interactionCoverage, needsCli, pageDifferences, pathInventory, pathLabels, routeCoverage, sharedNavigation, stoppedAt, suggestedInterval, titleOf, type Job, type ReasonGroup, type Snapshot } from '../src/model.ts'
import { date, hosted, Modal, route, shot } from './shared.tsx'

function explain(reason: string, map: Snapshot, before?: Snapshot) {
  if (reason.startsWith('The start page returned HTTP 429')) return [
    'Start page rate limited · HTTP 429',
    'The site refused to reopen the start page. These paths stopped before any click.',
  ]
  if (reason.includes('HTTP 429') && map.rateLimit) return [
    map.rateLimit.source + ' rate limited · HTTP 429',
    'The site returned “Too Many Requests” along this path. Faunus stopped before saving that view.',
  ]
  if (reason.startsWith('The destination page returned HTTP')) return [
    reason, 'The browser received an error page. This path does not count as reaching its destination.',
  ]
  if (reason === 'Navigation switched from HTTPS to HTTP.') return [
    'Link switched to HTTP', 'The browser started on HTTPS and landed on HTTP. Faunus stopped before capturing the page because the connection was no longer secure.',
  ]
  if (reason === 'Navigation left the starting origin.') return [
    'Page outside the scan', 'The protocol, hostname or port changed during navigation. Faunus only captures pages that match the starting address on all three.',
  ]
  if (reason.startsWith('The starting view changed while exploring this path.')) {
    const details = reason.split('this path. ')[1]
    const difference = before && map.states.length === 1 && before.states.length === 1 &&
      linkParameterChanges(before.states[0].actions, map.states[0].actions)
    if (details?.startsWith('URL parameters · ')) return [
      'Links changed between visits',
      'The URL parameters ' + details.slice('URL parameters · '.length) + ' Faunus stopped before clicking because the link targets no longer matched.',
    ]
    const evidence = details && !details.startsWith('Increase the settle time') ? details :
      difference ? 'Between saved versions, the URL parameters ' + difference + '. Individual retries weren’t saved.' : ''
    return ['View changed before a click',
      'Faunus reopened the page and found a different view. It stopped to avoid clicking the wrong control. ' + evidence]
  }
  if (reason.includes('There is no document body')) return [
    'No page body to read', 'The browser had no document body when Faunus tried to inspect the page. The exact cause wasn’t recorded.',
  ]
  if (reason === 'Earlier step unavailable') return ['Paths deferred after an earlier step changed',
    'Faunus could no longer repeat a click on the way here. It left dependent controls untested and moved to other paths.']
  if (reason.startsWith('Could not find “')) return [reason,
    'This control was present in the saved view. It no longer matched when Faunus retraced the path. This can happen on a changing feed.']
  if (reason === 'Control limit') return ['Control limit · ' + map.scope.maxActions + ' per state',
    'These controls were beyond the limit for their state. The same control can appear in several states.']
  if (reason === 'Scan time budget') return ['Time budget reached', 'Faunus spent ' + hostedHours + ' hours scanning. Queue and retry delays are excluded.']
  if (reason === 'Workspace storage limit') return [reason, 'Delete an older map to free up space, then resume this scan.']
  if (reason === 'Stopped') return ['Scan stopped', 'You ended this scan before Faunus tried these controls.']
  if (reason === 'State limit') return ['State limit · ' + map.scope.maxStates + (map.scope.maxStates === 1 ? ' state' : ' states'),
    'The map reached its state limit before Faunus could record the results of these controls.']
  if (reason === 'Start page rate limit') return ['Stopped after HTTP 429',
    'The site rate limited the start page, so Faunus did not start the remaining paths.']
  if (reason === 'Site rate limit') return ['Stopped after HTTP 429',
    'Faunus left these paths untried after the site asked it to slow down.']
  if (reason === 'Site verification check') return ['Stopped for browser verification',
    'The site asked the browser to complete a check. Faunus left the remaining paths untested.']
  if (reason === 'Depth limit') return ['Click depth limit', 'These states were already ' + map.scope.maxDepth + ' clicks from the start.']
  if (reason === 'Page inspection limit') return [reason, 'Faunus records up to 200 controls per view. Links beyond this limit are excluded from the known path count.']
  if (reason === 'Repeated navigation') return [reason, 'The same navigation link reached its destination elsewhere. These copies were not clicked.']
  if (reason === 'Repeated link') return [reason, 'A link with the same label and destination already reached that address. These copies were set aside.']
  if (reason === 'Link behind a menu') return [reason, 'The same link already reached its destination before the menu opened. Faunus left the copy behind the menu untested.']
  if (reason === 'Similar pages') return [reason, 'The same action produced matching results on two similar pages. Faunus left the other copies untested. Inspect a control to see both examples.']
  if (reason === 'Reordered filters') return [reason, 'Faunus opened both addresses. The filters were in a different order, but the content and controls matched. Faunus tried this action on one ordering.']
  if (reason === 'Repeated choice') return [reason, 'This choice was already selected on a matching form. Other combinations may behave differently.']
  if (reason === 'Paused' || reason === 'Interrupted' || reason === 'Pending exploration') return ['Waiting to be explored', 'These controls are still in the queue.']
  if (reason === 'Exploration limit' || reason === 'Time limit') return [reason, 'The run stopped before these controls could be tried.']
  if (reason === 'Large option list') return [reason, 'Quick scans plan one choice per list with six or more eligible options. Other choices remain untested.']
  if (reason === 'End of local POST case') return [reason, 'Automatic exploration ends after a write to avoid sending it again.']
  if (reason === 'Not selected during review') return [reason, 'Only selected controls were explored. Start a new guided scan to choose different paths.']
  if (reason === 'Ambiguous form button') return [reason, 'Several form buttons matched this test. Use a unique submit label.']
  return [reason]
}

export function StartPage({ map, before, inspect, details }: {
  map: Snapshot; before?: Snapshot; inspect: () => void; details: () => void
}) {
  const state = map.states[0]
  const counts = countMap(map)
  const issue = groupReasons(map, 'failed')[0] || groupReasons(map, 'ambiguous')[0] || groupReasons(map, 'limited')[0]
  const [reason, description] = issue ? explain(issue.reason, map, before) :
    counts.unchanged ? ['No visible change', 'The clicks Faunus tried left the same view on screen.'] :
    map.guided && state.actions.some(a => a.outcome.kind === 'skipped' && a.outcome.reason === 'Not selected during review')
      ? ['No paths selected', 'You saved the start page. Refresh this map to choose more controls.'] :
    counts.skipped ? ['All controls were skipped', 'Open the report to see which actions Faunus left alone and why.'] :
    ['No controls found', 'Faunus didn’t find any visible links, buttons or other recognizable controls on this page.']
  return <div className="single-state">
    <div>
      <button className="single-shot" onClick={inspect} aria-label={'Inspect ' + titleOf(state)}>
        <img className={map.scope.viewport} src={shot(map, state)} alt=""/>
        <span className="node-caption"><span className="sid">{state.id.toUpperCase()}</span><strong>{titleOf(state)}</strong><ArrowRight/></span>
      </button>
      <section>
        <h2>Only the start page was captured</h2>
        <h3>{reason}</h3>
        {description && <p className="sub">{description}</p>}
        <div className="form-line">
          <button className="secondary" onClick={details}>View report <ArrowRight/></button>
          <button className="text-button" onClick={inspect}>Inspect state</button>
        </div>
      </section>
    </div>
  </div>
}

function RepeatedControl({ map, detail, inspect }: {
  map: Snapshot; detail: ReturnType<typeof describeAmbiguity>; inspect: (id: string) => void
}) {
  const { label, direct, later, paths, reached } = detail
  return <details className="cause">
    <summary>
      <span className="cause-count">{paths.length}</span>
      <span><b>{label}</b>{' '}
        {reached && <span className="reached">Reached on another path</span>}
        {direct + later === paths.length && <small>{[
          direct && (direct === 1 ? '1 path to this control' : direct + ' paths to this control'),
          later && (later === 1 ? '1 later control left untested' : later + ' later controls left untested'),
        ].filter(Boolean).join(' · ')}</small>}
      </span><ChevronDown/>
    </summary>
    <div className="cause-list">
      {reached && <button onClick={() => inspect(reached.id)}>
        <span><b>View mapped destination · {new URL(reached.url).pathname}</b>
          <span>{pathLabels(map, reached).join(' → ')}</span></span><ArrowRight/>
      </button>}
      {paths.map(({ state, target, stop }, i) => <button key={i} onClick={() => inspect(state.id)}>
        <span><b>{[...pathLabels(map, state), controlLabel(state, target)].join(' → ')}</b>
          <span>{stop ? 'Stopped before clicking “' + label + '”.' : 'More than one step had this label.'}
            {stop && stop !== target && ' “' + target.name + '” went untested on this path.'}</span>
        </span><ArrowRight/>
      </button>)}
    </div>
  </details>
}

function Cause({ group, map, before, inspect, failed }: {
  group: ReasonGroup; map: Snapshot; before?: Snapshot; inspect: (id: string) => void; failed?: boolean
}) {
  const { reason, affected, count } = group
  const [heading, detail] = explain(reason, map, before)
  return <details className="cause" open={failed && affected.size === 1 && count <= 12}>
    <summary>
      <span className="cause-count">{count}</span>
      <span><b>{heading}</b>{detail && <small>{detail}</small>}
        {affected.size > 1 && <span className="cause-more">Affected controls in {affected.size} states</span>}
      </span><ChevronDown/>
    </summary>
    <div className="cause-list">
      {[...affected].map(([state, actions]) => {
        const path = pathLabels(map, state).join(' → ') || 'Start page'
        const stop = actions.length && stoppedAt(map, state, actions[0])
        return <button key={state.id} onClick={() => inspect(state.id)} title="Inspect this state">
          <span><b>{state.id.toUpperCase()} · {path}</b>
            {!!stop && stop !== actions[0] && <span>Earlier step · {stop.name}<br/></span>}
            <span>{actions.length ? actions.map(a => controlLabel(state, a)).join(' · ') : state.omitted + ' additional controls'}</span>
          </span><ArrowRight/>
        </button>
      })}
    </div>
  </details>
}

function Coverage({ map, browse }: { map: Snapshot; browse: (id: string) => void }) {
  const { links, controls, depth, views, actions, examples } = interactionCoverage(map)
  if (!map.states.length) return null
  const roles: Record<string, string> = { menuitem: 'menu item', menuitemradio: 'menu choice', menuitemcheckbox: 'menu checkbox' }
  const types = [...actions].map(([role, count]) => {
    const label = roles[role] || role
    return count + ' ' + label + (count === 1 ? '' : label.endsWith('box') || label.endsWith('switch') ? 'es' : 's')
  })
  return <section className="path-report source-report">
    <h3>What Faunus explored</h3>
    <dl className="journey-totals">
      <div><dt>Link clicks</dt><dd>{links}</dd></div>
      <div><dt>Other interactions</dt><dd>{controls}</dd></div>
      <div><dt>Longest path</dt><dd>{depth} {depth === 1 ? 'step' : 'steps'}</dd></div>
    </dl>
    <p>{[...views].map(([kind, count]) => count + ' ' + kind.toLowerCase() + (count === 1 ? '' : 's')).join(' · ')}.
      {' '}Click counts include actions with no visible change. Stopped attempts are separate.</p>
    {!!examples.length && <details className="cause exceptions">
      <summary><span className="cause-count">{examples.length}</span>
        <span><b>Views discovered through controls</b>
          <small>Controls tried · {types.join(' · ')}</small>
        </span><ChevronDown/></summary>
      <div className="cause-list">{examples.map(({ from, action, to }) =>
        <button key={to.id} onClick={() => browse(to.id)}>
          <span><b>{controlLabel(from, action)}</b>{titleOf(from)} → {titleOf(to)}</span>
          <small>{to.id.toUpperCase()} · {to.kind}</small><ArrowRight/>
        </button>)}</div>
    </details>}
  </section>
}

function Addresses({ map, browse }: { map: Snapshot; browse: (id: string) => void }) {
  const [filter, setFilter] = useState('')
  const { visited, total, missing } = pathInventory(map)
  const shown = missing.filter(p => p.path.toLowerCase().includes(filter.trim().toLowerCase()))
  const related = map.states.filter(s => s.similarTo)
  const menus = sharedNavigation(map)
  const differences = pageDifferences(map)
  if (!total) return null
  return <section className="path-report source-report">
    <h3>{visited} of {total} known {total === 1 ? 'path' : 'paths'} visited</h3>
    <progress aria-label="Known paths visited" max={total} value={visited}/>
    <p>Each address counts once, even when several controls lead there. This covers eligible links found so far and captured views.</p>
    {!!differences.length && <details className="cause exceptions" open={differences.length <= 3}>
      <summary><span className="cause-count">{differences.length}</span><span><b>Differences within a section</b>
        <small>Compared with the most common layout in each section.</small></span><ChevronDown/></summary>
      <div className="cause-list">
        {differences.map(({ state, count, detail, reference }) => <button key={state.id} onClick={() => browse(state.id)}>
          <span><b>{detail}</b>{route(state.url)}
            <span>Compared with {count} pages like {reference.id.toUpperCase()}</span></span>
          <small>View {state.id.toUpperCase()}</small><ArrowRight/>
        </button>)}
      </div>
    </details>}
    {!!missing.length && <details className="cause">
      <summary><span className="cause-count">{missing.length}</span><span><b>Paths without a capture</b>
        <small>Choose a path to inspect the page that linked to it.</small></span><ChevronDown/></summary>
      {missing.length > 8 && <input className="path-filter" type="search" aria-label="Filter paths" placeholder="Filter paths"
        value={filter} onChange={e => setFilter(e.target.value)}/>}
      <div className="cause-list">
        {!shown.length && <p className="fineprint">No matching paths.</p>}
        {shown.map(item => <button key={item.path} onClick={() => browse(item.from.id)}>
          <span><b>{item.path}</b>{item.reason}</span><small>From {item.from.id.toUpperCase()}</small><ArrowRight/>
        </button>)}
      </div>
    </details>}
    {menus.map(({ labels, pages }) => <details className="cause" key={pages[0].id}>
      <summary><span className="cause-count">{pages.length}</span><span><b>Pages with shared navigation</b>
        <small>{labels.join(' · ')}</small></span><ChevronDown/></summary>
      <p>These pages have the same tabs. Their content and other actions can differ.</p>
      <div className="cause-list">
        {pages.map(state => <button key={state.id} onClick={() => browse(state.id)}>
          <span><b>{route(state.url)}</b>{titleOf(state)}</span>
          <small>View {state.id.toUpperCase()}</small><ArrowRight/>
        </button>)}
      </div>
    </details>)}
    {!!related.length && <details className="cause">
      <summary><span className="cause-count">{related.length}</span><span><b>Pages with a matching layout</b>
        <small>Each was opened separately. Matching controls can still behave differently.</small></span><ChevronDown/></summary>
      <div className="cause-list">
        {related.map(state => <button key={state.id} onClick={() => browse(state.id)}>
          <span><b>{route(state.url)}</b>{state.id.toUpperCase()} · {titleOf(state)}</span>
          <small>Like {state.similarTo!.toUpperCase()}</small><ArrowRight/>
        </button>)}
      </div>
    </details>}
  </section>
}

export function MapDetails({ map, before, close, browse, prepare, refresh, resume, busy, job }: {
  map: Snapshot; before?: Snapshot; close: () => void; browse: (state?: string) => void
  refresh: () => void; resume: () => void; busy: boolean; job?: Job
  prepare: (url: string) => void
}) {
  const counts = countMap(map)
  const mapping = job?.type === 'map'
  const ambiguous = groupReasons(map, 'ambiguous').map(group => describeAmbiguity(map, group))
  const separateLinks = ambiguous.every(group => group.navigationPair)
  const failures = groupReasons(map, 'failed')
  const limited = groupReasons(map, 'limited')
  const skipped = groupReasons(map, 'skipped')
  const grouped = groupReasons(map, 'grouped')
  const adjusted = map.states.filter(s => s.adjusted).length
  const routes = routeCoverage(map)
  const missing = routes.filter(r => !r.reached)
  const tests = map.formPlan?.cases || []
  const posts = map.traffic?.appPosts || []
  const sent = posts.reduce((n, row) => row.status === 'blocked' ? n : n + row.count, 0)
  const blocked = map.traffic?.blockedPosts || 0
  const preferences = posts.find(row => row.operation === 'GitHub clone preference' && row.status === 'blocked')?.count || 0
  const canRefresh = !map.imported && !busy && !needsCli(map)
  const rateLimited = map.rateLimit || failures.some(g => g.reason.includes('HTTP 429'))
  const pace = map.scope.pathIntervalSeconds
  const [now, setNow] = useState(Date.now)
  const cooling = (map.rateLimit?.retryAt ?? 0) > now
  useEffect(() => {
    if (!cooling || !map.resumable) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [cooling, map.resumable])
  return <Modal title="Map details" close={close}>
    <div className="info">
      <p className="break">{map.url}</p>
      <p className="status-line"><Clock3/>{date(map.createdAt)} · {map.scope.viewport} · {mapping ? 'In progress' : (map.durationMs / 1000).toFixed(1) + 's'}</p>
      {hosted && mapping && map.scope.exploration === 'full' && <section className="resume-scan">
        <h3>{job.phase === 'scanning' ? 'Scanning in the background' : job.message}</h3>
        {job.retryAt && <p>Faunus will retry automatically after {new Date(job.retryAt).toLocaleString()}.</p>}
        <p>You can close this tab. Pause saves your place for later. Stop ends the scan and keeps your captures.</p>
      </section>}
      {map.resumable && !mapping && !map.imported && <section className="resume-scan">
        <h3>{map.stopReason === 'Paused' ? 'Scan paused' : map.stopReason === 'Interrupted' ? 'Progress recovered' : 'Paused · ' + map.stopReason}</h3>
        {hosted && !map.background && <p>Resume once to continue this map in the background, up to {hostedStates} states or {hostedHours} hours of scanning in total.</p>}
        <p>Faunus checks saved views as it retraces each path. If a view has changed, refresh to start a separate version.</p>
        <button className="primary" disabled={busy || cooling} onClick={resume}><Play/>
          {cooling ? 'Resume after ' + new Date(map.rateLimit!.retryAt).toLocaleTimeString() : 'Resume scan'}</button>
      </section>}
      {!mapping && map.background && !map.resumable && map.stopReason && <section className="rate-notice">
        <h3>{map.stopReason === 'State limit' ? 'State limit reached' : map.stopReason === 'Scan time budget' ? 'Time budget reached' :
          map.stopReason === 'Stopped' ? 'Scan stopped' : map.stopReason}</h3>
        <p>Faunus kept the captured states. Some paths remain unexplored.</p>
      </section>}
      <Coverage map={map} browse={browse}/>
      <Addresses map={map} browse={browse}/>
      {(map.guided || map.authenticated) && <section>
        <h3>{map.authenticated ? 'Signed-in map' : 'Guided map'}</h3>
        <p>{map.guided && 'Faunus followed only the controls selected during this scan. The duration excludes time spent choosing controls. '}
          {map.authenticated && !mapping && !hosted && (needsCli(map) ? 'Use the original CLI options with a fresh test session to refresh or replay.'
            : 'This run’s session has ended. Sign in with the same test account to refresh or replay.')}</p>
      </section>}
      {!!(sent || blocked || map.scope.appPostPaths?.length) && <section>
        <h3>App POST requests · {sent} sent · {blocked} blocked</h3>
        {!!posts.length && <dl>{posts.map(({ operation, count, status }) =>
          <div key={operation + ':' + status}>
            <dt className="break">{operation}</dt>
            <dd>{count} × {status === 'blocked' ? 'Blocked' : status ? 'HTTP ' + status + (status >= 300 && status < 400 ? ' · Redirect stopped' : '') : 'No response'}</dd>
          </div>)}</dl>}
        {posts.some(row => row.status === 0) && <p>Some requests ended without a response. Check the screenshots for missing data.</p>}
        {!!preferences && <p>Faunus blocked GitHub’s request to remember the clone method. The displayed command can still change.</p>}
        {blocked > preferences && <p>{!posts.length ? 'This scan saved only a blocked count. A fresh scan shows request categories and response codes.' :
          'Faunus blocked requests outside the allowed reads. Some views may be missing data. A blocked request doesn’t establish an app error.'}</p>}
        {!!map.scope.appPostPaths?.length && <p className="break">Resume and replay can send POSTs again to {map.scope.appPostPaths.join(', ')}.</p>}
        {!!blocked && canRefresh && !rateLimited && <button className="text-button" onClick={refresh}>Review allowed paths <ArrowRight/></button>}
      </section>}
      {rateLimited && !mapping && <section className="rate-notice">
        <h3>Too many requests · HTTP 429</h3>
        <p>{map.rateLimit && (map.rateLimit.serverDirected ? 'The site requested a pause until ' : 'Faunus set a one-minute pause until ') +
          new Date(map.rateLimit.retryAt).toLocaleString() + '. '}
          The next refresh will start one path at a time, at least {suggestedInterval(new URL(map.url), map)} seconds apart.</p>
        {canRefresh && <button className="text-button" onClick={refresh}>Review scan settings <ArrowRight/></button>}
      </section>}
      {!!ambiguous.length && <section className="ambiguous">
        <h3>{counts.ambiguous} {counts.ambiguous === 1 ? 'path' : 'paths'} stopped before a click</h3>
        <p>{separateLinks
          ? 'Each link appeared twice, once in navigation and once elsewhere. When the page content changed, Faunus couldn’t tell the copies apart. New scans use the link’s location to choose between them.'
          : 'The page changed between visits. Faunus found multiple matches for the same click and stopped to avoid picking the wrong one. These paths remain untested.'}</p>
        {ambiguous.map(detail => <RepeatedControl key={detail.label} detail={detail} map={map} inspect={browse}/>)}
      </section>}
      {!!failures.length && <section className="issues">
        <h3>{counts.failed} {counts.failed === 1 ? 'mapping attempt' : 'mapping attempts'} stopped</h3>
        <p>A path can stop before the intended control. A stopped attempt leaves the result unknown.</p>
        {failures.map(group => <Cause key={group.reason} group={group} map={map} before={before}
          inspect={browse} failed/>)}
      </section>}
      {map.source && <section className="source-report">
        <h3>{routes.length ? (routes.length - missing.length) + ' of ' + routes.length + ' source routes matched' : 'No source routes found'}</h3>
        <p>Matches use visited URL paths. A match alone can’t confirm which component rendered.
          {map.source.reused && ' This scan reused an earlier route list.'}
          {map.source.truncated && ' The source scan reached a file or size limit.'}</p>
        {[[false, 'Not seen'], [true, 'Matched URLs']].map(([hit, title]) => {
          const list = routes.filter(r => !!r.reached === hit)
          return list.length ? <details key={String(title)} className="cause" open={!hit && list.length <= 5}>
            <summary><span className="cause-count">{list.length}</span><b>{title}</b><ChevronDown/></summary>
            <div className="cause-list">{list.map(({ path, file, reached }) => {
              const concrete = !/[:*+]/.test(path)
              const canOpen = !!reached || concrete && canRefresh
              return <button key={path} disabled={!canOpen} onClick={() => reached ? browse(reached.id) : prepare(new URL(path, map.url).href)}>
                <span><b>{path}</b>{file}</span>
                <small>{reached ? 'Inspect ' + reached.id.toUpperCase() : !concrete ? 'Needs a value' : canOpen ? 'New map' : 'Not visited'}</small>
                {canOpen && <ArrowRight/>}
              </button>
            })}</div>
          </details> : null
        })}
      </section>}
      {!!tests.length && <section>
        <h3>Local form tests</h3>
        <p>Each case uses a named form and disposable inputs. A recorded result still needs review.</p>
        <div className="form-results">{tests.map(test => {
          const sampled = map.states.flatMap(s => s.actions).filter(a => a.formCase === test.name)
          const outcome = sampled.find(a => a.outcome.kind === 'state')?.outcome || sampled[0]?.outcome
          return <div key={test.name}><b>{test.method} · {test.name}</b>
            {outcome?.kind === 'state' ? <button className="text-button" onClick={() => browse(outcome.to)}>Inspect {outcome.to.toUpperCase()} <ArrowRight/></button> :
              <small>{outcome?.reason || 'No matching submit button found'}</small>}</div>
        })}</div>
        {needsCli(map) && <p>Refresh and replay require the original CLI options. Replaying a POST sends it again.</p>}
      </section>}
      {!!limited.length && <section>
        <h3>{counts.limited} {mapping ? 'pending or limited controls' : 'unexplored controls'}</h3>
        <p>Counts include each appearance of a control across states.</p>
        {limited.map(group => <Cause key={group.reason} group={group} map={map} inspect={browse}/>)}
      </section>}
      {!!grouped.length && <section>
        <h3>{counts.grouped} grouped controls</h3>
        <p>These controls were set aside without recording a transition. Choose All controls to try them within your limits.</p>
        {grouped.map(group => <Cause key={group.reason} group={group} map={map} inspect={browse}/>)}
      </section>}
      {!!skipped.length && <details className="skip-list">
        <summary>{counts.skipped} skipped by design <ChevronDown/></summary>
        {skipped.map(group => <Cause key={group.reason} group={group} map={map} inspect={browse}/>)}
      </details>}
      <dl>{Object.entries({ 'Distinct states': map.states.length, 'Transitions': counts.transitions, 'No visible change': counts.unchanged,
        ...map.traffic && { 'Start page visits': map.traffic.starts, 'Requests sent to this site': map.traffic.requests,
          'Static files reused': map.traffic.reused },
        ...!!map.traffic?.continued && { 'Steps continued without reopening': map.traffic.continued },
        ...!!adjusted && { 'Views matched despite changing controls': adjusted },
        'Network requests blocked by Faunus': map.requestsBlocked }).map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {!!map.requestsBlocked && <p className="sub">Blocked requests are counted separately. One page can make several requests, including background traffic.</p>}
      <p className="sub">Up to {map.scope.maxStates} states{map.background ? ' or ' + hostedHours + ' hours of scanning' : map.scope.exploration === 'full' && ' per run'}, {map.scope.maxDepth} clicks deep, {map.scope.maxActions} controls per state. Minimum wait of {map.scope.waitMs} ms after each step.</p>
      {map.traffic && <p className="sub">{pace ? 'One path at a time, with at least ' + pace + (pace === 1 ? ' second' : ' seconds') + ' between starts.' : map.guided || map.authenticated ? 'One path at a time.' : 'Up to three local paths at once.'}</p>}
      {!map.background && map.stopReason && !map.resumable && map.stopReason !== 'Finished during review' && <p className="warning">{map.stopReason} reached. Some paths haven’t been explored.</p>}
      {!!(counts.limited || counts.grouped) && canRefresh && !rateLimited &&
        <button className="primary" onClick={refresh}>Review scan settings</button>}
      <button className="secondary" onClick={() => browse()}>Browse states <ArrowRight/></button>
    </div>
  </Modal>
}
