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
    const path = detail.rootSteps === 2
      ? [at(0.05, y), at(reach * 0.55, y + 0.9), at(reach, y + 1.6)]
      : [at(0.05, y), at(reach * 0.4, y + 0.65), at(reach * 0.72, y + 1.15), at(reach, y + 1.75)];
    const size = detail.rootSteps === 2 ? [0.12, 0.08, 0.03] : [0.12, 0.095, 0.065, 0.03];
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
    High: { sides: 8, rings: 7, roots: 4, branches: 3, thin: 4, rootSteps: 3 }
  }[level];
  return {
    geometry: trunkGeometry(detail),
    // "map" is set so that gfx.js does not replace it with its grey speckle
    material: new THREE.MeshLambertMaterial({ map: barkTexture(), vertexColors: true })
  };
}
