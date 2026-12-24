import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import husky from 'husky'

const app = dirname(dirname(fileURLToPath(import.meta.url)))
const options = { cwd: app, encoding: 'utf8', timeout: 5000 }
const git = (...args) => execFileSync('git', args, options).trim()
const root = git('rev-parse', '--show-toplevel')
const folder = relative(root, join(app, '.husky')).replaceAll('\\', '/')
const configured = spawnSync('git', ['config', '--get', 'core.hooksPath'], options)
if (configured.status !== 0 && configured.status !== 1) throw Error('Cannot inspect Git hook configuration.')
if (configured.status === 0 && configured.stdout.trim() !== folder + '/_') {
  throw Error('An existing core.hooksPath is in use. Integrate the PACEFORM pre-commit and pre-push scripts with that hook manager.')
}
if (configured.status === 1) {
  const defaults = git('rev-parse', '--path-format=absolute', '--git-path', 'hooks')
  const entries = readdirSync(defaults, { withFileTypes: true, throwIfNoEntry: false }) ?? []
  if (entries.some(entry => !entry.name.endsWith('.sample') && !entry.name.startsWith('.'))) {
    throw Error('Existing Git hooks found. Review and integrate them before activating Husky.')
  }
}
process.chdir(root)
const message = husky(folder)
if (message) throw Error(message)
console.log('Activated project Git hooks at ' + folder)
