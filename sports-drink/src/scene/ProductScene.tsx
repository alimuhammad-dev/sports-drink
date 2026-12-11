import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as T from 'three'
import SceneEffects from './SceneEffects'
import { bendWrap, smooth, variants } from './sceneArt'

export interface ProductSceneProps {
  progress: { current: number }
  flavor: number
  onReady?: () => void
  onFailure?: () => void
}
const assetRoot = import.meta.env.BASE_URL + 'product/'

class RenderBoundary extends Component<{ children: ReactNode, onFailure?: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return {failed: true} }
  componentDidCatch() { this.props.onFailure?.() }
  render() { return this.state.failed ? null : this.props.children }
}

function Callout({ text, at, side }: { text: string, at: [number,number,number], side: number }) {
  const art = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 72
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#1b221a'
    pen.fillRect(0,0,384,72)
    pen.fillStyle = '#d4ff49'
    pen.font = 'bold 31px monospace'
    pen.textAlign = 'center'
    pen.fillText(text,192,47)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    return map
  }, [text])
  useEffect(() => () => art.dispose(), [art])
  return <group position={at}>
    <mesh position-x={side*.15}><boxGeometry args={[.3,.008,.008]}/><meshBasicMaterial color="#8b9a71"/></mesh>
    <mesh><sphereGeometry args={[.025,8,6]}/><meshBasicMaterial color="#b4da48"/></mesh>
    <sprite position-x={side*.53} scale={[.49,.092,1]}><spriteMaterial map={art} depthTest={false} toneMapped={false}/></sprite>
  </group>
}

