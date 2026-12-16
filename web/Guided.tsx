import { useState } from 'react'
import { ArrowRight, Check, Expand, LoaderCircle, LockKeyhole, MousePointer2, Search, Sparkles } from 'lucide-react'
import { controlLabel, journeyMatches, pathLabels, titleOf, type Job, type Prompt, type Snapshot, type Suggestion } from '../src/model.ts'
import { hosted, Modal, request, route, shot } from './shared.tsx'

type Reply = (value: object) => void
type Review = Extract<Prompt, { kind: 'review' }>
type Login = Extract<Prompt, { kind: 'sign-in' }>

export function JourneySearch({ map, initial, model, close, inspect }: {
  map: Snapshot; initial: string; model?: string; close: () => void; inspect: (id: string) => void
}) {
  const [goal, setGoal] = useState(initial.slice(0, 160))
  const [busy, setBusy] = useState(false)
  const [terms, setTerms] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const matches = journeyMatches(map, goal, terms)
  async function expand() {
    setBusy(true)
    setMessage('')
    try {
      const result = await request<string[]>('terms', { goal })
      setTerms(result)
      if (!journeyMatches(map, goal, result).some(item => item.expanded.length))
        setMessage('No additional terms matched these paths.')
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }
  return <Modal title="Find a recorded journey" close={close}>
    <div className="setup">
      <p className="sub">Search across steps in {map.name}. Select a result to inspect its path without opening the app.</p>
      <label className="field">What do you want to do?
        <input type="search" placeholder="Search by action or destination" autoFocus autoComplete="off" maxLength={160} disabled={busy}
          value={goal} onChange={e => { setGoal(e.target.value); setMessage(''); setTerms([]) }}/>
      </label>
      {model && <div className="related"><button className="text-button" disabled={busy || !goal.trim()} onClick={expand}>
        {busy ? <LoaderCircle className="spin"/> : <Sparkles/>}Add related terms with AI</button>
        <p className="fineprint">Only the search text goes to {model} {hosted ? 'on the Faunus server' : 'in local Ollama'}.</p>
      </div>}
      {message && <p className="sub" role="status">{message}</p>}
      {!!goal.trim() && (matches.length ? <ol className="journey-result">
        {matches.map(({ state, steps, expanded }) => <li key={state.id}><button onClick={() => inspect(state.id)}>
          <img src={shot(map, state)} alt=""/><span><strong>{titleOf(state)}</strong><small>{steps.join(' → ')}</small>
            {!!expanded.length && <small>Related · {expanded.join(', ')}</small>}
          </span><ArrowRight/>
        </button></li>)}
      </ol> : <p className="sub">No matching steps in this map. Try a feature name or a different goal.</p>)}
    </div>
  </Modal>
}

function LoginStep({ prompt, replay, reply, busy, error, stop }: {
  prompt: Login; replay: boolean; reply: Reply; busy: boolean; error: string; stop: () => void
}) {
  const [text, setText] = useState(prompt.example ? 'Projects' : '')
  return <form className="setup login-step" onSubmit={event => { event.preventDefault(); reply({ startText: text }) }}>
    <div className="login-site"><LockKeyhole/>{prompt.example ? 'Orbit · Test member' : prompt.origin}</div>
    <div><h3>1. Use the separate sign-in window</h3>
      <p className="sub">{prompt.example ? 'Click “Continue as a test member” in Orbit. No password is needed.' :
        'Use a test account and complete any verification there. Open the page you want to start from.'} Leave the window open.</p></div>
    <div><h3>2. Confirm the signed-in page</h3>
      <p className="sub">Choose a short heading visible only on the signed-in start page. Faunus checks for it whenever it reopens that page.</p></div>
    <label className="field">Text to look for
      <input type="text" value={text} placeholder="For example, My projects" autoComplete="off" minLength={3} maxLength={100}
        required onChange={e => setText(e.target.value)}/></label>
    <p className="fineprint">Keep passwords and verification codes in the other window. The session lasts for this run. Sign-in times out after 10 minutes.</p>
    {(error || prompt.problem) && <p role="alert" className="error-text">{error || prompt.problem}</p>}
    <div className="form-line">
      <button className="secondary" type="button" onClick={stop}>Cancel</button>
      <button className="primary" disabled={busy || text.trim().length < 3}>{busy && <LoaderCircle className="spin"/>}
        {replay ? 'Start replay' : 'Start mapping'}<ArrowRight/></button>
    </div>
  </form>
}

function ReviewStep({ map, prompt, reply, busy, error, goal, setGoal, ids }: {
  map: Snapshot; prompt: Review; reply: Reply; busy: boolean; error: string
  goal: string; setGoal: (value: string) => void; ids: { job: string; prompt: string }
}) {
  const state = map.states.find(item => item.id === prompt.state)!
  const limit = Math.min(map.scope.maxActions, prompt.choices.length)
  const [selected, setSelected] = useState<number[]>([])
  const [filter, setFilter] = useState('')
  const [zoom, setZoom] = useState(false)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [thinking, setThinking] = useState(false)
  const [message, setMessage] = useState('')
  const labels = state.actions.map(action => controlLabel(state, action))
  const choices = prompt.choices.filter(index => [labels[index], state.actions[index].href, state.actions[index].role]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
  async function suggest() {
    setMessage('')
    setSuggestion(null)
    setThinking(true)
    try {
      const result = await request<Suggestion | null>('suggest', { ...ids, goal: goal.trim() })
      setSuggestion(result)
      if (!result) setMessage('No clear match. Choose a control below or try another goal.')
      else setFilter('')
    } catch (e) { setMessage((e as Error).message) }
    finally { setThinking(false) }
  }
  if (suggestion) choices.sort((a, b) => Number(b === suggestion.index) - Number(a === suggestion.index))
  return <div className="guided-step">
    <section className="guided-state">
      <div className="status-line">{state.id.toUpperCase()} · {state.kind} {map.authenticated && <><LockKeyhole/> Signed in</>}</div>
      <h2>{titleOf(state)}</h2>
      <p className="url-caption" title={state.url}>{new URL(state.url).host + route(state.url)}</p>
      <button className="screenshot" title="Enlarge screenshot" onClick={() => setZoom(true)}>
        <img src={shot(map, state)} alt={titleOf(state)} className={map.scope.viewport}/><span><Expand/></span>
      </button>
      <p className="guided-path">{['Start', ...pathLabels(map, state)].join(' → ')}</p>
      <p className="fineprint">Each choice starts a separate path. Earlier steps can run again. Review times out after 15 minutes.</p>
      {!!map.traffic?.blockedPosts && <p className="fineprint warning">Some app requests were blocked. This page may be missing data.</p>}
    </section>
    <section className="guided-choices">
      {prompt.model && <details className="suggest" open={!!goal}>
        <summary><Sparkles/>Suggest with {hosted ? 'Qwen' : 'local AI'}</summary>
        <form onSubmit={event => { event.preventDefault(); void suggest() }}>
          <label className="sr-only" htmlFor="goal">Journey goal</label>
          <input id="goal" type="text" autoComplete="off" placeholder="Find a project’s brief" maxLength={160} required
            value={goal} disabled={thinking} onChange={e => { setGoal(e.target.value); setSuggestion(null); setMessage('') }}/>
          <button className="secondary" disabled={thinking || !goal.trim()}>{thinking ? <LoaderCircle className="spin"/> : 'Suggest'}</button>
        </form>
        <p className="fineprint">Uses {prompt.model} {hosted ? 'on the Faunus server' : 'in local Ollama'}. Only your goal, screen name and control labels are sent. You choose every click.</p>
        {message && <p className="suggest-note" role="status">{message}</p>}
      </details>}
      <div className="form-line">
        <h3>Choose up to {limit}</h3>
        {prompt.choices.length > 6 && <label className="url-field"><Search/><input type="search" aria-label="Filter controls"
          placeholder="Filter controls" value={filter} onChange={e => setFilter(e.target.value)}/></label>}
      </div>
      <div className="choice-list">
        {choices.map(index => {
          const action = state.actions[index]
          const checked = selected.includes(index)
          const hint = suggestion?.index === index && suggestion
          const copies = labels.flatMap((label, i) => label === labels[index] && state.actions[i].href === action.href ? [i] : [])
          return <label key={index}>
            <input type="checkbox" checked={checked} disabled={busy || !checked && selected.length >= limit}
              onChange={() => setSelected(checked ? selected.filter(i => i !== index) : [...selected, index])}/>
            <span><b>{labels[index]}</b>{copies.length > 1 && <small> · {copies.indexOf(index) + 1} of {copies.length}</small>}
              <small className="choice-target">{action.role}{action.href && ' · ' + action.href}</small>
              {hint && <span className="suggestion"><Sparkles/>AI prediction · {hint.outcome}</span>}
            </span>
          </label>
        })}
        {!choices.length && <p className="sub">No matching controls. <button onClick={() => setFilter('')}>Clear filter</button></p>}
      </div>
      {error && <p role="alert" className="error-text">{error}</p>}
    </section>
    <div className="guided-footer">
      <button className="text-button" disabled={busy || !!selected.length} onClick={() => reply({ selected: [], finish: true })}>
        <Check/>Finish map</button>
      <small>{map.states.length} captured · {selected.length} selected</small>
      {selected.length ? <button className="primary" disabled={busy} onClick={() => reply({ selected })}>
        {busy ? <LoaderCircle className="spin"/> : <MousePointer2/>}Explore {selected.length} {selected.length === 1 ? 'path' : 'paths'}</button>
        : <button className="secondary" disabled={busy} onClick={() => reply({ selected: [] })}>Skip this view <ArrowRight/></button>}
    </div>
    {zoom && <Modal title={titleOf(state)} close={() => setZoom(false)} wide>
      <img className="full-shot" src={shot(map, state)} alt={titleOf(state)}/>
    </Modal>}
  </div>
}

export function Guided({ job, stop }: { job: Job; stop: () => void }) {
  const [goal, setGoal] = useState('')
  const [sending, setSending] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const prompt = job.prompt
  if (!prompt) return null
  const ids = { job: job.id, prompt: prompt.id }
  const busy = sending === prompt.id
  async function reply(data: object) {
    if (busy) return
    setSending(ids.prompt)
    setError('')
    try { await request('answer', { ...ids, ...data }) }
    catch (e) { setError((e as Error).message); setSending('') }
  }
  const login = prompt.kind === 'sign-in'
  return <Modal title={login ? 'Connect a test account' : 'Choose what to explore'} close={login ? stop : () => setConfirm(!confirm)}>
    {login ? <LoginStep prompt={prompt} replay={job.type === 'replay'} reply={reply} busy={busy} error={error} stop={stop}/>
      : <ReviewStep key={prompt.id} map={job.snapshot!} prompt={prompt} ids={ids} reply={reply} error={error} busy={busy}
        goal={goal} setGoal={setGoal}/>}
    {confirm && <Modal title="Discard this run?" close={() => setConfirm(false)}>
      <div className="setup"><p className="sub">Stopping discards this run. To save the states you’ve already captured, go back and choose Finish map.</p>
        <div className="form-line"><button className="secondary" onClick={() => setConfirm(false)}>Go back</button>
          <button className="danger" onClick={stop}>Discard run</button></div>
      </div>
    </Modal>}
  </Modal>
}
