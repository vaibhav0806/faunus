import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import ts from 'typescript'
import type { SourceIndex } from './model.ts'

function pageRoute(file: string) {
  const relative = file.replace(/^src\//, '')
  let route: string
  if (/^app\/(.*\/)?page\.[jt]sx?$/.test(relative)) {
    route = relative.slice(4).replace(/page\.[jt]sx?$/, '')
    if (route.split('/').some(s => /^[_@]|^\(\./.test(s))) return
  } else if (/^pages\/.+\.(?:[jt]sx?|vue)$/.test(relative)) {
    if (/^pages\/(?:api[/.]|_|404\.|500\.)/.test(relative)) return
    route = relative.slice(6).replace(/\.[^.]+$/, '').replace(/(^|\/)index$/, '')
  } else if (/^routes\/(.*\/)?\+page\.svelte$/.test(relative)) {
    route = relative.slice(7).replace(/\+page\.svelte$/, '')
  } else return
  return '/' + route.split('/').filter(s => s && !/^\(.+\)$/.test(s)).map(s =>
    s.replace(/^\[\[\.\.\..+\]\]$/, '*').replace(/^\[\.\.\..+\]$/, '+').replace(/^\[(\w+)\]$/, ':$1')).join('/')
}

// Parse literal route declarations only. Never import or execute the scanned project.
function declarations(file: string, text: string, add: (path: string, line: number) => void) {
  if (!/\bpath\s*[:=]/.test(text)) return
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  function visit(node: ts.Node, parent: string) {
    let path: ts.Node | undefined
    const tag = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : undefined
    if (tag?.tagName.getText(source) === 'Route') {
      const attr = tag.attributes.properties.find(a => ts.isJsxAttribute(a) && a.name.getText(source) === 'path')
      if (attr && ts.isJsxAttribute(attr)) path = attr.initializer
      if (path && ts.isJsxExpression(path)) path = path.expression
    }
    if (ts.isObjectLiteralExpression(node) && node.properties.some(p =>
      p.name && /^(element|component|Component|children|lazy|loadComponent)$/.test(p.name.getText(source)))) {
      const prop = node.properties.find(p => p.name?.getText(source) === 'path')
      if (prop && ts.isPropertyAssignment(prop)) path = prop.initializer
    }
    if (path) {
      if (!ts.isStringLiteralLike(path)) return
      parent = path.text.startsWith('/') ? path.text : parent.replace(/\/$/, '') + '/' + path.text
      add(parent, source.getLineAndCharacterOfPosition(path.getStart(source)).line + 1)
    }
    ts.forEachChild(node, child => visit(child, parent))
  }
  visit(source, '')
}

export async function sourceRoutes(folder: string): Promise<SourceIndex> {
  const routes = new Map<string, string>()
  let truncated = false
  let bytes = 0
  let files = 0
  function add(path: string, file: string) {
    if (!/^\/(?!\/)[a-zA-Z0-9_/.:+*-]*$/.test(path) || path.length > 500 ||
        path.split('/').some(s => s === '..' || s === '.')) return
    const key = path.replace(/\/$/, '') || '/'
    if (routes.has(key)) return
    if (routes.size >= 500) { truncated = true; return }
    routes.set(key, file)
  }
  async function walk(directory: string) {
    const entries = await readdir(join(folder, directory), { withFileTypes: true })
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (files >= 3000 || routes.size >= 500 || bytes >= 24 * 1024 * 1024) {
        truncated = true
        return
      }
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
      const file = directory + entry.name
      if (entry.isDirectory()) {
        if (!['dist', 'node_modules', 'build', 'coverage', 'vendor', 'tests', '__tests__', 'out', 'target'].includes(entry.name))
          await walk(file + '/')
        continue
      }
      if (!entry.isFile() || !/\.(?:[cm]?[jt]sx?|vue|svelte)$/.test(file) || /\.(?:d|spec|test|stories)\.[^.]+$/.test(file)) continue
      files++
      const page = pageRoute(file)
      if (page) add(page, file)
      if (!/\.[cm]?[jt]sx?$/.test(file)) continue
      const path = join(folder, file)
      const size = (await stat(path)).size
      if (size > 512 * 1024) { truncated = true; continue }
      bytes += size
      declarations(file, await readFile(path, 'utf8'), (route, line) => add(route, file + ':' + line))
    }
  }
  await walk('')
  return { routes: Array.from(routes, ([path, file]) => ({ path, file })), truncated }
}
