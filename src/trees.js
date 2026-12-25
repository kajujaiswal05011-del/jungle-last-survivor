import * as THREE from 'three';

// Painted bark: broken vertical ridges that tile in both directions
function barkTexture() {
  const W = 128, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#cfc8bd';
  g.fillRect(0, 0, W, H);
  let seed = 17;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const strokes = (count, color, width, length) => {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = rand() * W, y = rand() * H, w = 1 + rand() * width, h = 6 + rand() * length;
      // Drawn again across the edges so there is no visible seam
      for (const ox of [-W, 0]) for (const oy of [-H, 0]) g.fillRect(x + ox, y + oy, w, h);
    }
  };
  strokes(130, '#8d8275', 3, 40);   // ridges
  strokes(90, '#5e5449', 2, 30);    // deep cracks
  strokes(100, '#f1ece2', 3, 18);   // worn highlights
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function trunkGeometry(detail) {
  let seed = 23;   // own random numbers, so the world layout is never affected
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions = [], normals = [], uvs = [], colors = [], index = [];
  const brown = new THREE.Color(0xa58661), moss = new THREE.Color(0x6e8c3c), color = new THREE.Color();

  // A tapered tube following a list of points
  function tube(points, radii, sides) {
    const first = positions.length / 3;
    let length = 0;
    points.forEach((p, i) => {
      if (i) length += p.distanceTo(points[i - 1]);
      const along = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
      const ref = Math.abs(along.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      const side = along.clone().cross(ref).normalize();
      const up = along.clone().cross(side);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const dir = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        positions.push(p.x + dir.x * radii[i], p.y + dir.y * radii[i], p.z + dir.z * radii[i]);
        normals.push(dir.x, dir.y, dir.z);
        uvs.push(j / sides * 2, length / 1.6);
        // Moss near the ground and on upward-facing bark
        const green = THREE.MathUtils.clamp((1.6 - p.y) * 0.4 + dir.y * 0.45 + Math.sin(a * 2 + p.y * 3) * 0.2, 0, 0.85);
        color.copy(brown).lerp(moss, green);
        colors.push(color.r, color.g, color.b);
      }
    });
    for (let i = 0; i < points.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const a = first + i * (sides + 1) + j, b = a + 1, c = a + sides + 1, d = c + 1;
        index.push(a, b, c, b, d, c);
      }
    }
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Main trunk, slightly crooked and wider at the foot
  const trunk = [], widths = [];
  for (let i = 0; i <= detail.rings; i++) {
    const t = i / detail.rings;
    trunk.push(V(Math.sin(t * 5) * 0.07, -0.1 + t * 4.9, Math.sin(t * 3.5) * 0.06));
    widths.push(0.3 - 0.15 * t + 0.14 * Math.pow(1 - t, 6));
  }
  tube(trunk, widths, detail.sides);

  // Low roots that flare out and sink into the soil
  for (let i = 0; i < detail.roots; i++) {
    const a = i / detail.roots * Math.PI * 2 + rand() * 0.6, reach = 0.62 + rand() * 0.18;
    const at = (r, y) => V(Math.cos(a) * r, y, Math.sin(a) * r);
    const path = detail.rootSteps === 2
      ? [at(0.12, 0.8), at(0.42, 0.18), at(reach, -0.12)]
      : [at(0.12, 0.85), at(0.33, 0.3), at(0.5, 0.08), at(reach, -0.12)];
    const size = detail.rootSteps === 2 ? [0.17, 0.11, 0.03] : [0.17, 0.13, 0.08, 0.03];
    tube(path, size, detail.thin);
  }

  // Branches that rise into the canopy
  for (let i = 0; i < detail.branches; i++) {
    const a = i / detail.branches * Math.PI * 2 + rand(), y = 2.6 + i * 0.45, reach = 1.2 + rand() * 0.4;
    const at = (r, h) => V(Math.cos(a) * r, h, Math.sin(a) * r);
    const path = [at(0.05, y), at(reach * 0.55, y + 0.9), at(reach, y + 1.6)];
    const size = [0.12, 0.08, 0.03];
    tube(path, size, detail.thin);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return geometry;
}

// Returns the shared trunk shape and material.
// Detail follows the saved quality choice and updates after a reload.
export function createTrunks(lowPower = false) {
  let quality = null;
  try { quality = localStorage.getItem('jungle-quality'); } catch {}
  const level = quality === 'Low' ? 'Low' : quality === 'High' ? 'High' : quality === 'Medium' || lowPower ? 'Medium' : 'High';
  const detail = {
    Low: { sides: 5, rings: 3, roots: 3, branches: 2, thin: 3, rootSteps: 2 },
    Medium: { sides: 6, rings: 5, roots: 3, branches: 3, thin: 3, rootSteps: 2 },
    High: { sides: 6, rings: 6, roots: 4, branches: 3, thin: 3, rootSteps: 3 }
  }[level];
  return {
    geometry: trunkGeometry(detail),
    // "map" is set so that gfx.js does not replace it with its grey speckle
    material: new THREE.MeshLambertMaterial({ map: barkTexture(), vertexColors: true })
  };
}

// ---------- G5b: tropical canopies ----------

// Pale leaf with a midrib. The greens come from vertex colors.
function canopyTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e2e2e2';
  g.fillRect(0, 0, 32, 64);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(16, 64);
  g.stroke();
  g.strokeStyle = '#bdbdbd';
  g.lineWidth = 1;
  for (let y = 8; y < 64; y += 10) {
    g.beginPath();
    g.moveTo(3, y + 10);
    g.lineTo(16, y);
    g.lineTo(29, y + 10);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

// Where the leaf clusters sit: [x, y, z] for cluster i of n
const STYLES = [
  { // tiered: wide at the bottom, narrow at the top
    seed: 41, middle: 4.2, length: 0.85, width: 0.19, droop: 0.34, dark: 0x173d1f, light: 0x5d9438,
    spot(i, n, rand) {
      const t = i / (n - 1), a = i * 2.4, r = (1 - t) * 1.35 + 0.05;
      return [Math.cos(a) * r, 3.1 + t * 3.8 + (rand() - 0.5) * 0.25, Math.sin(a) * r];
    }
  },
  { // broad crown: rounded and dense
    seed: 59, middle: 5.0, length: 0.8, width: 0.22, droop: 0.22, dark: 0x1e471b, light: 0x78ac3c,
    spot(i, n, rand) {
      const h = 1 - 2 * (i + 0.5) / n, ring = Math.sqrt(1 - h * h), a = i * 2.4, k = 0.75 + rand() * 0.25;
      return [Math.cos(a) * ring * 1.6 * k, 5.1 + h * 1.55 * k, Math.sin(a) * ring * 1.6 * k];
    }
  },
  { // spreading: flat and uneven, with long hanging leaves
    seed: 83, middle: 4.3, length: 1.0, width: 0.17, droop: 0.45, dark: 0x2a4a17, light: 0x93ad3f,
    spot(i, n, rand) {
      const r = Math.sqrt((i + 0.5) / n) * 1.3, a = i * 2.4;
      return [Math.cos(a) * r, 5.45 - r * 0.8 + (rand() - 0.5) * 1.3, Math.sin(a) * r];
    }
  }
];

function canopyGeometry(style, clusters, grow) {
  let seed = style.seed;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions = [], normals = [], uvs = [], colors = [], index = [];
  const dark = new THREE.Color(style.dark), light = new THREE.Color(style.light);

  // One pointed leaf (two triangles), aimed in any direction
  function addLeaf(cx, cy, cz, yaw, pitch, roll, length, width, shade) {
    const fx = Math.cos(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = Math.sin(yaw) * Math.cos(pitch);
    // Side direction, rolled so leaves are not all flat
    const sx = -Math.sin(yaw) * Math.cos(roll), sy = Math.sin(roll), sz = Math.cos(yaw) * Math.cos(roll);
    const first = positions.length / 3;

    // along: 0 at the stalk, 1 at the tip. side: -1 left, 1 right
    const add = (along, side) => {
      const x = cx + fx * length * along + sx * width * side;
      const y = Math.max(2.4,   // keeps leaves above eye level
        cy + fy * length * along + sy * width * side - style.droop * along * along * length + Math.abs(side) * 0.07);
      const z = cz + fz * length * along + sz * width * side;
      positions.push(x, y, z);
      // Normals point out of the crown, which gives it soft, rounded shading
      const n = new THREE.Vector3(x, y - style.middle + 1.2, z).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(0.5 + side * 0.5, along);
      const height = THREE.MathUtils.clamp((y - style.middle + 1.5) / 3, 0, 1);
      const color = dark.clone().lerp(light, height * 0.7 + along * 0.3).multiplyScalar(shade);
      colors.push(color.r, color.g, color.b);
    };
    add(0, 0);
    add(0.45, -1);
    add(0.45, 1);
    add(1, 0);

    for (const [a, b, c] of [[0, 1, 2], [1, 3, 2]]) {
      // Both windings, so leaves show from above and below
      index.push(first + a, first + b, first + c, first + a, first + c, first + b);
    }
  }

  const spots = [];
  const inward = 1.6 - 0.6 * grow;   // larger leaves sit closer in, keeping the same outline
  for (let i = 0; i < clusters; i++) {
    const [x, y, z] = style.spot(i, clusters, rand);
    const cx = x * inward * 1.3, cz = z * inward * 1.3;   // a wider crown
    spots.push([cx, y, cz]);
    const shade = 0.82 + rand() * 0.36;   // every cluster a slightly different green
    for (let leaf = 0; leaf < 8; leaf++) {
      const yaw = leaf * Math.PI / 4 + rand() * 0.8;
      // Alternate upward and downward leaves so the crown looks full from the side
      const pitch = (leaf % 2 ? 0.55 : -0.3) + (rand() - 0.5) * 0.7;
      const roll = (rand() - 0.5) * 1.8;
      const length = style.length * grow * (0.7 + rand() * 0.5);
      const width = style.width * grow * 1.5 * (0.8 + rand() * 0.4);
      addLeaf(cx, y + (leaf % 2 ? 0.14 : -0.08), cz, yaw, pitch, roll, length, width, shade);
    }
  }

  // Large dark inner leaves that block see-through gaps
  for (let i = 0; i < 14; i++) {
    const [x, y, z] = spots[Math.floor(i * spots.length / 14)];
    const size = 0.75 + 0.3 * Math.hypot(x, z);
    addLeaf(x * 0.35, y - 0.1, z * 0.35, i * 2.4, (rand() - 0.5) * 1.6, (rand() - 0.5) * 2.2,
      size * 1.1, size * 0.4, 0.55);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return geometry;
}

// Returns three crown shapes that share one material.
// Detail follows the saved quality choice and updates after a reload.
export function createCanopies(lowPower = false) {
  let quality = null;
  try { quality = localStorage.getItem('jungle-quality'); } catch {}
  const level = quality === 'Low' ? 'Low' : quality === 'High' ? 'High' : quality === 'Medium' || lowPower ? 'Medium' : 'High';
  // Fewer clusters use larger leaves, so the crown stays filled
  const detail = {
    Low: { clusters: 8, grow: 1.5 },
    Medium: { clusters: 16, grow: 1.2 },
    High: { clusters: 24, grow: 1 }
  }[level];
  return {
    geometries: STYLES.map(style => canopyGeometry(style, detail.clusters, detail.grow)),
    material: new THREE.MeshLambertMaterial({ map: canopyTexture(), vertexColors: true })
  };
}
