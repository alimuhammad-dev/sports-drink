import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, stat, lstat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../', import.meta.url))
const modelBudget = 2 * 1024 ** 2
const textureBudget = 512 * 1024
const sourceLimit = 2 * 1024 ** 2
const sourceName = /\.(?:[cm]?tsx?|css|vert|frag|glsl)$/i
const privateName = /^(?:\.|credentials?\b|secrets?\b|private[-_]key\b)/i
const skip = new Set(['node_modules', 'dist', 'test-results', 'playwright-report', 'coverage'])
const hash = value => createHash('sha256').update(value).digest('hex')

function cachePath(root, event) {
  const key = hash(JSON.stringify([path.resolve(root), String(event.session_id ?? 'local')]))
  return path.join(tmpdir(), 'paceform-post-tool', key + '.json')
}

async function inventory(root) {
  const files = new Map()
  async function visit(folder, prefix) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (privateName.test(entry.name) || skip.has(entry.name) || entry.isSymbolicLink()) continue
      const relative = prefix ? prefix + '/' + entry.name : entry.name
      const absolute = path.join(folder, entry.name)
      if (entry.isDirectory()) {
        await visit(absolute, relative)
      } else if (entry.isFile() && (sourceName.test(entry.name) || relative.startsWith('public/product/'))) {
        const info = await stat(absolute, { bigint: true })
        files.set(relative, [info.size, info.mtimeNs, info.ctimeNs, info.ino].join(':'))
      }
    }
  }
  await visit(root, '')
  return files
}

async function save(file, files) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  if (!(await lstat(path.dirname(file))).isDirectory()) throw Error('Unsafe cache directory')
  const temporary = file + '.' + randomUUID()
  const handle = await open(temporary, 'wx', 0o600)
  try { await handle.writeFile(JSON.stringify(Object.fromEntries(files))) } finally { await handle.close() }
  await rename(temporary, file)
}

function shaderIssue(source, standalone) {
  const cleaned = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|^\s*#[^\n]*/gm, '')
  const pairs = { ')': '(', ']': '[', '}': '{' }
  const stack = []
  for (const char of cleaned) {
    if ('([{'.includes(char)) stack.push(char)
    else if (Object.hasOwn(pairs, char) && stack.pop() !== pairs[char]) return 'GLSL delimiter mismatch'
  }
  if (stack.length) return 'unclosed GLSL delimiter'
  if (standalone && !/\bvoid\s+main\s*\(/.test(cleaned)) return 'shader entry point void main() is missing'
  if (/[^;{}\s]\s*}/.test(cleaned)) return 'check the GLSL statement before the closing brace'
}

async function sourceIssues(file, text) {
  if (/\.css$/i.test(file)) {
    const { parse } = await import('postcss')
    try { parse(text); return [] } catch (err) { return ['CSS syntax at line ' + (err.line ?? 1)] }
  }
  if (/\.(vert|frag|glsl)$/i.test(file)) {
    const issue = shaderIssue(text, /\.(frag|vert)$/i.test(file))
    return issue ? [issue] : []
  }
  const { default: ts } = await import('typescript')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const issues = source.parseDiagnostics.slice(0, 3).map(diagnostic => {
    const { line } = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0)
    return 'TS' + diagnostic.code + ' syntax at line ' + (line + 1)
  })
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isNoSubstitutionTemplateLiteral(node.initializer)) {
      const name = node.name.getText(source)
      if (/(?:vertex|fragment)(?:shader)?$/i.test(name)) {
        const issue = shaderIssue(node.initializer.text, true)
        if (issue) issues.push(issue + ' at line ' + (source.getLineAndCharacterOfPosition(node.getStart()).line + 1))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return issues
}

function assetIssues(file, bytes) {
  const extension = path.extname(file).toLowerCase()
  if (extension === '.glb' || extension === '.gltf') {
    try {
      let json = bytes
      if (extension === '.glb') {
        if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
            bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON') throw Error()
        const end = 20 + bytes.readUInt32LE(12)
        if (end > bytes.length) throw Error()
        json = bytes.subarray(20, end)
      }
      if (JSON.parse(json.toString()).asset?.version !== '2.0') throw Error()
      return []
    } catch { return ['invalid glTF 2.0 container or JSON header'] }
  }
  if (extension === '.bin') return []
  const signatures = {
    '.webp': () => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
    '.jpg': () => bytes.subarray(0, 3).toString('hex') === 'ffd8ff',
    '.png': () => bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    '.avif': () => bytes.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(bytes.toString('ascii', 8, 32)),
    '.ktx2': () => bytes.subarray(0, 12).toString('hex') === 'ab4b5458203230bb0d0a1a0a',
  }
  signatures['.jpeg'] = signatures['.jpg']
  const matches = signatures[extension]
  if (!matches) return ['review this product asset format against the runtime loader']
  return matches() ? [] : ['texture signature does not match the file extension']
}

// Called by SessionStart. The baseline contains relative paths and stat fingerprints only.
// Supplying an app root explicitly is for isolated tests. Hook payloads cannot select the root.
export async function initializePostTool(event, root = app) {
  await save(cachePath(root, event), await inventory(root))
}

// Called by PostToolUse. Changed files come from disk, independently of the tool name,
// command spelling, working directory or model-supplied tool output.
export async function postTool(event, root = app) {
  const file = cachePath(root, event)
  const current = await inventory(root)
  let previous = {}
  try {
    const info = await lstat(file)
    if (!info.isFile() || info.size > 4 * 1024 ** 2) throw Error('Invalid snapshot')
    previous = JSON.parse(await readFile(file, 'utf8'))
    if (!previous || typeof previous !== 'object' || Array.isArray(previous)) throw Error('Invalid snapshot')
  } catch (err) {
    if (err.code !== 'ENOENT') return 'PostToolUse snapshot unavailable. Reinitialize it at SessionStart.'
  }
  const changed = Array.from(current).filter(([name, stamp]) => previous[name] !== stamp)
  if (!changed.length && Object.keys(previous).length === current.size) return ''
  const findings = []
  for (const [name, fingerprint] of changed) {
    const product = name.startsWith('public/product/')
    const budget = product ? (/\.(?:glb|gltf|bin)$/i.test(name) ? modelBudget : textureBudget) : sourceLimit
    const length = Number(fingerprint.split(':', 1)[0])
    let issues
    if (length > budget) {
      issues = [product ? 'review transfer size (' + length + ' bytes, review threshold ' + budget + ')' : 'source too large for targeted parsing']
    } else {
      const bytes = await readFile(path.join(root, name))
      issues = product ? assetIssues(name, bytes) : await sourceIssues(name, bytes.toString('utf8'))
    }
    const safeName = name.replace(/[^\w./ -]/g, '_').slice(0, 180)
    for (const issue of issues) findings.push(safeName + ': ' + issue)
  }
  await save(file, current)
  return findings.length ? 'Review changed files:\n' + findings.slice(0, 12).join('\n') +
    (findings.length > 12 ? '\nAdditional findings: ' + (findings.length - 12) : '') : ''
}
