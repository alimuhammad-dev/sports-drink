import {
  Component,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as T from "three";
import { createStream, shapeStream } from "./pourGeometry";
import LiquidVolume from "./LiquidVolume";
import SceneEffects from "./SceneEffects";
import { bendWrap, smooth, variants } from "./sceneArt";

export interface ProductSceneProps {
  progress: { current: number };
  flavor: number;
  onReady?: () => void;
  onFailure?: () => void;
}
const assetRoot = import.meta.env.BASE_URL + "product/";
const fullTurn = Math.PI * 2;
// Finish the turn on either side of the pour before the stream appears or
// after it has cleared. Each chapter stop keeps its original facing.
const turnWindows = [
  [0.1, 0.9],
  [1.08, 1.72],
  [2.14, 2.86],
  [3.08, 3.48],
  [4.52, 4.98],
  [5.1, 5.9],
] as const;

class RenderBoundary extends Component<
  { children: ReactNode; onFailure?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure?.();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Callout({
  text,
  at,
  side,
}: {
  text: string;
  at: [number, number, number];
  side: number;
}) {
  const art = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 72;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#1b221a";
    pen.fillRect(0, 0, 384, 72);
    pen.fillStyle = "#d4ff49";
    pen.font = "bold 31px monospace";
    pen.textAlign = "center";
    pen.fillText(text, 192, 47);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  }, [text]);
  useEffect(() => () => art.dispose(), [art]);
  return (
    <group position={at}>
      <mesh position-x={side * 0.15}>
        <boxGeometry args={[0.3, 0.008, 0.008]} />
        <meshBasicMaterial color="#8b9a71" />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.025, 8, 6]} />
        <meshBasicMaterial color="#b4da48" />
      </mesh>
      <sprite position-x={side * 0.53} scale={[0.49, 0.092, 1]}>
        <spriteMaterial map={art} depthTest={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

function configureMaterials(
  model: {
    wrap: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    shell: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
  },
  blend: { maps: T.Texture[]; weights: T.Vector3 },
) {
  const material = model.wrap.material;
  material.setValues({ map: blend.maps[0] });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wrapB = { value: blend.maps[1] };
    shader.uniforms.wrapC = { value: blend.maps[2] };
    shader.uniforms.weights = { value: blend.weights };
    shader.fragmentShader =
      "uniform sampler2D wrapB, wrapC; uniform vec3 weights;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor *= gl_FrontFacing ? weights.x * texture2D(map,vMapUv) + weights.y * texture2D(wrapB,vMapUv) + weights.z * texture2D(wrapC,vMapUv) : vec4(.26,.29,.22,1.);",
      );
  };
  material.needsUpdate = true;
}

