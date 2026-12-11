import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as T from 'three'
import { citrusTexture, liquidFragment, liquidVertex, smooth, variants } from './sceneArt'

type Props = { progress: { current: number }, flavor: number, studio: T.Texture }

function FlavorFruit({ flavor }: { flavor: number }) {
  const texture = useMemo(() => flavor === 2 ? null : citrusTexture(flavor), [flavor])
  useEffect(() => () => {texture?.dispose()}, [texture])
  if (flavor === 2) return <group>
    {[[0,0,0],[.21,.16,-.08],[-.16,.19,-.07],[.1,.3,-.13]].map(([x,y,z],i) =>
      <mesh key={i} position={[x,y,z]}><sphereGeometry args={[.18,16,12]}/><meshStandardMaterial color="#422b52" roughness={.32}/></mesh>)}
  </group>
  return <group>
    <mesh rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.36,.36,.07,48,1,true]}/><meshStandardMaterial color={variants[flavor].rind} roughness={.65}/></mesh>
    <mesh position-z={.036}><circleGeometry args={[.36,48]}/><meshStandardMaterial map={texture} roughness={.48} side={T.DoubleSide}/></mesh>
    <mesh position-z={-.036} rotation-y={Math.PI}><circleGeometry args={[.36,48]}/><meshStandardMaterial map={texture} roughness={.48}/></mesh>
  </group>
}

function TransitBubbles() {
  const ref = useRef<T.InstancedMesh>(null)
  useLayoutEffect(() => {
    const dummy = new T.Object3D()
    for(let i = 0; i < 60; i++) {
      const phi = i * 2.39996
      const r = .24 + (i % 17) / 11
      dummy.position.set(Math.cos(phi)*r, -1.8 + (i*13 % 47) / 13, Math.sin(phi)*r)
      dummy.scale.setScalar(.01 + (i%8)*.006)
      dummy.updateMatrix()
      ref.current!.setMatrixAt(i, dummy.matrix)
    }
    ref.current!.instanceMatrix.needsUpdate = true
  }, [])
  return <instancedMesh ref={ref} args={[undefined,undefined,60]}>
    <sphereGeometry args={[1,8,6]}/><meshStandardMaterial color="#d9e898" roughness={.16} metalness={.7}/>
  </instancedMesh>
}

export default function SceneEffects({ progress, flavor, studio }: Props) {
  const liquid = useRef<T.Mesh>(null), bubbles = useRef<T.Group>(null), fruit = useRef<T.Group>(null)
  const track = useRef<T.Group>(null)
  const liquidMaterial = useRef<T.ShaderMaterial>(null)
  const uniforms = useMemo(() => ({studio: {value: studio}, travel: {value: 0}, alpha: {value: 0}, tint: {value: new T.Color()}}), [studio])
  const lanes = useMemo(() => [0,1,2,3].map(i => {
    const points = Array.from({length:45}, (_,j) => {
      const x = (j-22)/6
      return new T.Vector3(x, -.89-i*.13+x*.17+x*x*.10, -1.55-i*.05)
    })
    return new T.BufferGeometry().setFromPoints(points.flatMap((p,j) => j ? [points[j-1],p] : []))
  }), [])
  useEffect(() => () => {lanes.forEach(g=>g.dispose())}, [lanes])
  useFrame(() => {
    const p = progress.current
    const inside = smooth(2.48,2.94,p)*(1-smooth(3.24,3.72,p))
    liquid.current!.visible = bubbles.current!.visible = inside > .001
    liquidMaterial.current!.uniforms.alpha.value = inside
    liquidMaterial.current!.uniforms.travel.value = p-2.5
    liquidMaterial.current!.uniforms.tint.value.set(variants[flavor].ink)
    bubbles.current!.rotation.y = p*.65
    bubbles.current!.position.z = (p-3)*1.2
    const showingFruit = smooth(4.62,5,p)*(1-smooth(5.58,5.95,p))
    fruit.current!.visible = showingFruit > .001
    fruit.current!.scale.setScalar(showingFruit)
    fruit.current!.rotation.z = .16*(p-5)
    track.current!.visible = p > 5.55
    track.current!.scale.setScalar(smooth(5.55,6,p))
  })
  return <>
    <mesh ref={liquid} visible={false} position-z={-1.7}>
      <planeGeometry args={[5.8,5.2]}/>
      <shaderMaterial ref={liquidMaterial} uniforms={uniforms} vertexShader={liquidVertex} fragmentShader={liquidFragment} transparent depthWrite={false}/>
    </mesh>
    <group ref={bubbles} visible={false}><TransitBubbles/></group>
    <group ref={fruit} visible={false}>
      <group position={[-.86,.7,-.3]} rotation={[-.12,-.4,-.35]}><FlavorFruit flavor={flavor}/></group>
      <group position={[.88,-.69,.12]} rotation={[.45,.28,.48]} scale={.8}><FlavorFruit flavor={flavor}/></group>
    </group>
    <group ref={track} visible={false}>
      {lanes.map((geometry,i)=><lineSegments key={i} geometry={geometry}><lineBasicMaterial color="#9ea97e" transparent opacity={.45}/></lineSegments>)}
    </group>
  </>
}
