import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { delimiter } from 'node:path'

const cli = resolve('node_modules/lint-staged/bin/lint-staged.js')
const result = spawnSync(process.execPath, [cli, '--cwd', '.', '--config', '.lintstagedrc.json'], {
  stdio: 'inherit',
  env: { ...process.env, PATH: resolve('node_modules/.bin') + delimiter + process.env.PATH },
  timeout: 120_000,
})
if (result.error) console.error('Staged checks failed. Inspect git status and rerun node scripts/staged.mjs.')
process.exitCode = result.status ?? 1
