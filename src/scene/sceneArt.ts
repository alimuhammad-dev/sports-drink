import * as T from "three";

export const variants = [
  { slug: "yuzu-lime", ink: "#c7ed46", flesh: "#d7e659", rind: "#719521" },
  { slug: "blood-orange", ink: "#ff764b", flesh: "#ef5434", rind: "#f28a25" },
  { slug: "blackcurrant", ink: "#c6a0ef", flesh: "#6b407a", rind: "#352139" },
];

export function smooth(from: number, to: number, value: number) {
  return T.MathUtils.smoothstep(value, from, to);
}

// The bonded portion stays on the cylinder. At the peel front, the free
// edge follows the same tangent with a larger radius and unchanged arc length.
export function bendWrap(geometry: T.BufferGeometry, peel: number) {
  const pos = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const radius = 0.591;
  const front = Math.PI * (1 - 1.1 * peel);
  const freeRadius = radius * 5;
  for (let i = 0; i < pos.count; i++) {
    const theta = (uv.getX(i) - 0.5) * Math.PI * 2;
    const bonded = Math.min(front, theta);
    const curved = bonded + ((theta - bonded) * radius) / freeRadius;
    const x =
      radius * Math.sin(bonded) +
      freeRadius * (Math.sin(curved) - Math.sin(bonded));
    const z =
      radius * Math.cos(bonded) +
      freeRadius * (Math.cos(curved) - Math.cos(bonded));
    pos.setXYZ(i, x, -1.055 + uv.getY(i) * 1.76, z);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

export function citrusTexture(index: number) {
  const { flesh, rind } = variants[index];
  const img = document.createElement("canvas");
  img.width = img.height = 256;
  const g = img.getContext("2d")!;
  const circle = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  };
  circle(128, 128, 127, rind);
  circle(128, 128, 119, "#f3e8bc");
  circle(128, 128, 109, flesh);
  let seed = 475;
  const random = () =>
    (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 1700; i++) {
    const a = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 107;
    const x = 128 + Math.cos(a) * radius;
    const y = 128 + Math.sin(a) * radius;
    g.strokeStyle =
      random() > 0.4 ? "rgba(255,250,202,.38)" : "rgba(95,73,28,.19)";
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
    g.stroke();
  }
  for (let j = 0; j < 10; j++) {
    const a = (j * Math.PI) / 5 + 0.05 * Math.sin(j);
    g.strokeStyle = "#f4e5ad";
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(128 + 5 * Math.cos(a), 128 + 5 * Math.sin(a));
    g.lineTo(128 + 110 * Math.cos(a), 128 + 110 * Math.sin(a));
    g.stroke();
  }
  circle(128, 128, 6, "#f9edc8");
  const result = new T.CanvasTexture(img);
  result.colorSpace = T.SRGBColorSpace;
  return result;
}

export const liquidVertex = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vUv = uv;
  vec4 eye = modelViewMatrix * vec4(position, 1.);
  vView = -eye.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * eye;
}`;

// A small ripple disturbs the reflection at the meniscus. The tint depends
// on the approximate path through the liquid and uses no screen-sized pass.
export const liquidFragment = `
uniform sampler2D studio;
uniform float travel;
uniform vec3 tint;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float nearSurface = smoothstep(.72,1.,vUv.y);
  float wave = sin(vUv.x * 31.416 + travel * 3.) * nearSurface;
  vec3 n = normalize(vNormal + vec3(.035 * wave,.025 * wave,0.));
  vec3 eye = normalize(vView);
  float facing = clamp(dot(n, eye),0.,1.);
  float rim = pow(1.-facing, 2.2);
  vec3 reflection = reflect(-eye,n);
  vec2 envUv = vec2(.5 + atan(reflection.z,reflection.x)/6.28318,
                    .5 + asin(clamp(reflection.y,-1.,1.))/3.14159);
  float studioLight = texture2D(studio,envUv).r;
  float depth = mix(.18,.58,vUv.y) + .13*rim;
  float caustic = .14 * pow(max(0.,cos(vUv.y*8. + sin(vUv.x*12. + travel))),12.);
  vec3 color = tint * (depth + caustic) + vec3(.78,.90,.69) * (studioLight*.20 + rim*.32);
  gl_FragColor = vec4(color,.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
