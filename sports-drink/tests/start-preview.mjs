import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

// Keep the listener in the runner process so teardown also completes on Windows.
export default async function startPreview() {
  const cwd = fileURLToPath(new URL('../', import.meta.url))
  const options = { cwd, stdio: 'inherit', windowsHide: true }
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-b'], options)
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], options)
  const server = await preview({ root: cwd, preview: { host: '127.0.0.1', port: 0, open: false } })
  process.env.PACEFORM_PREVIEW_PORT = String(server.httpServer.address().port)
  return () => server.close()
}
