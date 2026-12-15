import { useState } from 'react'
import { download, imageData } from './archive.ts'
import { Check, Copy, Download, FileJson, LoaderCircle } from 'lucide-react'
import { controlLabel, pathLabels, titleOf, type Screen, type Snapshot } from '../src/model.ts'
import { frames, Modal, sample, shot } from './shared.tsx'
import type { Difference } from './Evidence.tsx'

function reviewSteps(map: Snapshot, state: Screen) {
  const labels = pathLabels(map, state)
  return frames(map, state).map((screen, i, all) => {
    let action = 'Open start page'
    if (i) {
      const from = all[i - 1]
      const label = labels[i - 1]
      const copies = from.actions.filter(a => controlLabel(from, a) === label)
      const index = copies.indexOf(from.actions[state.path[i - 1].index])
      const test = from.actions[state.path[i - 1].index].formCase
      action = test ? 'Run local form test “' + test + '” with the original test file' :
        'Click “' + label + '”' + (copies.length > 1 ? ' (' + (index + 1) + ' of ' + copies.length + ')' : '')
    }
    const url = new URL(i ? screen.url : map.url)
    const options = new URLSearchParams()
    if (sample(url.href) && url.searchParams.get('member') === '1') options.set('member', '1')
    if (sample(url.href) && url.searchParams.get('v') === '2') options.set('v', '2')
    const location = url.origin + url.pathname + (options.size ? '?' + options : '')
    return { image: shot(map, screen), action, result: screen.id.toUpperCase() + ' · ' + titleOf(screen), location }
  })
}

function comparisonStep(map: Snapshot, screen: Screen, action: string) {
  const path = reviewSteps(map, screen)
  const last = path.at(-1)!
  const location = [path[0].location, ...path.slice(1).map(step => step.action)].join(' → ')
  return { ...last, action, location }
}

function urlNote(map: Snapshot, before?: Snapshot) {
  return [map, before].some(m => m && sample(m.url) && (new URL(m.url).searchParams.get('v') === '2' || m.authenticated))
    ? 'Orbit’s version and test mode are preserved. Other queries and fragments are omitted.'
    : 'URL queries and fragments are omitted.'
}

type Review = {
  name: string; heading: string; subject: string; summary: string; findings: string; note: string
  urlNote: string; steps: ReturnType<typeof reviewSteps>
}

