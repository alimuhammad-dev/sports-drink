import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { dispatch, ownership, preTool, stopDecision, workItems } from './lifecycle.mjs'

const tool = command => preTool({tool_name:'Bash',tool_input:{command}})
test('ordinary operations defer to Codex permissions; unsafe operations return an unquoted denial', () => {
  for (const cmd of ['git status', 'npm run build','Get-Content .env.example']) assert.deepEqual(tool(cmd),{})
  for (const cmd of ['git reset --hard','git clean -fd','Remove-Item -LiteralPath work -Recurse','cat .env.local','Get-Content .aws/credentials','Get-ChildItem Env:', 'echo $env:EXAMPLE_API_KEY','printenv']) {
    const result = tool(cmd)
    assert.equal(result.hookSpecificOutput.permissionDecision,'deny')
    assert.ok(!JSON.stringify(result).includes(cmd))
  }
  const edit = preTool({tool_name:'apply_patch',tool_input:{command:'*** Update File: .env.production\n@@\n+example'}})
  assert.equal(edit.hookSpecificOutput.permissionDecision,'deny')
  assert.deepEqual(preTool({tool_name:'apply_patch',tool_input:{command:'*** Update File: docs/guide.md\n@@\n+Avoid cat .env'}}),{})
  assert.equal(preTool({tool_name:'mcp__files__read',tool_input:{path:'x/id_rsa'}}).hookSpecificOutput.permissionDecision,'deny')
})

test('completion distinguishes success, unfinished work, external blockers and an already continued turn', () => {
  const pass = {status:0}, fail = {status:1,message:'ESLint failed.'}, missing = {status:2,message:'Browser missing.'}
  assert.deepEqual(stopDecision({},[],pass),{})
  assert.equal(stopDecision({},[],fail).decision,'block')
  assert.equal(stopDecision({stop_hook_active:true},[],fail).decision,undefined)
  assert.match(stopDecision({},[],missing).systemMessage,/Browser missing/)
  const items = workItems('Historical issue\n## Completion gate\n- [x] TODO: done\n- [ ] TODO: fix selection\n- [ ] BLOCKED: permission needed\n## Notes\n- [ ] TODO: unrelated')
  assert.equal(items.length,2)
  assert.equal(stopDecision({},items,pass).decision,'block')
  assert.match(stopDecision({},items.slice(1),pass).systemMessage,/permission needed/)
})

test('known roles claim once, duplicate owners receive a read-only assignment and release is owner-only', t => {
  const state = mkdtempSync(path.join(tmpdir(),'paceform-ownership-'))
  t.after(()=>rmSync(state,{recursive:true,force:true}))
  const base = {agent_type:'product_artist',session_id:'fixture',agent_id:'a'}
  assert.match(ownership(base,state),/Own sports-drink/)
  assert.match(ownership(base,state),/Own sports-drink/)
  assert.match(ownership({...base,agent_id:'b'},state),/read-only/)
  ownership({...base,agent_id:'b',hook_event_name:'SubagentStop'},state)
  assert.match(ownership({...base,agent_id:'b'},state),/read-only/)
  ownership({...base,hook_event_name:'SubagentStop'},state)
  assert.match(ownership({...base,agent_id:'b'},state),/Own sports-drink/)
})

test('compaction captures curated notes without reading transcripts and withholds secret-shaped documents', async t => {
  const root = mkdtempSync(path.join(tmpdir(),'paceform-context-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(path.join(root,'docs'))
  writeFileSync(path.join(root,'AGENTS.md'),'Shared decisions')
  writeFileSync(path.join(root,'docs/PROGRESS.md'),'Completed tasks and outstanding issues')
  writeFileSync(path.join(root,'docs/DESIGN_SYSTEM.md'),'token=' + 'synthetic-fixture-value')
  const state = path.join(root,'state')
  await dispatch({hook_event_name:'PreCompact',session_id:'../../unsafe',transcript_path:'ignored'}, {root,state})
  const files = readdirSync(state)
  assert.equal(files.length,1)
  const notes = readFileSync(path.join(state,files[0]),'utf8')
  assert.match(notes,/Shared decisions/)
  assert.match(notes,/outstanding issues/)
  assert.doesNotMatch(notes,/synthetic-fixture-value/)
})