function Choreography({
  progress,
  flavor,
  onReady,
  onFailure,
}: ProductSceneProps) {
  const { scene: source } = useGLTF(assetRoot + "bottle.glb");
  const [studioSource, ...labels] = useTexture([
    assetRoot + "studio.webp",
    ...variants.map((v) => assetRoot + v.slug + "-label.webp"),
  ]);
  const { gl, scene, camera: viewCamera, invalidate } = useThree();
  const studio = useMemo(() => {
    const map = studioSource.clone();
    map.mapping = T.EquirectangularReflectionMapping;
    map.colorSpace = T.SRGBColorSpace;
    map.needsUpdate = true;
    return map;
  }, [studioSource]);
  useEffect(() => () => studio.dispose(), [studio]);
  const model = useMemo(() => {
    const group = source.clone(true);
    const wrap = group.getObjectByName("printed_wrap") as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
    // Only the animated sheet and its material are mutable per scene instance.
    wrap.geometry = wrap.geometry.clone();
    wrap.material = wrap.material.clone();
    const shell = group.getObjectByName("smoked_pet") as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >;
    shell.material = shell.material.clone();
    // Draw the smoked PET over the liquid and behind the opaque printed sleeve.
    shell.material.transparent = true;
    shell.renderOrder = 2;
    return { group, wrap, shell, cap: group.getObjectByName("cap")! };
  }, [source]);
  const bottle = useRef<T.Group>(null),
    revolvingBottle = useRef<T.Group>(null),
    pour = useRef<T.Group>(null),
    notes = useRef<T.Group>(null);
  const fill = useRef<T.Mesh>(null),
    stream = useRef<T.Mesh>(null),
    rim = useRef<T.DirectionalLight>(null);
  const lastPeel = useRef(-1);
  const pointer = useRef({ x: 0, y: 0 });
  const awakeUntil = useRef(0);
  const ready = useRef(false);
  const slowFrames = useRef(0);
  const scratch = useMemo(
    () => ({
      mouth: new T.Vector3(),
      end: new T.Vector3(),
      direction: new T.Vector3(),
      up: new T.Vector3(0, 1, 0),
      rimColor: new T.Color("#d4eeff"),
    }),
    [],
  );
  const label0 = labels[0],
    label1 = labels[1],
    label2 = labels[2];
  const blend = useMemo(() => {
    const maps = [label0, label1, label2].map((source) => {
      const map = source.clone();
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
      map.needsUpdate = true;
      return map;
    });
    return {
      maps,
      weights: new T.Vector3(1, 0, 0),
      target: new T.Vector3(1, 0, 0),
      color: new T.Color(),
      palette: variants.map((v) => new T.Color(v.ink)),
    };
  }, [label0, label1, label2, gl]);
  const inner = useRef<T.Group>(null);
  const shellMaterial = useRef(model.shell.material);
  const entryTime = useRef<number | null>(null);
  const streamGeometry = useMemo(() => createStream(), []);
  useEffect(() => () => streamGeometry.dispose(), [streamGeometry]);
  useLayoutEffect(() => {
    shellMaterial.current = model.shell.material;
    configureMaterials(model, blend);
    invalidate();
    return () => blend.maps.forEach((map) => map.dispose());
  }, [model, blend, invalidate]);
  useLayoutEffect(() => {
    blend.target.set(
      Number(flavor === 0),
      Number(flavor === 1),
      Number(flavor === 2),
    );
    invalidate();
  }, [flavor, blend, invalidate]);
  // Shader compilation does not upload maps. Warm the later chapters' small
  // canvas textures in separate idle callbacks so scrolling can interrupt.
  useEffect(() => {
    const warmShaders = () => {
      if (gl.extensions.has("KHR_parallel_shader_compile")) {
        void gl.compileAsync(scene, viewCamera).catch(() => {});
      }
    };
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(warmShaders, 200);
      return () => window.clearTimeout(timer);
    }
    const maps = new Map<T.CanvasTexture, T.MeshBasicMaterial>();
    scene.traverse((object) => {
      const material = (object as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>).material;
      if (material?.map instanceof T.CanvasTexture) maps.set(material.map, material);
    });
    const textures = maps.entries();
    const warmTexture = () => {
      const next = textures.next();
      if (next.done || gl.getContext().isContextLost()) return;
      const [texture, material] = next.value;
      if (material.map === texture) gl.initTexture(texture);
      idle = window.requestIdleCallback(warmTexture);
    };
    let idle = window.requestIdleCallback(() => {
      warmShaders();
      idle = window.requestIdleCallback(warmTexture);
    }, { timeout: 1400 });
    return () => window.cancelIdleCallback(idle);
  }, [gl, scene, viewCamera]);
  const debug = useMemo(
    () => new URLSearchParams(location.search).has("debug"),
    [],
  );
  const inspection = useRef<T.Group>(null);
  const fillMaterial = useRef<T.MeshStandardMaterial>(null);
  const streamMaterial = useRef<T.MeshStandardMaterial>(null);
  useEffect(
    () => () => {
      model.shell.material.dispose();
      model.wrap.geometry.dispose();
      model.wrap.material.dispose();
    },
    [model],
  );
  useEffect(() => {
    const wake = () => {
      awakeUntil.current = performance.now() + 250;
      invalidate();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer.current.x = event.clientX / window.innerWidth - 0.5;
      pointer.current.y = event.clientY / window.innerHeight - 0.5;
      wake();
    };
    const loss = () => {
      onFailure?.();
    };
    gl.domElement.addEventListener("webglcontextlost", loss);
    window.addEventListener("paceform:progress", wake);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      gl.domElement.removeEventListener("webglcontextlost", loss);
      window.removeEventListener("paceform:progress", wake);
      window.removeEventListener("pointermove", move);
    };
  }, [gl, invalidate, onFailure]);

  useFrame(({ camera, size, viewport, setDpr }, delta) => {
    // Count active frames only. Demand rendering intentionally pauses when idle.
    if (
      performance.now() < awakeUntil.current &&
      delta < 0.6 &&
      delta > 0.045
    ) {
      if (++slowFrames.current >= 5 && viewport.dpr > 0.7) {
        setDpr(Math.max(0.7, viewport.dpr * 0.75));
        slowFrames.current = 0;
      }
    } else {
      slowFrames.current = 0;
    }
    const p = T.MathUtils.clamp(progress.current, 0, 6);
    const transition = Math.min(Math.floor(p), turnWindows.length - 1);
    const [turnStart, turnEnd] = turnWindows[transition];
    const revolution = revolvingBottle.current!;
    revolution.rotation.y = fullTurn * (transition + smooth(turnStart, turnEnd, p));
    blend.weights.lerp(blend.target, 1 - Math.exp(-Math.min(delta, 0.04) * 10));
    if (blend.weights.distanceToSquared(blend.target) > 0.000001) invalidate();
    else blend.weights.copy(blend.target);
    blend.color.setRGB(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      const w = blend.weights.getComponent(i),
        c = blend.palette[i];
      blend.color.setRGB(
        blend.color.r + c.r * w,
        blend.color.g + c.g * w,
        blend.color.b + c.b * w,
      );
    }
    streamMaterial.current!.color.copy(blend.color);
    fillMaterial.current!.color.copy(blend.color);
    const macro = smooth(0.06, 0.98, p) * (1 - smooth(1.08, 1.82, p));
    const explore = smooth(0.05, 1.18, p);
    const unroll = smooth(1.28, 1.98, p) * (1 - smooth(2.14, 2.72, p));
    const dive = smooth(2.35, 2.96, p) * (1 - smooth(3.14, 3.78, p));
    shellMaterial.current.depthWrite = dive === 0;
    shellMaterial.current.opacity = 1 - 0.69 * dive;
    inner.current!.visible = dive > 0.0001;

    const pouring = smooth(3.49, 4.04, p) * (1 - smooth(4.38, 4.91, p));
    const finish = smooth(5.42, 6, p);
    const object = bottle.current!;
    const cam = camera as T.PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    const fov = 31 + Math.max(0, 0.61 - aspect) * 32 - dive * 4 + unroll * 3;
    if (Math.abs(cam.fov - fov) > 0.001) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.position.set(
      0,
      0.14 + explore * 0.14 - pouring * 0.14,
      6.35 - dive * 1.55 - macro * 0.36,
    );
    cam.lookAt(0, 0.07 + dive * 0.71, 0);
    object.visible = true;
    object.position.set(
      -0.12 * unroll - 0.35 * pouring,
      0.05 * explore + 0.62 * pouring + dive * 0.04,
      0,
    );
    object.scale.setScalar(1 - unroll * 0.2 - pouring * 0.43);
    object.rotation.set(
      (0.035 + pointer.current.y * 0.018) * (1 - dive),
      -0.12 + macro * 0.54 + pointer.current.x * 0.032 - unroll * 0.12,
      -0.235 +
        0.22 * explore -
        1.99 * pouring -
        0.18 * finish +
        pointer.current.x * 0.022 + dive * (0.015 - pointer.current.x * 0.022),
    );
    const opening = smooth(3.38, 3.87, p) * (1 - smooth(4.48, 4.9, p));
    const capScale = 1 - smooth(0.36, 0.99, opening);
    // GLB geometry is authored in bottle space. Scale about the cap centre.
    model.cap.scale.setScalar(capScale);
    model.cap.position.set(
      -0.2 * opening,
      1.54 * (1 - capScale) + 0.38 * opening,
      0.02 * opening,
    );
    inspection.current!.visible = macro > 0.15;
    inspection.current!.scale.setScalar(smooth(0.15, 0.78, macro));
    if (Math.abs(unroll - lastPeel.current) > 0.0001) {
      bendWrap(model.wrap.geometry, unroll);
      lastPeel.current = unroll;
    }
    notes.current!.visible = unroll > 0.75;
    notes.current!.scale.setScalar(smooth(0.75, 0.97, unroll));
    pour.current!.visible = pouring > 0.01;
    const reveal = smooth(0, 0.57, pouring);
    pour.current!.scale.setScalar(reveal);
    // The stream starts at the actual transformed bottle mouth. Filling height
    // and length are functions of scroll position, preserving reverse playback.
    const filled = smooth(3.8, 4.43, p);
    fill.current!.scale.y = 0.015 + 0.78 * filled;
    fill.current!.position.y = -1.31 + fill.current!.scale.y / 2;
    const { mouth, end, direction, up } = scratch;
    object.updateWorldMatrix(true, false);
    mouth.set(0, 1.44, 0).applyMatrix4(object.matrixWorld);
    end.set(0.47, -1.31 + fill.current!.scale.y, 0.01);
    direction.copy(up).transformDirection(object.matrixWorld);
    const thickness = smooth(0.57, 0.96, pouring) * (1 - smooth(4.35, 4.51, p));
    stream.current!.visible = thickness > 0.0001;
    if (stream.current!.visible)
      shapeStream(streamGeometry, mouth, end, direction, thickness);
    rim
      .current!.color.copy(blend.color)
      .lerp(scratch.rimColor, 0.32 + 0.22 * macro);
    if (entryTime.current === null) entryTime.current = performance.now();
    const entry = debug
      ? 1
      : Math.min(1, (performance.now() - entryTime.current) / 850);
    const sweep = Math.sin(Math.PI * entry) * (1 - smooth(0, 0.4, p));
    const mixing = 1 - blend.weights.lengthSq();
    rim.current!.position.x = 3 - sweep * 3.5 - mixing * 3;
    rim.current!.intensity =
      2.2 + macro * 0.8 + finish * 0.5 + sweep * 0.9 + mixing;
    if (entry < 1) invalidate();
    if (debug) {
      const ringOrigin = new T.Vector3(),
        vertex = new T.Vector3();
      const vertices = streamGeometry.getAttribute("position");
      for (let i = 0; i < 10; i++)
        ringOrigin.add(vertex.fromBufferAttribute(vertices, i));
      ringOrigin.multiplyScalar(0.1);
      stream.current!.localToWorld(ringOrigin);
      gl.domElement.setAttribute(
        "data-pose",
        JSON.stringify({
          p,
          position: object.position.toArray(),
          rotation: object.rotation.toArray().slice(0, 3),
          turns: revolution.rotation.y / fullTurn,
          scale: object.scale.x,
          camera: cam.position.toArray(),
          fov,
          mouth: mouth.toArray(),
          streamStart: ringOrigin.toArray(),
          flow: thickness,
          weights: blend.weights.toArray(),
          peel: unroll,
          capScale,
          draws: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          textures: gl.info.memory.textures,
          dpr: gl.getPixelRatio(),
        }),
      );
    }
    if (!ready.current) {
      ready.current = true;
      onReady?.();
    }
  });
  return (
    <>
      <primitive object={studio} attach="environment" />
      <ambientLight intensity={0.48} />
      <directionalLight position={[-3, 4, 5]} color="#fff6de" intensity={2} />
      <directionalLight
        ref={rim}
        position={[3, 2, -2]}
        color="#d4eeff"
        intensity={3}
      />
      <group ref={bottle}>
        <group ref={revolvingBottle}>
          <primitive object={model.group} />
          <group ref={inner} visible={false}>
            <LiquidVolume
              studio={studio}
              tint={blend.color}
              progress={progress}
            />
          </group>
          <group ref={inspection} visible={false}>
            <Callout text="RIBBED CAP" at={[0.22, 1.49, 0.12]} side={1} />
            <Callout text="GRIP RING" at={[-0.54, -1.23, 0.21]} side={-1} />
          </group>
        </group>
      </group>
      <group ref={notes} visible={false}>
        <Callout text="01 / CLOSURE" at={[-0.12, 1.19, 0.38]} side={-1} />
        <Callout
          text={["YUZU + LIME", "BLOOD ORANGE", "BLACKCURRANT"][flavor]}
          at={[-0.52, -0.79, 0.65]}
          side={-1}
        />
        <Callout text="02 / WRAP" at={[0.66, -0.38, 0.82]} side={1} />
      </group>
      <group ref={pour} visible={false}>
        <mesh position={[0.47, -0.82, 0.01]}>
          <cylinderGeometry args={[0.33, 0.27, 1, 48, 1, true]} />
          <meshStandardMaterial
            color="#d3e6de"
            transparent
            opacity={0.2}
            roughness={0.16}
            metalness={0.35}
            side={T.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0.47, -0.32, 0.01]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.33, 0.009, 8, 48]} />
          <meshStandardMaterial color="#d5e0dd" roughness={0.15} />
        </mesh>
        <mesh position={[0.47, -1.31, 0.01]}>
          <cylinderGeometry args={[0.275, 0.26, 0.07, 48]} />
          <meshStandardMaterial
            color="#a2aea7"
            transparent
            opacity={0.46}
            metalness={0.32}
          />
        </mesh>
        <mesh ref={fill} position-x={0.47} position-z={0.01}>
          <cylinderGeometry args={[0.3, 0.261, 1, 40]} />
          <meshStandardMaterial
            ref={fillMaterial}
            color={variants[flavor].ink}
            roughness={0.22}
            transparent
            opacity={0.85}
          />
        </mesh>
      </group>
      <mesh
        ref={stream}
        geometry={streamGeometry}
        frustumCulled={false}
        visible={false}
      >
        <meshStandardMaterial
          ref={streamMaterial}
          side={T.DoubleSide}
          color={variants[flavor].ink}
          roughness={0.15}
          transparent
          opacity={0.8}
        />
      </mesh>
      <SceneEffects progress={progress} weights={blend.weights} />
    </>
  );
}

export default function ProductScene(props: ProductSceneProps) {
  const narrow = window.matchMedia("(max-width: 700px)").matches;
  return (
    <RenderBoundary onFailure={props.onFailure}>
      <Canvas
        aria-hidden="true"
        frameloop="demand"
        dpr={narrow ? [1, 1.15] : [1, 1.6]}
        camera={{ position: [0, 0.14, 6.6], fov: 31, near: 0.12, far: 30 }}
        gl={{
          alpha: true,
          antialias: !narrow,
          powerPreference: "high-performance",
        }}
        onCreated={({ gl, scene, setDpr }) => {
          const context = gl.getContext();
          const info = context.getExtension("WEBGL_debug_renderer_info");
          if (
            info &&
            /swiftshader|llvmpipe|software/i.test(
              context.getParameter(info.UNMASKED_RENDERER_WEBGL),
            )
          ) {
            setDpr(0.65);
          }
          scene.environmentIntensity = 1.65;
          gl.setClearColor(0, 0);
          gl.toneMapping = T.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }}
      >
        <Suspense fallback={null}>
          <Choreography {...props} />
        </Suspense>
      </Canvas>
    </RenderBoundary>
  );
}
