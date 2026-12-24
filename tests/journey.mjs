// Run against a production preview. Save the original site in a separate folder.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const out = resolve(process.argv[2] || '../docs/qa/v2')
const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4183'
const viewport = {width:1280, height:720}
await mkdir(out, {recursive:true})
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const issues = []
  async function prepare(page, address) {
    page.on('pageerror', error => issues.push(error.message))
    page.on('console', entry => { if(entry.type() === 'error') issues.push(entry.text()) })
    page.on('response', r => { if(r.status() >= 400) issues.push([r.status(),r.url()]) })
    await page.goto(address)
    await page.locator('.product-stage.is-live canvas').waitFor({timeout:60000})
    await page.evaluate(() => document.fonts.ready)
  }
  const page = await browser.newPage({viewport})
  await prepare(page,url+'/?debug')
  const spans = await page.locator('main section[id]').evaluateAll(els => els.map(el => el.getBoundingClientRect().top+scrollY))
  const stops = Array.from({length:25},(_,i) => i/4)
  for(let i=1; i<=6; i++) {
    stops.push(i-.02)
    if(i<6) stops.push(i+.02)
  }
  stops.sort((a,b) => a-b)
  const poses = {}
  const samples = []
  let maxReverseError = 0
  for(const [direction,sequence] of [['forward',stops],['reverse',[...stops].reverse()]]) {
    for(const p of sequence) {
      const i = Math.floor(p)
      const y = spans[i]+(p-i)*((spans[i+1] ?? spans[i])-spans[i])
      await page.evaluate(y => scrollTo({top:y,behavior:'instant'}),y)
      await page.waitForFunction(p => {
        const pose = document.querySelector('canvas')?.getAttribute('data-pose')
        return pose && Math.abs(JSON.parse(pose).p-p)<.002
      },p)
      await page.waitForTimeout(450)
      const pose = JSON.parse(await page.locator('canvas').getAttribute('data-pose'))
      const values = [...pose.position,...pose.rotation,...pose.camera,pose.scale,pose.fov,pose.flow,pose.peel,pose.capScale]
      if(direction==='forward') poses[p]=values
      else maxReverseError=Math.max(maxReverseError,...values.map((v,j)=>Math.abs(v-poses[p][j])))
      if(pose.flow>.0001 && Math.hypot(...pose.mouth.map((v,j)=>v-pose.streamStart[j]))>.001) throw Error('Disconnected stream at '+p)
      if(Number.isInteger(p) && direction==='forward') samples.push({p,drawCalls:pose.draws,triangles:pose.triangles,textures:pose.textures,dpr:pose.dpr})
      await page.screenshot({path:resolve(out,direction+'-'+p.toFixed(2)+'.jpg'),type:'jpeg',quality:78})
    }
  }
  const renderer = await page.evaluate(() => {
    const gl=document.querySelector('canvas').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  })
  await page.close()
  const film = await browser.newPage({viewport,recordVideo:{dir:out,size:{width:960,height:540}}})
  await prepare(film,url)
  await film.waitForTimeout(800)
  for(const id of ['explore','anatomy','liquid','pour','flavors','finish']) {
    await film.locator('#'+id).evaluate(async el => {
      const from=scrollY, to=el.getBoundingClientRect().top+from
      const start=performance.now()
      await new Promise(done => {
        const move = time => {
          const t=Math.max(0,Math.min(1,(time-start)/1800))
          scrollTo({top:from+(to-from)*t*t*(3-2*t),behavior:'instant'})
          if(t<1) requestAnimationFrame(move)
          else done()
        }
        requestAnimationFrame(move)
      })
    })
    await film.waitForTimeout(550)
    if(id==='flavors') for(const name of ['Blood Orange','Blackcurrant']) {
      await film.getByRole('button',{name}).click()
      await film.waitForTimeout(1000)
    }
  }
  const video=film.video()
  await film.close()
  await video.saveAs(resolve(out,'journey.webm'))
  await video.delete()
  await writeFile(resolve(out,'run.json'),JSON.stringify({browser:browser.version(),renderer,viewport,issues,stops,maxReverseError,samples},null,2)+'\n')
  if(issues.length || maxReverseError>.002) throw Error('Review capture run.json')
} finally {
  await browser.close()
}
