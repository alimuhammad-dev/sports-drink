import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = dirname(dirname(fileURLToPath(import.meta.url)))
const deadline = Date.now() + 300_000
const scratch = await mkdtemp(join(tmpdir(), 'paceform-quality-'))
const output = join(scratch, 'dist')
let server

function run(label, args, budget, rerun, extraEnv = {}) {
  console.log('Checking ' + label)
  return new Promise((resolveStage, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: app, env: { ...process.env, ...extraEnv }, windowsHide: true,
      detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    })
    let details = ''
    // Only classify failures. Raw compiler output and page snapshots can contain user data.
    const collect = chunk => { details = (details + chunk.toString()).slice(-24_000) }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      if (process.platform === 'win32') {
        spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 5000, windowsHide: true })
      } else {
        try { process.kill(-child.pid, 'SIGKILL') } catch { /* The stage already exited. */ }
      }
    }, Math.max(1, Math.min(budget, deadline - Date.now())))
    child.once('error', () => {
      clearTimeout(timer)
      reject(new Error(label + ' could not start. Run ' + rerun + ' from sports-drink/.', { cause: 2 }))
    })
    child.once('close', code => {
      clearTimeout(timer)
      if (!expired && code === 0) return resolveStage()
      const missingBrowser = /Executable doesn't exist|Host system is missing dependencies to run browsers/.test(details)
      const next = missingBrowser ? 'Install Playwright Chromium for this environment, then rerun npm run quality.' : 'Run ' + rerun + ' from sports-drink/ for diagnostics.'
      reject(new Error(label + (expired ? ' timed out. ' : ' failed. ') + next, { cause: missingBrowser ? 2 : 1 }))
    })
  })
}

try {
  const bins = { tsc: 'typescript/bin/tsc', eslint: 'eslint/bin/eslint.js', vite: 'vite/bin/vite.js', playwright: '@playwright/test/cli.js' }
  for (const [name, entry] of Object.entries(bins)) {
    bins[name] = join(app, 'node_modules', entry)
    if (!existsSync(bins[name])) throw new Error('Missing ' + name + '. Run npm ci in sports-drink/.', { cause: 2 })
  }
  await run('Hook protocol tests', ['--test', 'scripts/lifecycle.test.mjs', 'scripts/post-tool.test.mjs'], 45_000, 'npm run hooks:test')
  await run('TypeScript', [bins.tsc, '-b'], 60_000, 'npm run typecheck')
  await run('ESLint', [bins.eslint, '.', '--max-warnings=0'], 60_000, 'npm run lint')
  await run('Production bundle', [bins.vite, 'build', '--outDir', output], 90_000, 'npm run build')
  process.chdir(app)
  const { preview } = await import('vite')
  server = await preview({ build: { outDir: output }, preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'silent' })
  const port = server.httpServer.address().port
  await run('Playwright interactions', [bins.playwright, 'test', '--retries=0', '--global-timeout=155000', '--output', join(scratch, 'results')], 170_000, 'npm test', { PACEFORM_GATE_PORT: String(port) })
  console.log('Passed hook tests, types, lint, production build and Playwright.')
} catch (error) {
  console.error(error.cause === 1 || error.cause === 2 ? error.message : 'Quality infrastructure failed. Check local dependencies and loopback port availability, then rerun npm run quality.')
  process.exitCode = error.cause === 1 ? 1 : 2
} finally {
  await server?.close()
  if (dirname(scratch) === resolve(tmpdir()) && basename(scratch).startsWith('paceform-quality-')) {
    await rm(scratch, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 })
  }
}
