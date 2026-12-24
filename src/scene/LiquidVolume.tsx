import { useMemo, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import { liquidVertex, liquidFragment } from "./sceneArt";

// Interior profile in bottle coordinates, from the base to the level surface.
const liquidProfile = [
  [0.43, -1.46], [0.555, -1.40], [0.575, -1.30], [0.565, -1.05],
  [0.565, 0.68], [0.585, 0.77], [0.575, 0.85], [0.592, 0.91],
  [0.57, 1.0], [0.55, 1.031], [0.543, 1.033], [0.535, 1.028], [0, 1.028],
].map(([radius, height]) => new T.Vector2(radius, height));

function TransitBubbles() {
  const ref = useRef<T.InstancedMesh>(null);
  useLayoutEffect(() => {
    const dummy = new T.Object3D();
    for (let i = 0; i < 60; i++) {
      const phi = i * 2.39996;
      const r = 0.1 + (i % 17) / 50;
      dummy.position.set(
        Math.cos(phi) * r,
        0.72 + ((i * 13) % 47) / 160,
        Math.sin(phi) * r,
      );
      dummy.scale.setScalar(0.002 + (i % 8) * 0.0012);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 60]}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial color="#d9e898" roughness={0.16} metalness={0.18} />
    </instancedMesh>
  );
}

type Props = {
  studio: T.Texture;
  tint: T.Color;
  progress: { current: number };
};

export default function LiquidVolume({ studio, tint, progress }: Props) {
  const material = useRef<T.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      studio: { value: studio },
      tint: { value: tint },
      travel: { value: 0 },
    }),
    [studio, tint],
  );
  useFrame(() => {
    material.current!.uniforms.travel.value = progress.current - 2.5;
  });
  return (
    <>
      <mesh>
        <latheGeometry args={[liquidProfile, 64]} />
        <shaderMaterial
          ref={material}
          uniforms={uniforms}
          vertexShader={liquidVertex}
          fragmentShader={liquidFragment}
          transparent
          depthWrite={false}
        />
      </mesh>
      <TransitBubbles />
    </>
  );
}
