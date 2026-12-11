import * as T from 'three'

export const variants = [
  { slug: 'yuzu-lime', ink: '#c7ed46', flesh: '#d7e659', rind: '#719521' },
  { slug: 'blood-orange', ink: '#ff764b', flesh: '#ef5434', rind: '#f28a25' },
  { slug: 'blackcurrant', ink: '#c6a0ef', flesh: '#6b407a', rind: '#352139' },
]

export function smooth(from: number, to: number, value: number) {
  return T.MathUtils.smoothstep(value, from, to)
}

// Keep each sampled ring's arc length as its curvature changes. At zero bend the
// printed sheet is tangent to the bottle rather than shrinking into a line.
export function bendWrap(geometry: T.BufferGeometry, peel: number) {
  const pos = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const bend = 1 - .9 * peel
  const radius = .591 / bend
  for (let i = 0; i < pos.count; i++) {
    const theta = (uv.getX(i) - .5) * Math.PI * 2 * bend
    pos.setXYZ(i, Math.sin(theta) * radius + peel * .46,
      -1.055 + uv.getY(i) * 1.76,
      (Math.cos(theta) - 1) * radius + .591 + peel * .18)
  }
  pos.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
}

export function citrusTexture(index: number) {
  const { flesh, rind } = variants[index]
  const img = document.createElement('canvas')
  img.width = img.height = 256
  const g = img.getContext('2d')!
  const circle = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color
    g.beginPath()
    g.arc(x, y, r, 0, 2 * Math.PI)
    g.fill()
  }
  circle(128, 128, 127, rind)
  circle(128, 128, 119, '#f3e8bc')
  circle(128, 128, 109, flesh)
  let seed = 475
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < 1700; i++) {
    const a = random() * Math.PI * 2
    const radius = Math.sqrt(random()) * 107
    const x = 128 + Math.cos(a) * radius
    const y = 128 + Math.sin(a) * radius
    g.strokeStyle = random() > .4 ? 'rgba(255,250,202,.38)' : 'rgba(95,73,28,.19)'
    g.beginPath()
    g.moveTo(x,y)
    g.lineTo(x + Math.cos(a)*4, y + Math.sin(a)*4)
    g.stroke()
  }
  for(let j = 0; j < 10; j++) {
    const a = j * Math.PI / 5 + .05 * Math.sin(j)
    g.strokeStyle = '#f4e5ad'
    g.lineWidth = 2.6
    g.beginPath()
    g.moveTo(128 + 5 * Math.cos(a), 128 + 5 * Math.sin(a))
    g.lineTo(128 + 110 * Math.cos(a), 128 + 110 * Math.sin(a))
    g.stroke()
  }
  circle(128, 128, 6, '#f9edc8')
  const result = new T.CanvasTexture(img)
  result.colorSpace = T.SRGBColorSpace
  return result
}

export const liquidVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`

// Analytic normals refract a studio reflection map. This pass only draws in
// the interior chapter and never samples the full scene's color buffer.
export const liquidFragment = `
uniform sampler2D studio;
uniform float travel;
uniform float alpha;
uniform vec3 tint;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2. - 1.;
  float t = travel * 5.;
  float w = sin(4. * p.y + 2.3 * p.x + t + 1.4 * sin(p.x * 3.)) * .53
          + sin(8. * p.x - 4. * p.y - .6 * t) * .22;
  vec3 n = normalize(vec3(w, cos(4. * p.y + .8 * t + w), 1.35));
  vec3 r = refract(vec3(0.,0.,-1.), n, .74);
  vec2 uv = vec2(atan(r.z, r.x) * .15915 + .5, asin(r.y) * .31831 + .5);
  float light = texture2D(studio, uv * vec2(3.,1.)).r;
  float crest = pow(max(0., 1. - abs(w + p.y*.6)), 12.);
  vec3 color = tint * (.08 + .50 * crest + .6 * light) + vec3(.65,.76,.55) * pow(light, 3.);
  float edge = 1. - smoothstep(.68, 1.04, length(p * vec2(.84,1.)));
  gl_FragColor = vec4(color, alpha * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
