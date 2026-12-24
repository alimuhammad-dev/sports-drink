import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const modules = {'/art.js':'scripts/product-art.mjs','/three.js':'node_modules/three/build/three.module.js','/three.core.js':'node_modules/three/build/three.core.js'}
const html='<script type="importmap">'+JSON.stringify({imports:{three:'/three.js','three/addons/':'/addons/'}})+'</script>'
const server=createServer(async(req,res)=>{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return}
  const file=modules[req.url]||(req.url.startsWith('/addons/')&&!req.url.includes('..')?'node_modules/three/examples/jsm/'+req.url.slice(8):null)
  if(!file){res.writeHead(404).end();return}
  try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(path.join(root,file)))}catch{res.writeHead(404).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser
try{
  await mkdir(path.join(root,'public/product'),{recursive:true})
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  await page.exposeFunction('saveProduct',async(name,url)=>{
    if(!/^[a-z-]+\.(glb|webp)$/.test(name))throw Error('Unexpected asset name')
    await writeFile(path.join(root,'public/product',name),Buffer.from(url.split(',')[1],'base64'))
    console.log(name)
  })
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.evaluate(async()=>{const {generate}=await import('/art.js');await generate(window.saveProduct)})
}finally{await browser?.close();server.close()}
