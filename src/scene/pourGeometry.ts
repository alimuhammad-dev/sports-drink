import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

// Rings share a fixed index buffer. The first centre is always the neck opening.
const rings = 22;
const sides = 10;
export function createStream() {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array((rings + 1) * sides * 3), 3),
  );
  const indices: number[] = [];
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides);
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  geometry.setIndex(indices);
  return geometry;
}

export function shapeStream(
  geometry: BufferGeometry,
  origin: Vector3,
  end: Vector3,
  axis: Vector3,
  flow: number,
) {
  const positions = geometry.getAttribute("position");
  const reach = Math.min(0.42, origin.distanceTo(end) * 0.38);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings,
      u = 1 - t;
    // Cubic Hermite path leaves the mouth axially and arrives vertically.
    const mix = t * t * (3 - 2 * t),
      a = t * u * u,
      b = t * t * u;
    const x = origin.x + (end.x - origin.x) * mix + axis.x * reach * a;
    const y =
      origin.y +
      (end.y - origin.y) * mix +
      axis.y * reach * a +
      (origin.y - end.y) * b;
    const z = origin.z + (end.z - origin.z) * mix + axis.z * reach * a;
    const dx =
      (end.x - origin.x) * 6 * t * u + axis.x * reach * u * (1 - 3 * t);
    const dy =
      (end.y - origin.y) * 6 * t * u +
      axis.y * reach * u * (1 - 3 * t) +
      (origin.y - end.y) * t * (2 - 3 * t);
    const length = Math.hypot(dx, dy) || 1;
    const radius = (0.052 * flow) / (1 + 0.8 * t);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2,
        across = Math.cos(angle) * radius;
      positions.setXYZ(
        i * sides + j,
        x - (dy / length) * across,
        y + (dx / length) * across,
        z + Math.sin(angle) * radius,
      );
    }
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
}