async function saveReview({ name, heading, subject, summary, findings, note, urlNote, steps }: Review) {
  const page = document.implementation.createHTMLDocument(subject)
  function add(parent: HTMLElement, tag: string, text: string) {
    const node = page.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  page.head.insertAdjacentHTML('afterbegin', `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`)
  add(page.head, 'style', `
    body { font: 16px/1.5 system-ui,sans-serif; max-width: 960px; margin: 0 auto; padding: 4vw 5vw; color: #191d22; overflow-wrap: anywhere }
    b { color: #204fdf; font-size: 14px } h1, h2 { margin: .3em 0; line-height: 1.2; letter-spacing: -.035em }
    h1 { font-size: clamp(26px,4vw,40px) } h2 { font-size: 21px }
    small, p, blockquote { white-space: pre-wrap } small { color: #565e64; display: block }
    blockquote { padding: 16px; background: #eaf0ff; border-left: 3px solid #204fdf; margin: 18px 0 }
    section { border-top: 1px solid #dddfdd; margin-top: 28px; padding-top: 20px; break-inside: avoid }
    img { display: block; max-width: 100%; box-sizing: border-box; max-height: 85vh; margin: 14px auto 0; border: 1px solid #dddfdd; border-radius: 6px }
    label { display: none }
    @media screen and (min-width: 900px) {
      body:has(label) { max-width: 1600px }
      label { display: flex; align-items: center; gap: 6px; color: #204fdf; font-size: 14px; cursor: pointer; margin-top: 20px }
      input { margin: 0; accent-color: #204fdf }
      body:has(input:checked) main { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 24px }
      body:has(input:checked) section { grid-row: span 4; display: grid; grid-template-rows: subgrid; gap: 0; align-items: start }
    }
    @media print { img { max-height: 68vh } }`)
  add(page.body, 'b', 'Faunus / ' + heading)
  add(page.body, 'h1', subject)
  add(page.body, 'small', summary)
  if (findings) add(page.body, 'p', findings)
  if (note) add(page.body, 'blockquote', note)
  add(page.body, 'small', 'Saved screenshots. ' + urlNote)
  if (findings && steps.length === 2) {
    const label = add(page.body, 'label', 'Side by side')
    const toggle = page.createElement('input')
    toggle.type = 'checkbox'
    toggle.defaultChecked = true
    label.prepend(toggle)
  }
  const main = add(page.body, 'main', '')
  const images = await Promise.all(steps.map(item => imageData(item.image)))
  steps.forEach((item, i) => {
    const section = add(main, 'section', '')
    add(section, 'b', item.action)
    add(section, 'h2', item.result)
    add(section, 'small', item.location)
    const img = page.createElement('img')
    img.alt = item.result
    img.src = images[i]
    section.append(img)
  })
  const file = new Blob(['<!doctype html>', page.documentElement.outerHTML], { type: 'text/html;charset=utf-8' })
  download(file, name)
}

export function ExportDialog({ map, close }: { map: Snapshot; close: () => void }) {
  const [progress, setProgress] = useState<number>()
  const [error, setError] = useState('')
  const name = 'faunus-' + map.id
  async function save() {
    setError('')
    setProgress(0)
    try {
      const images: Record<string, string> = {}
      for (const [i, state] of map.states.entries()) {
        images[state.id] = await imageData(shot(map, state))
        setProgress(i + 1)
      }
      download(new Blob([JSON.stringify({ map, images })], { type: 'application/json' }), name + '.map.json')
      close()
    } catch {
      setError('A screenshot could not be read. Check that the local workspace is still running.')
    } finally { setProgress(undefined) }
  }
  return <Modal title="Export map" close={close}>
    <div className="setup">
      <p className="sub">Open this run with <b>Open file</b> in the <a href="https://faunus.0xvaibhav.com/workspace/" target="_blank" rel="noreferrer">Faunus web workspace</a>. Include an earlier run as a second file to compare them.</p>
      <p className="warning fineprint">Review before sharing. Files include page URLs, query parameters, control labels and any source paths captured.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="primary large" disabled={progress !== undefined} onClick={save}>
        {progress !== undefined ? <><LoaderCircle className="spin"/>Preparing {progress} of {map.states.length}</> :
          <><Download/>Download with screenshots</>}
      </button>
      <a className="secondary" href={'/api/maps/' + map.id} download={name + '.json'}><FileJson/>JSON only · no screenshots</a>
    </div>
  </Modal>
}

export function ReviewDialog({ map, state, version, close, comparison }: {
  map: Snapshot; state: Screen; version: number; close: () => void
  comparison?: { before: Snapshot; version: number; item: Difference }
}) {
  const [note, setNote] = useState('')
  const [status, setStatus] = useState<'busy' | 'copied' | 'error' | 'manual'>()
  const item = comparison?.item
  const steps = comparison ? [
    ...item?.left ? [comparisonStep(comparison.before, item.left, 'Earlier · v' + comparison.version)] : [],
    ...item?.right ? [comparisonStep(map, item.right, 'Current · v' + version)] : [],
  ] : reviewSteps(map, state).map((step, i) => ({ ...step, action: (i ? i + '. ' : '') + step.action }))
  const subject = map.name + ' · ' + titleOf(state)
  const identify = (m: Snapshot, v: number) => ['v' + v, m.id, m.scope.viewport, new Date(m.createdAt).toISOString()].join(' · ')
  const summary = [comparison && identify(comparison.before, comparison.version), identify(map, version)].filter(Boolean).join('\n')
  const findings = comparison ? [
    comparison.item.kind + ' · ' + comparison.item.reasons.join('\n'),
    JSON.stringify(comparison.before.scope) !== JSON.stringify(map.scope) && 'These maps used different exploration settings.',
    comparison.before.formPlan?.digest !== map.formPlan?.digest && 'These maps used different form tests.',
  ].filter(Boolean).join('\n') : ''
  const review: Review = {
    name: 'faunus-' + map.id + (comparison ? '-vs-' + comparison.before.id : '') + '-' + state.id + '.html',
    heading: comparison ? 'Version review' : 'Path review',
    subject, summary, findings, steps, note: note.trim(), urlNote: urlNote(map, comparison?.before),
  }
  const text = [subject, summary, findings, review.note, ...steps.map(step =>
    step.action + ' → ' + step.result + '\n' + step.location), review.urlNote].filter(Boolean).join('\n\n')
  const copyLabel = comparison ? 'Copy summary' : 'Copy steps'
  async function copy() {
    try { await navigator.clipboard.writeText(text); setStatus('copied') }
    catch { setStatus('manual') }
  }
  async function download() {
    setStatus('busy')
    try { await saveReview(review); setStatus(undefined) }
    catch { setStatus('error') }
  }
  return <Modal title={comparison ? 'Share comparison' : 'Share path'} close={close}>
    <div className="review">
      <p className="break"><b>{subject}</b></p>
      <p className="sub">{comparison ? 'v' + comparison.version + ' → v' + version + ' · ' + item?.kind :
        'v' + version + ' · ' + state.id.toUpperCase()} · {steps.length} {steps.length === 1 ? 'saved screenshot' : 'saved screenshots'}</p>
      {comparison && <p className="break">{item?.reasons.join(' · ')}</p>}
      <label className="field">Review note (optional)
        <textarea rows={3} placeholder="What should your teammate check?" value={note} disabled={status === 'busy'}
          onChange={e => { setNote(e.target.value); setStatus(undefined) }}/></label>
      <p className="sub">Copy the {comparison ? 'comparison and steps' : 'steps'} as text or save an HTML file with screenshots. It opens offline. Check for private content before sending it.</p>
      <p className="fineprint">Both include URL paths. {review.urlNote}</p>
      {status === 'error' && <p className="error-text" role="alert">A screenshot couldn’t be read. You can still copy the text.</p>}
      {status === 'manual' && <textarea readOnly aria-label="Steps to copy" rows={5} value={text} onFocus={e => e.target.select()}/>}
      <div className="form-line">
        <button className="secondary" disabled={status === 'busy'} onClick={copy}>
          {status === 'copied' ? <><Check/>Copied</> : <><Copy/>{copyLabel}</>}</button>
        <button className="primary" disabled={status === 'busy'} onClick={download}>
          {status === 'busy' ? <LoaderCircle className="spin"/> : <Download/>}Download review</button>
      </div>
    </div>
  </Modal>
}
