import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as T from "three";
import { citrusTexture, smooth, variants } from "./sceneArt";

type Props = { progress: { current: number }; weights: T.Vector3 };

function FlavorFruit({ flavor, texture }: { flavor: number; texture: T.Texture | null }) {
  if (flavor === 2)
    return (
      <group>
        {[
          [0, 0, 0],
          [0.21, 0.16, -0.08],
          [-0.16, 0.19, -0.07],
          [0.1, 0.3, -0.13],
        ].map(([x, y, z], i) => (
          <mesh key={i} position={[x, y, z]}>
            <sphereGeometry args={[0.18, 16, 12]} />
            <meshStandardMaterial color="#422b52" roughness={0.32} />
          </mesh>
        ))}
      </group>
    );
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.36, 0.36, 0.07, 48, 1, true]} />
        <meshStandardMaterial color={variants[flavor].rind} roughness={0.65} />
      </mesh>
      <mesh position-z={0.036}>
        <circleGeometry args={[0.36, 48]} />
        <meshStandardMaterial
          map={texture}
          roughness={0.48}
          side={T.DoubleSide}
        />
      </mesh>
      <mesh position-z={-0.036} rotation-y={Math.PI}>
        <circleGeometry args={[0.36, 48]} />
        <meshStandardMaterial map={texture} roughness={0.48} />
      </mesh>
    </group>
  );
}

export default function SceneEffects({ progress, weights }: Props) {
  const citrus = useMemo(() => [citrusTexture(0), citrusTexture(1)], []);
  useEffect(() => () => citrus.forEach((texture) => texture.dispose()), [citrus]);
  const fruit = useRef<T.Group>(null),
    track = useRef<T.Group>(null);
  const lanes = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        const points = Array.from({ length: 45 }, (_, j) => {
          const x = (j - 22) / 6;
          return new T.Vector3(
            x,
            -0.89 - i * 0.13 + x * 0.17 + x * x * 0.1,
            -1.55 - i * 0.05,
          );
        });
        return new T.BufferGeometry().setFromPoints(
          points.flatMap((p, j) => (j ? [points[j - 1], p] : [])),
        );
      }),
    [],
  );
  useEffect(
    () => () => {
      lanes.forEach((g) => g.dispose());
    },
    [lanes],
  );
  useFrame(() => {
    const p = progress.current;
    const showingFruit = smooth(4.62, 5, p) * (1 - smooth(5.58, 5.95, p));
    fruit.current!.visible = showingFruit > 0.001;
    fruit.current!.scale.setScalar(showingFruit);
    fruit.current!.rotation.z = 0.16 * (p - 5);
    fruit.current!.children.forEach((pair, index) => {
      const weight = weights.getComponent(index);
      pair.visible = weight > 0.003;
      pair.scale.setScalar(weight);
    });
    track.current!.visible = p > 5.55;
    track.current!.scale.setScalar(smooth(5.55, 6, p));
  });
  return (
    <>
      <group ref={fruit} visible={false}>
        {variants.map((variant, index) => (
          <group key={variant.slug}>
            <group
              position={[-0.86, 0.7, -0.3]}
              rotation={[-0.12, -0.4, -0.35]}
            >
              <FlavorFruit flavor={index} texture={citrus[index] ?? null} />
            </group>
            <group
              position={[0.88, -0.69, 0.12]}
              rotation={[0.45, 0.28, 0.48]}
              scale={0.8}
            >
              <FlavorFruit flavor={index} texture={citrus[index] ?? null} />
            </group>
          </group>
        ))}
      </group>
      <group ref={track} visible={false}>
        {lanes.map((geometry, i) => (
          <lineSegments key={i} geometry={geometry}>
            <lineBasicMaterial color="#9ea97e" transparent opacity={0.45} />
          </lineSegments>
        ))}
      </group>
    </>
  );
}
