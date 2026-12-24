import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const variants = [
  ['yuzu-lime', 'YUZU + LIME', '#cefa40', '#94c822'],
  ['blood-orange', 'BLOOD ORANGE', '#ff7447', '#da462a'],
  ['blackcurrant', 'BLACKCURRANT', '#d4a9ff', '#a275cf'],
]
function canvas(w,h) {
  const c=document.createElement('canvas'); c.width=w; c.height=h; return c
}
function texture(c) {
  const map=new T.CanvasTexture(c); map.colorSpace=T.SRGBColorSpace; map.anisotropy=8; return map
}
function labelArt([,flavor,base,shade]) {
  const c=canvas(1536,1024), g=c.getContext('2d'), ink='#171c10'
  g.fillStyle=base; g.fillRect(0,0,c.width,c.height)
  // Diagonal die-cut blocks wrap around the shoulder and the side seam.
  g.fillStyle=shade
  for(let j=-1;j<7;j++){
    const x=j*330;g.beginPath();g.moveTo(x,0);g.lineTo(x+155,0);g.lineTo(x-180,310);g.lineTo(x-335,310);g.fill()
  }
  g.fillStyle=ink
  function text(str,x,y,size,font='Arial',weight=700,align='left'){
    g.font=weight+' '+size+'px '+font;g.textAlign=align;g.fillText(str,x,y)
  }
  text('P / F     •     MOTION LAB',768,76,19,'Arial',700,'center')
  g.fillRect(562,95,415,3)
  // Condensed oblique identity, normalized to a specific physical print area.
  for(const [word,baseline] of [['PACE',472],['FORM',710]]) {
    g.save(); g.translate(768,baseline); g.transform(1,0,-.12,1,0,0)
    g.font='250px Impact, "Arial Black", sans-serif';g.textAlign='center'
    const w=g.measureText(word).width;g.scale(458/w,1.18);g.fillText(word,0,0);g.restore()
  }
  text('SPORTS DRINK',769,785,37,'Arial',900,'center')
  g.fillRect(569,821,398,3)
  text(flavor,768,896,36,'Arial',900,'center')
  text('PACEFORM   /   FLAVOR SERIES',768,953,17,'monospace',700,'center')
  for(const side of [345,1191]){
    g.save();g.translate(side,698);g.rotate(-Math.PI/2)
    text('P A C E F O R M     /     F I E L D   S E R I E S',0,0,18,'monospace');g.restore()
    for(let j=0;j<19;j++)g.fillRect(side-19,780+j*4,38,j%3===0?2:1)
  }
  g.fillRect(0,0,200,1024); g.fillStyle=base
  g.save();g.translate(125,900);g.rotate(-Math.PI/2);text('P / F     PRODUCT DESIGN STUDY',0,0,36);g.restore()
  return c
}
function environment(){
  const c=canvas(512,256),g=c.getContext('2d');g.fillStyle='#14181c';g.fillRect(0,0,512,256)
  for(const [x,y,w,h,color] of [[56,35,32,145,'#ffffff'],[163,58,13,95,'#8d9a9d'],[260,80,30,60,'#343e44'],[322,12,62,117,'#eeeeef'],[421,38,10,154,'#ffffff'],[456,52,6,121,'#758582']]){
    g.shadowBlur=12;g.shadowColor=color;g.fillStyle=color;g.fillRect(x,y,w,h)
  }
  return c
}
function shell(profile,steps,detail=()=>0){
  const coords=[],uv=[],idx=[]
  for(let j=0;j<profile.length;j++){
    const [y,r]=profile[j]
    for(let i=0;i<=steps;i++){
      const u=i/steps,a=(u-.5)*Math.PI*2,rad=r+detail(a,y)
      coords.push(rad*Math.sin(a),y,rad*Math.cos(a)); uv.push(u,(y-profile[0][0])/(profile.at(-1)[0]-profile[0][0]))
      if(j&&i){const b=j*(steps+1)+i;idx.push(b-steps-2,b-steps-1,b,b-steps-2,b,b-1)}
    }
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(coords,3));geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geom.setIndex(idx);geom.computeVertexNormals();return geom
}
function build(){
  const group=new T.Group()
  function part(name,geo,color,rough,metal){
    const mat=new T.MeshStandardMaterial({color,roughness:rough,metalness:metal})
    const mesh=new T.Mesh(geo,mat);mesh.name=name;group.add(mesh);return mesh
  }
  const body=[[-1.49,.02],[-1.5,.40],[-1.495,.49],[-1.47,.55],[-1.42,.595],[-1.35,.61],[-1.28,.613],[-1.245,.595],[-1.215,.597],[-1.18,.613],[-1.12,.613],[-1.08,.592],[-1.045,.585],[.68,.585],[.725,.601],[.76,.612],[.82,.611],[.848,.594],[.87,.599],[.90,.612],[.94,.607],[1.0,.588],[1.06,.55],[1.14,.483],[1.23,.386],[1.3,.30],[1.34,.263],[1.43,.255],[1.44,.251],[1.44,.216],[1.425,.210],[1.31,.207]]
  part('smoked_pet',shell(body,96,(a,y)=>y>1&&y<1.31?.006*Math.cos(10*a):0),'#2a3030',.25,.13)
  part('neck_band',shell([[1.32,.26],[1.332,.31],[1.36,.314],[1.38,.267],[1.40,.263]],72),'#1c2221',.24,.32)
  part('seal',shell([[1.376,.262],[1.388,.29],[1.42,.294],[1.427,.268]],64),'#8b9390',.28,.36)
  part('cap',shell([[1.424,.267],[1.435,.31],[1.452,.324],[1.471,.321],[1.605,.321],[1.636,.314],[1.649,.292],[1.653,.253],[1.646,.232],[1.646,.001]],240,(a,y)=>y>=1.47&&y<=1.61?.011*Math.cos(60*a):0),'#242927',.49,.08)
  // Small molded beads follow the PET surface. Merging keeps them in one draw.
  let seed=3621
  function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
  const beads=[]
  for(let i=0;i<210;i++){
    const a=(rand()-.5)*Math.PI*2,y=-1.39+rand()*2.65
    let k=1;while(k<body.length-1 && body[k][0]<y)k++
    const [ya,ra]=body[k-1],[yb,rb]=body[k],r=y> -1.05&&y<.68?.591:ra+(rb-ra)*((y-ya)/(yb-ya||1))
    const size=.0035+.012*Math.pow(rand(),3),geo=new T.SphereGeometry(size,6,4)
    geo.scale(1,1.38,.49);geo.rotateY(a);geo.translate(Math.sin(a)*r,y,Math.cos(a)*r);beads.push(geo)
  }
  part('condensation',mergeGeometries(beads),'#9bada0',.13,.62)
  const label=part('printed_wrap',shell([[-1.055,.591],[.705,.591]],96),'white',.55,.035)
  label.material.side=T.DoubleSide
  return {group,label}
}
export async function generate(emit){
  const envArt=environment(),env=texture(envArt);env.mapping=T.EquirectangularReflectionMapping
  await emit('studio.webp',envArt.toDataURL('image/webp',.97))
  const {group,label}=build()
  // Labels ship separately so switches reuse the same geometry and model.
  const binary=await new GLTFExporter().parseAsync(group,{binary:true})
  const b64=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(new Blob([binary]))})
  await emit('bottle.glb',b64)
  const scene=new T.Scene();scene.environment=env;scene.environmentIntensity=1.65
  const key=new T.DirectionalLight('#fff6de',2);key.position.set(-3,4,5);scene.add(key)
  const rim=new T.DirectionalLight('#d4eeff',3);rim.position.set(3,2,-2);scene.add(rim)
  scene.add(new T.AmbientLight('#ffffff',.48))
  const hero=new T.Group();hero.add(group);hero.rotation.set(.035,-.12,-.235);scene.add(hero)
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(660,840);renderer.setClearColor(0,0)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05
  const camera=new T.PerspectiveCamera(31,660/840,.1,40);camera.position.set(0,.14,6.6);camera.lookAt(0,.07,0)
  for(const variant of variants){
    const art=labelArt(variant),map=texture(art)
    await emit(variant[0]+'-label.webp',art.toDataURL('image/webp',.93))
    label.material.map=map; label.material.needsUpdate=true;renderer.render(scene,camera)
    await emit(variant[0]+'.webp',renderer.domElement.toDataURL('image/webp',.94))
    map.dispose()
  }
  renderer.dispose()
}