function Choreography({ progress, flavor, onReady, onFailure }: ProductSceneProps) {
  const { scene: source } = useGLTF(assetRoot + 'bottle.glb')
  const [studioSource,...labels] = useTexture([assetRoot+'studio.webp', ...variants.map(v=>assetRoot+v.slug+'-label.webp')])
  const {gl, invalidate} = useThree()
  const studio = useMemo(() => {
    const map = studioSource.clone()
    map.mapping = T.EquirectangularReflectionMapping
    map.colorSpace = T.SRGBColorSpace
    map.needsUpdate = true
    return map
  }, [studioSource])
  useEffect(() => () => studio.dispose(), [studio])
  const model = useMemo(() => {
    const group = source.clone(true)
    const wrap = group.getObjectByName('printed_wrap') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    // Only the animated sheet and its material are mutable per scene instance.
    wrap.geometry = wrap.geometry.clone()
    wrap.material = wrap.material.clone()
    return {group,wrap,cap: group.getObjectByName('cap')!}
  }, [source])
  const bottle = useRef<T.Group>(null), pour = useRef<T.Group>(null), notes = useRef<T.Group>(null)
  const fill = useRef<T.Mesh>(null), stream = useRef<T.Mesh>(null), rim = useRef<T.DirectionalLight>(null)
  const lastPeel = useRef(-1)
  const pointer = useRef({x:0,y:0})
  const awakeUntil = useRef(0)
  const ready = useRef(false)
  const slowFrames = useRef(0)
  const scratch = useMemo(()=>({mouth:new T.Vector3(), end:new T.Vector3(), direction:new T.Vector3(), up:new T.Vector3(0,1,0), rimColor:new T.Color('#d4eeff')}),[])
  const textureSource = labels[flavor]
  const texture = useMemo(() => {
    const map = textureSource.clone()
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = Math.min(8,gl.capabilities.getMaxAnisotropy())
    map.needsUpdate = true
    return map
  }, [textureSource,gl])
  useEffect(() => () => texture.dispose(), [texture])
  const closure = useRef<T.Object3D | null>(null)
  useLayoutEffect(() => {
    model.wrap.material.setValues({map: texture})
    closure.current = model.cap
    invalidate()
  }, [texture,model,invalidate])
  useEffect(() => () => {model.wrap.geometry.dispose();model.wrap.material.dispose()}, [model])
  useEffect(() => {
    const wake = () => {awakeUntil.current = performance.now() + 250; invalidate()}
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      pointer.current.x = event.clientX/window.innerWidth-.5
      pointer.current.y = event.clientY/window.innerHeight-.5
      wake()
    }
    const loss = () => {onFailure?.()}
    gl.domElement.addEventListener('webglcontextlost',loss)
    window.addEventListener('scroll',wake,{passive:true})
    window.addEventListener('paceform:progress',wake)
    window.addEventListener('pointermove',move,{passive:true})
    return () => {
      gl.domElement.removeEventListener('webglcontextlost',loss)
      window.removeEventListener('scroll',wake)
      window.removeEventListener('paceform:progress',wake)
      window.removeEventListener('pointermove',move)
    }
  }, [gl,invalidate,onFailure])

  useFrame(({camera,size,viewport,setDpr},delta) => {
    // Count active frames only. Demand rendering intentionally pauses when idle.
    if (performance.now() < awakeUntil.current && delta < .6 && delta > .045) {
      if (++slowFrames.current >= 5 && viewport.dpr > .7) {
        setDpr(Math.max(.7, viewport.dpr * .75))
        slowFrames.current = 0
      }
    } else { slowFrames.current = 0 }
    const p = T.MathUtils.clamp(progress.current,0,6)
    const explore = smooth(.05,1.18,p)
    const unroll = smooth(1.28,1.98,p)*(1-smooth(2.14,2.72,p))
    const dive = smooth(2.35,2.96,p)*(1-smooth(3.14,3.78,p))
    const pouring = smooth(3.49,4.04,p)*(1-smooth(4.38,4.91,p))
    const finish = smooth(5.42,6,p)
    const object = bottle.current!
    const cam = camera as T.PerspectiveCamera
    const aspect = size.width / Math.max(1,size.height)
    const fov = 31 + Math.max(0,.61-aspect)*32 - dive*4 + unroll*3
    if(Math.abs(cam.fov-fov)>.001){cam.fov=fov;cam.updateProjectionMatrix()}
    cam.position.set(0,.14 + explore*.14 - pouring*.14,6.6 - dive*1.55)
    cam.lookAt(0,.07,0)
    object.visible = dive < .96
    object.position.set(-.12*unroll-.35*pouring, .05*explore+.62*pouring+dive*1.4, -dive*1.2)
    object.scale.setScalar(1 - unroll*.20 - pouring*.43 + dive*.20)
    object.rotation.set(.035 + pointer.current.y*.04, -.12+explore*Math.PI*2 + pointer.current.x*.065 - unroll*.12,
      -.235+.22*explore -1.99*pouring -.18*finish + pointer.current.x*.022)
    closure.current!.visible = pouring < .48
    closure.current!.position.y = .42 * Math.min(1,pouring*2)
    if(Math.abs(unroll-lastPeel.current)>.0001){bendWrap(model.wrap.geometry,unroll);lastPeel.current=unroll}
    notes.current!.visible = unroll>.75
    notes.current!.scale.setScalar(smooth(.75,.97,unroll))
    pour.current!.visible = pouring>.01
    const reveal = smooth(0,.57,pouring)
    pour.current!.scale.setScalar(reveal)
    // The stream starts at the actual transformed bottle mouth. Filling height
    // and length are functions of scroll position, preserving reverse playback.
    const filled = smooth(3.80,4.43,p)
    fill.current!.scale.y = .015 + .78*filled
    fill.current!.position.y = -1.31 + fill.current!.scale.y/2
    const {mouth,end,direction,up} = scratch
    object.updateWorldMatrix(true,false)
    mouth.set(0,1.40,0).applyMatrix4(object.matrixWorld)
    end.set(.47,-1.31+fill.current!.scale.y,.01)
    direction.subVectors(end,mouth)
    stream.current!.visible = pouring>.7 && p<4.49
    stream.current!.position.copy(mouth).lerp(end,.5)
    const thickness = smooth(.7,1,pouring)*(1-smooth(4.35,4.49,p))
    stream.current!.scale.set(.034*thickness,direction.length(),.034*thickness)
    stream.current!.quaternion.setFromUnitVectors(up,direction.normalize())
    rim.current!.color.set(variants[flavor].ink).lerp(scratch.rimColor,1-smooth(4.65,5,p))
    if (!ready.current) {ready.current = true;onReady?.()}
    if (performance.now() < awakeUntil.current) invalidate()
  })
  return <>
    <primitive object={studio} attach="environment"/>
    <ambientLight intensity={.48}/>
    <directionalLight position={[-3,4,5]} color="#fff6de" intensity={2}/>
    <directionalLight ref={rim} position={[3,2,-2]} color="#d4eeff" intensity={3}/>
    <group ref={bottle}><primitive object={model.group}/></group>
    <group ref={notes} visible={false}>
      <Callout text="01 / CLOSURE" at={[-.12,1.19,.38]} side={-1}/>
      <Callout text={['YUZU + LIME','BLOOD ORANGE','BLACKCURRANT'][flavor]} at={[-.52,-.79,.65]} side={-1}/>
      <Callout text="02 / WRAP" at={[.66,-.38,.82]} side={1}/>
    </group>
    <group ref={pour} visible={false}>
      <mesh position={[.47,-.82,.01]}><cylinderGeometry args={[.33,.27,1,48,1,true]}/><meshStandardMaterial color="#d3e6de" transparent opacity={.20} roughness={.16} metalness={.35} side={T.DoubleSide} depthWrite={false}/></mesh>
      <mesh position={[.47,-.32,.01]} rotation-x={Math.PI/2}><torusGeometry args={[.33,.009,8,48]}/><meshStandardMaterial color="#d5e0dd" roughness={.15}/></mesh>
      <mesh position={[.47,-1.31,.01]}><cylinderGeometry args={[.275,.26,.07,48]}/><meshStandardMaterial color="#a2aea7" transparent opacity={.46} metalness={.32}/></mesh>
      <mesh ref={fill} position-x={.47} position-z={.01}><cylinderGeometry args={[.30,.261,1,40]}/><meshStandardMaterial color={variants[flavor].ink} roughness={.22} transparent opacity={.85}/></mesh>
    </group>
    <mesh ref={stream} visible={false}><cylinderGeometry args={[.8,1,1,10]}/><meshStandardMaterial color={variants[flavor].ink} roughness={.15} transparent opacity={.8}/></mesh>
    <SceneEffects progress={progress} studio={studio} flavor={flavor}/>
  </>
}

export default function ProductScene(props: ProductSceneProps) {
  const narrow = window.matchMedia('(max-width: 700px)').matches
  return <RenderBoundary onFailure={props.onFailure}>
    <Canvas aria-hidden="true" frameloop="demand" dpr={narrow ? [1,1.15] : [1,1.6]}
      camera={{position:[0,.14,6.6],fov:31,near:.12,far:30}}
      gl={{alpha:true,antialias:!narrow,powerPreference:'high-performance'}}
      onCreated={({gl,scene,setDpr}) => {
        const context = gl.getContext()
        const info = context.getExtension('WEBGL_debug_renderer_info')
        if (info && /swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
          setDpr(.65)
        }
        scene.environmentIntensity = 1.65
        gl.setClearColor(0,0)
        gl.toneMapping = T.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
      }}>
      <Suspense fallback={null}><Choreography {...props}/></Suspense>
    </Canvas>
  </RenderBoundary>
}
