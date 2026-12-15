import { createHash } from 'node:crypto'
import type { ElementHandle } from 'playwright'
import { isLoopback, type Snapshot } from './model.ts'

export type FormCase = {
  name: string
  path: string
  submit: string
  method: 'GET' | 'POST'
  action: string
  fields: Record<string, string>
}

export type FormPlan = { origin: string; forms: FormCase[] }

export function parseForms(input: unknown, url: string, allowPosts = false): FormPlan {
  const address = new URL(url)
  const origin = address.origin
  const plan = input as FormPlan
  if (!isLoopback(address) || plan?.origin !== origin)
    throw new Error('The form file must match the exact origin of a local test app, including its port.')
  if (!Array.isArray(plan.forms) || !plan.forms.length || plan.forms.length > 20)
    throw new Error('Provide 1 to 20 test cases in the forms array.')
  const names = new Set<string>()
  const targets = new Set<string>()
  const validPath = (s: string) => typeof s === 'string' && /^\/(?!\/)/.test(s) &&
    !/[\\\s]/.test(s) && new URL(s, origin).href === origin + s
  const forms = plan.forms.map((item, i) => {
    const { name, path, submit, method, action, fields } = item || {}
    if (![name, submit].every(v => typeof v === 'string' && v.trim() && v.length <= 100) ||
        !validPath(path) || !validPath(action) || /[?#]/.test(action) || !['GET', 'POST'].includes(method) ||
        !fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length ||
        Object.keys(fields).length > 20 || Object.entries(fields).some(([k, v]) => !k.trim() || typeof v !== 'string' || v.length > 500))
      throw new Error('Check form case ' + (i + 1) + '. Include name, path, submit, method, action and named text fields.')
    if (method === 'POST' && !allowPosts)
      throw new Error('POST cases require --allow-local-posts in the CLI. Use disposable local data.')
    const target = JSON.stringify([path, submit])
    if (names.has(name) || targets.has(target)) throw new Error('Use unique case names and one case per path and submit button.')
    names.add(name)
    targets.add(target)
    return { name, path, submit, method, action, fields }
  })
  return { origin, forms }
}

export function formSummary(plan: FormPlan): NonNullable<Snapshot['formPlan']> {
  return {
    digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
    cases: plan.forms.map(({ name, method }) => ({ name, method })),
  }
}

// Only arm an exact, visible native form after checking all fields and the destination.
export async function fillForm(button: ElementHandle, test: FormCase, origin: string) {
  const fields = await button.evaluateHandle((el, { test, origin }) => {
    if (!(el instanceof HTMLButtonElement || el instanceof HTMLInputElement) || el.type !== 'submit' ||
        !el.form || el.matches('[formaction],[formmethod],[formtarget],[formenctype]'))
      throw new Error('The chosen control is not a standard form submit button.')
    const form = el.form
    if (location.href !== origin + test.path || form.action !== origin + test.action ||
        form.method.toUpperCase() !== test.method || (form.target && form.target !== '_self') ||
        form.enctype !== 'application/x-www-form-urlencoded')
      throw new Error('The form method, destination or source page changed.')
    const inputs = Array.from(form.elements).filter((f): f is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
      (f instanceof HTMLInputElement && !['button', 'submit', 'reset'].includes(f.type)) ||
      f instanceof HTMLTextAreaElement || f instanceof HTMLSelectElement)
    if (inputs.some(f => f.disabled || !f.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
        !f.getClientRects().length || (f instanceof HTMLInputElement && !['text', 'search', 'email', 'tel', 'url', 'number'].includes(f.type)) ||
        (f instanceof HTMLSelectElement ? f.multiple : f.readOnly) ||
        /password|one-time-code|\botp\b|cc-|csc|secret|token|passcode/i.test(f.name + ' ' + f.autocomplete)))
      throw new Error('The form contains hidden, sensitive or unsupported fields.')
    if (inputs.length !== Object.keys(test.fields).length || new Set(inputs.map(f => f.name)).size !== inputs.length ||
        inputs.some(f => !Object.hasOwn(test.fields, f.name)))
      throw new Error('The test fields do not match the named fields in this form.')
    return inputs
  }, { test, origin })
  try {
    for (const input of (await fields.getProperties()).values()) {
      const field = input.asElement()!
      const { name, select } = await field.evaluate(el => ({ name: el.getAttribute('name')!, select: el.tagName === 'SELECT' }))
      try {
        if (select) await field.selectOption({ value: test.fields[name] }, { timeout: 2000 })
        else await field.fill(test.fields[name], { timeout: 2000 })
      } catch {
        throw new Error('The form could not accept a test value. Check the field type and available choices.')
      }
    }
    const ready = await button.evaluate((el, test) => {
      if (!(el instanceof HTMLButtonElement || el instanceof HTMLInputElement)) return false
      const form = el.form
      if (!form || el.type !== 'submit' || el.matches('[formaction],[formmethod],[formtarget],[formenctype]') ||
          form.action !== location.origin + test.action || form.method.toUpperCase() !== test.method ||
          location.href !== location.origin + test.path || form.target && form.target !== '_self' ||
          form.enctype !== 'application/x-www-form-urlencoded' || !form.checkValidity()) return false
      const data = new FormData(form, el)
      if (Array.from(data).length !== Object.keys(test.fields).length ||
          Object.entries(test.fields).some(([name, value]) => data.get(name) !== value)) return false
      el.setAttribute('data-statewalk-submit', test.name)
      return true
    }, test)
    if (!ready) throw new Error('The form changed or rejected the test values before submission.')
  } finally {
    await fields.dispose()
  }
}
