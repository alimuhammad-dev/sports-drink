import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { initializePostTool, postTool } from './post-tool.mjs'

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'paceform-validator-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  async function put(name, bytes) {
    const file = path.join(root, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, bytes)
  }
  return { root, put, event: { session_id: 'test', tool_name: 'Bash' } }
}

test('only new and changed working files are checked, including shell writes and untracked TSX', async t => {
  const { root, put, event } = await fixture(t)
  await put('src/old.css', '.already-broken {')
  await initializePostTool(event, root)
  await put('src/button.tsx', 'const broken: = <button />')
  await put('src/button.css', '.button { color: red')
  await put('.env.secret.ts', 'confidential-content')
  await put('node_modules/other/src/ignored.ts', 'const broken: =')
  const message = await postTool(event, root)
  assert.match(message, /button\.tsx: TS\d+ syntax at line 1/)
  assert.match(message, /button\.css: CSS syntax at line 1/)
  assert.doesNotMatch(message, /old\.css|ignored\.ts|\.env|confidential-content/)
  assert.equal(await postTool(event, root), '')
  await put('src/button.tsx', 'export default function Button() { return <button /> }')
  await put('src/button.css', '.button { color: red }')
  assert.equal(await postTool(event, root), '')
})

test('recognizes shader errors in separate modules and embedded Three.js source', async t => {
  const { root, put, event } = await fixture(t)
  await initializePostTool(event, root)
  await put('src/invalid.frag', 'void main() { gl_FragColor = vec4(1.);')
  await put('src/shader.ts', 'export const liquidVertex = `uniform vec3 tint;`')
  const message = await postTool(event, root)
  assert.match(message, /invalid.frag: unclosed GLSL delimiter/)
  assert.match(message, /shader.ts: shader entry point/)
  await put('src/invalid.frag', 'void main() { gl_FragColor = vec4(1.); }')
  await put('src/shader.ts', 'export const liquidVertex = `void main() { gl_Position = vec4(0.); }`')
  assert.equal(await postTool(event, root), '')
})

test('checks model containers, asset budgets and texture signatures', async t => {
  const { root, put, event } = await fixture(t)
  await put('public/product/huge.glb', Buffer.alloc(2 * 1024 ** 2 + 1))
  await put('public/product/model.glb', 'incorrect magic')
  await put('public/product/bottle.webp', 'invalid content')
  await put('public/product/valid.gltf', JSON.stringify({asset: { version: '2.0' }}))
  // A hook installed during an existing session also handles its first event.
  const message = await postTool(event, root)
  assert.match(message, /huge.glb: review transfer size/)
  assert.match(message, /model.glb: invalid glTF/)
  assert.match(message, /bottle.webp: texture signature/)
  assert.doesNotMatch(message, /invalid content|valid.gltf/)
})

test('same-size rewrites are detected and sessions keep independent baselines', async t => {
  const { root, put, event } = await fixture(t)
  const second = { session_id: 'another-session' }
  await put('src/app.css', 'a{}')
  await initializePostTool(event, root)
  await initializePostTool(second, root)
  await put('src/app.css', 'a{{')
  assert.match(await postTool(event, root), /CSS syntax/)
  assert.match(await postTool(second, root), /CSS syntax/)
})
