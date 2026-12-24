import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const app = fileURLToPath(new URL('../', import.meta.url))
const project = path.resolve(app, '..')
const localRequire = createRequire(path.join(app, 'package.json'))
const roles = {
  product_artist: 'Own sports-drink/public/product, scripts/product-art.mjs, scripts/generate-product.mjs and docs/ASSET_PIPELINE.md.',
  experience_engineer: 'Own sports-drink/src, index.html and website styling. Coordinate packaging changes with the product artist.',
  qa_reviewer: 'Own sports-drink/tests, docs/qa and docs/PERFORMANCE_REPORT.md. Report application fixes to the experience engineer.',
}
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 32)
const stateRoot = path.join(tmpdir(), 'paceform-lifecycle-' + hash(project))
const noteFiles = ['AGENTS.md', 'PROJECT_BRIEF.md', 'docs/PROGRESS.md']
const outputContext = (name, context) => ({hookSpecificOutput: {hookEventName: name, additionalContext: context}})
const deny = reason => ({hookSpecificOutput: {hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason}})

// Never include shell input, tool output, environment values or transcripts in diagnostics.
export function preTool(event) {
  const input = event.tool_input ?? {}
  const shell = ['Bash', 'exec_command', 'shell_command'].includes(event.tool_name)
  const patch = ['Edit', 'Write', 'apply_patch'].includes(event.tool_name)
  const command = typeof input === 'string' ? input : (input.command ?? input.cmd ?? '')
  const sensitivePath = /(?:^|[\s"'=:/\\])(?:\.env(?:\.[\w.-]+)?|\.npmrc|\.netrc|\.git-credentials|id_(?:rsa|ed25519)|credentials(?:\.json)?|[^\s/\\]+\.(?:pem|p12|pfx))(?:$|[\s"'/\\;),])/i
  const privateFolder = /(?:^|[\s"'=:/\\])(?:\.ssh|\.aws|\.gnupg)(?:$|[/\\\s"'])/i
  const paths = []
  function collect(obj) {
    if (obj && typeof obj === 'object') {
      for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string' && /path|file|uri/i.test(key)) paths.push(value)
        else if (typeof value === 'object') collect(value)
      }
    }
  }
  collect(input)
  if (patch) {
    for (const m of String(command).matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) paths.push(m[1].trim())
  }
  const targets = shell ? [String(command), ...paths] : paths
  if (targets.some(value => privateFolder.test(value) || sensitivePath.test(value.replace(/\.env\.(?:example|sample|template)\b/gi, 'public-template'))))
    return deny('This operation addresses a protected credential file. Use a sanitized template or a scoped credential provider.')
  if (patch && /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/.test(command))
    return deny('Private key material must stay out of project files.')
  if (!shell) return {}
  if (/(?:\$env:|\$\{?|%)(?:[\w]+_)?(?:TOKEN|PASSWORD|SECRET|API_KEY|PRIVATE_KEY)\b|\b(?:printenv|git\s+credential\s+fill)\b|(?:^|[;|&]\s*)(?:env|set)\s*(?:$|[;|&])|(?:Get-ChildItem|Get-Content|gci|dir|ls)\s+(?:-Path\s+)?Env:/i.test(command))
    return deny('Avoid reading or printing credential values. Check presence through a scoped tool.')
  if (/\bgit\s+(?:reset\s+--hard|clean\b[^|\n;&]*-[a-z]*f|push\b[^|\n;&]*\s(?:-f\b|--force\b))|\b(?:rm|rmdir|rd)\b[^|\n;&]*\s(?:-[a-z]*r[a-z]*|\/s)\b|\bRemove-Item\b[^|\n;&]*\s-(?:Recurse|r)\b|\b(?:format-volume|clear-disk)\b/i.test(command))
    return deny('Destructive operation detected. Inspect the exact target and arrange explicit review outside this automatic hook.')
  return {}
}

function readNote(root, file) {
  const absolute = path.join(root, file)
  if (!lstatSync(absolute).isFile()) throw Error()
  const text = readFileSync(absolute, 'utf8')
  if (/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|(?:api[_-]?key|password|token|secret)\s*[:=]\s*["']?[^\s"']{8,}|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})/.test(text))
    return 'Content withheld because it resembles credentials. Review this document locally.'
  return text.slice(0, 12000)
}

function readNotes(root, files = noteFiles) {
  return files.map(file => {
    try { return file + '\n' + readNote(root, file) }
    catch { return file + ' is missing.' }
  }).join('\n\n')
}

function run(command, args, timeout = 3500) {
  return spawnSync(command, args, {cwd: app, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 1024 * 1024})
}

function toolsReport() {
  const pkg = localRequire('./package.json')
  const missing = Object.keys({...pkg.dependencies, ...pkg.devDependencies}).filter(name =>
    !existsSync(path.join(app, 'node_modules', name, 'package.json')))
  const npm = run(process.platform === 'win32' ? 'where.exe' : 'which', ['npm'])
  const git = run('git', ['--version'])
  let browser = false
  try { browser = existsSync(localRequire('@playwright/test').chromium.executablePath()) } catch { /* reported below */ }
  const servers = run('codex', ['mcp', 'list', '--json'], 4500)
  let integrations = 'CLI integration inventory unavailable. Inspect the current session tool registry.'
  try {
    const list = JSON.parse(servers.stdout)
    if (Array.isArray(list)) {
      const unavailable = ['context7','playwright','chrome-devtools','blender','firecrawl'].filter(name =>
        !list.some(entry => entry.enabled !== false && String(entry.name).toLowerCase().includes(name)))
      integrations = 'Absent from local MCP configuration: ' + (unavailable.join(', ') || 'none') +
        '. Session-provided connectors can differ. Check the current tool registry before use.'
    }
  } catch { /* Only report server names from the allowlist, never raw configuration. */ }
  return [`Node ${process.versions.node}; npm ${npm.status === 0 ? 'available' : 'missing'}; Git ${git.status === 0 ? 'available' : 'missing'}.`,
    missing.length ? 'Missing packages: ' + missing.join(', ') + '. Run npm ci in sports-drink.' : 'Declared packages are installed.',
    browser ? 'Playwright Chromium installed.' : 'Playwright Chromium missing. Run npx playwright install chromium from sports-drink.',
    integrations].join('\n')
}

// Only explicitly tracked task items affect Stop. Historical observations stay in the report.
export function workItems(notes) {
  const section = notes.match(/^## Completion gate\s*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? ''
  return section.split(/\r?\n/).flatMap(line => {
    const item = /^- \[ \] (TODO|BLOCKED):\s*(.+)/.exec(line)
    return item ? [{kind: item[1], text: item[2].slice(0, 250)}] : []
  })
}

function ensureState(state) {
  mkdirSync(state, {recursive:true, mode:0o700})
  if (!lstatSync(state).isDirectory()) throw Error()
}
function sessionFile(state, session) { return path.join(state, 'checkpoint-' + hash(session) + '.md') }
function checkpoint(root, state, session) {
  ensureState(state)
  const dest = sessionFile(state, session)
  const temporary = dest + '-' + randomUUID()
  writeFileSync(temporary, readNotes(root, ['docs/PROGRESS.md','AGENTS.md','docs/DESIGN_SYSTEM.md','docs/ANIMATION_STORYBOARD.md']), {mode:0o600})
  renameSync(temporary, dest)
}

export function ownership(event, state = stateRoot) {
  const role = event.agent_type
  if (!Object.hasOwn(roles, role)) return 'Review and report by default. Before editing, obtain a distinct file assignment from the parent and confirm it does not intersect another active assignment.'
  ensureState(state)
  const claim = path.join(state, 'owner-' + role)
  const owner = hash(event.session_id + '\n' + event.agent_id)
  if (event.hook_event_name === 'SubagentStop') {
    if (existsSync(claim) && readFileSync(claim,'utf8') === owner) rmSync(claim)
    return ''
  }
  try { writeFileSync(claim, owner, {flag:'wx', mode:0o600}) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    if (readFileSync(claim,'utf8') !== owner) return 'This role already has an active owner. Work read-only and report findings to the parent until a distinct file assignment is confirmed.'
  }
  return roles[role] + ' Keep writes inside your assignment. Coordinate shared files with the parent before editing.'
}

export function stopDecision(event, items, result) {
  const blocked = items.filter(item => item.kind === 'BLOCKED')
  const todo = items.filter(item => item.kind === 'TODO')
  const issues = [...(result.status === 0 ? [] : [result.message]), ...todo.map(i => 'Unfinished: ' + i.text), ...blocked.map(i => 'Blocked: ' + i.text)]
  if (!issues.length) return {}
  const reason = issues.join('\n')
  if (event.stop_hook_active || (result.status !== 1 && !todo.length))
    return {systemMessage: 'Completion gate remains open. Report these outstanding items.\n' + reason}
  return {decision:'block', reason: 'Resolve the actionable items, update docs/PROGRESS.md and rerun the checks.\n' + reason}
}

export async function dispatch(event, {root = project, state = stateRoot} = {}) {
  const name = event.hook_event_name
  const session = String(event.session_id ?? 'local')
  if (name === 'PreToolUse') return preTool(event)
  if (name === 'SubagentStart') {
    const assigned = ownership(event,state)
    return outputContext(name, assigned + '\n' + readNotes(root))
  }
  if (name === 'SubagentStop') { ownership(event,state); return {} }
  if (name === 'PreCompact') { checkpoint(root,state,session); return {systemMessage:'Saved the project decisions, progress and handoff for this session.'} }
  if (name === 'SessionStart') {
    const {initializePostTool} = await import('./post-tool.mjs')
    await initializePostTool(event)
    const prior = sessionFile(state, session)
    const notes = readNotes(root)
    const open = workItems(readNotes(root,['docs/PROGRESS.md'])).map(item => item.kind + ': ' + item.text)
    return outputContext(name, [toolsReport(), notes, 'Open completion items: ' + (open.join('\n') || 'none'),
      existsSync(prior) ? 'Prior compaction checkpoint (current progress takes precedence):\n' + readFileSync(prior,'utf8').slice(0,14000) : ''].filter(Boolean).join('\n\n'))
  }
  if (name === 'PostToolUse') {
    const {postTool} = await import('./post-tool.mjs')
    const findings = await postTool(event)
    return findings ? outputContext(name,findings) : {}
  }
  if (name === 'Stop') {
    const report = run(process.execPath,[path.join(app,'scripts','quality-gate.mjs')],350000)
    const status = report.status === 0 ? 0 : report.status === 1 ? 1 : 2
    const message = report.stdout?.trim().slice(-2200) || 'Quality runner failed to finish. Run node scripts/quality-gate.mjs in sports-drink and inspect the prerequisites.'
    return stopDecision(event,workItems(readNotes(root,['docs/PROGRESS.md'])),{status,message})
  }
  return {}
}

export async function main() {
  let name = ''
  try {
    const parts = []
    let bytes = 0
    for await (const piece of process.stdin) {
      bytes += piece.length
      if (bytes > 16 * 1024 * 1024) throw Error()
      parts.push(piece)
    }
    const event = JSON.parse(Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/,''))
    name = event.hook_event_name
    console.log(JSON.stringify(await dispatch(event)))
  } catch {
    // A policy check that cannot inspect its input must not silently approve it.
    if (!name || name === 'PreToolUse') { process.stderr.write('Lifecycle input could not be inspected. Check the hook runner.'); process.exitCode = 2 }
    else if (name === 'Stop') console.log(JSON.stringify({systemMessage:'Completion gate blocked by a hook error. Run node scripts/quality-gate.mjs manually and report its result.'}))
    else { process.stderr.write('Project hook failed. Check the local hook tests and project dependencies.'); process.exitCode = 1 }
  }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await main()
