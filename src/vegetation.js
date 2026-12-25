import * as THREE from 'three';

// Pale leaf surface with a midrib and veins. The green comes from vertex colors.
function leafTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#dcdcdc';
  g.fillRect(0, 0, 32, 128);
  g.lineWidth = 1;
  g.strokeStyle = '#b8b8b8';
  for (const x of [5, 10, 22, 27]) {   // long side veins
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 128);
    g.stroke();
  }
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff';           // midrib
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(16, 128);
  g.stroke();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

// One tuft of curved blades, rooted at the origin
function tuftGeometry(blades) {
  let seed = 31;   // own random numbers, so the world layout is never affected
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions = [], normals = [], uvs = [], colors = [], index = [];
  const base = new THREE.Color(0x23421a), color = new THREE.Color(), n = new THREE.Vector3();

  for (let b = 0; b < blades; b++) {
    const angle = b / blades * Math.PI * 2 + rand() * 0.8;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const height = 0.45 + rand() * 0.35;
    const reach = 0.15 + rand() * 0.3;    // how far the tip bends outward
    const width = 0.028 + rand() * 0.018;
    const tip = new THREE.Color(rand() < 0.2 ? 0xa3a84a : 0x6fae3c);   // a few dry blades
    n.set(dx * 0.35, 1, dz * 0.35).normalize();   // mostly upward, so blades stay well lit
    const first = positions.length / 3;

    const add = (t, side, spread) => {
      const out = 0.03 + reach * t * t;
      positions.push(dx * out - dz * side * spread, height * (1.6 * t - 0.65 * t * t), dz * out + dx * side * spread);
      normals.push(n.x, n.y, n.z);
      uvs.push(0.5 + side * 0.5, t);
      color.copy(base).lerp(tip, t);
      colors.push(color.r, color.g, color.b);
    };
    for (const [t, w] of [[0, 0.7], [0.4, 1], [0.75, 0.65]]) {
      add(t, -1, width * w);
      add(t, 1, width * w);
    }
    add(1, 0, 0);   // pointed tip

    const faces = [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]];
    for (const [i, j, k] of faces) {
      // Both windings, so each blade is visible and equally lit from either side
      index.push(first + i, first + j, first + k, first + i, first + k, first + j);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return geometry;
}

// Returns the shape and material for the grass instances.
// Blade count follows the saved quality choice and updates after a reload.
export function createGrass(lowPower = false) {
  let quality = null;
  try { quality = localStorage.getItem('jungle-quality'); } catch {}
  const blades = quality === 'Low' ? 4 : quality === 'High' ? 8 : quality === 'Medium' || lowPower ? 6 : 8;
  return {
    geometry: tuftGeometry(blades),
    // "map" is set so that gfx.js does not replace it with its grey speckle
    material: new THREE.MeshLambertMaterial({ map: leafTexture(), vertexColors: true })
  };
}

// ---------- G4: tropical bushes ----------

// Collects triangles. Both windings, so leaves are visible and lit from either side.
function leafBuilder() {
  const positions = [], normals = [], uvs = [], colors = [], index = [];
  return {
    point(x, y, z, yaw, u, v, color) {
      const n = new THREE.Vector3().set(Math.cos(yaw) * 0.35, 1, Math.sin(yaw) * 0.35).normalize();
      positions.push(x, y, z);
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
      colors.push(color.r, color.g, color.b);
      return positions.length / 3 - 1;
    },
    face(a, b, c) { index.push(a, b, c, a, c, b); },
    build() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(index);
      return geometry;
    }
  };
}

// Layered broad leaves on short stems
function broadLeafGeometry(leaves, segments) {
  let seed = 53;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = leafBuilder();
  const stem = new THREE.Color(0x2a3d17);
  for (let i = 0; i < leaves; i++) {
    const yaw = i * 2.4 + rand() * 0.5;   // spread evenly around the plant
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const upper = i % 3 === 0;
    const start = upper ? 0.06 : 0.14 + rand() * 0.1;
    const height = upper ? 0.55 + rand() * 0.2 : 0.25 + rand() * 0.25;
    const length = upper ? 0.4 + rand() * 0.1 : 0.42 + rand() * 0.18;
    const width = 0.11 + rand() * 0.07;
    const accent = i % 11 === 7;          // an occasional reddish leaf
    const dark = new THREE.Color(accent ? 0x45181a : upper ? 0x1f4a1d : 0x17361a);
    const light = new THREE.Color(accent ? 0x9a3c2c : upper ? 0x74ac3a : 0x3f7a30);

    const s0 = out.point(-dz * 0.012, 0, dx * 0.012, yaw, 0.4, 0, stem);
    const s1 = out.point(dz * 0.012, 0, -dx * 0.012, yaw, 0.6, 0, stem);
    const s2 = out.point(dx * start, height, dz * start, yaw, 0.5, 0.1, stem);
    out.face(s0, s1, s2);

    let previous = null;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const r = start + length * t;
      const y = height + 0.22 * t - 0.36 * t * t;   // rises, then droops
      const w = s === segments ? 0 : width * (0.18 + 0.82 * Math.sin(Math.PI * t));
      const color = dark.clone().lerp(light, 0.25 + 0.75 * t);
      const row = [-1, 0, 1].map(side => out.point(
        dx * r - dz * side * w, y + Math.abs(side) * w * 0.3, dz * r + dx * side * w,
        yaw, 0.5 + side * 0.5, t, color));
      if (previous) for (const k of [0, 1]) {
        out.face(previous[k], previous[k + 1], row[k]);
        out.face(previous[k + 1], row[k + 1], row[k]);
      }
      previous = row;
    }
  }
  return out.build();
}

// Arching fronds with leaflets on both sides
function fernGeometry(fronds, pairs) {
  let seed = 71;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = leafBuilder();
  const dark = new THREE.Color(0x1c3b17), light = new THREE.Color(0x66a336);
  for (let i = 0; i < fronds; i++) {
    const yaw = i / fronds * Math.PI * 2 + rand() * 0.6;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const reach = 0.55 + rand() * 0.25, rise = 0.9 + rand() * 0.6;
    const spine = t => [reach * t, rise * t - rise * 0.72 * t * t];
    for (let p = 0; p < pairs; p++) {
      const t = p / pairs, next = (p + 1) / pairs;
      const [r0, y0] = spine(t), [r1, y1] = spine(next), [rm, ym] = spine((t + next) / 2 + 0.06);
      const size = 0.06 + 0.13 * Math.sin(Math.PI * (t * 0.85 + 0.12));
      const color = dark.clone().lerp(light, 0.2 + 0.8 * t);
      const a = out.point(dx * r0, y0, dz * r0, yaw, 0.5, t, color);
      const b = out.point(dx * r1, y1, dz * r1, yaw, 0.5, next, color);
      for (const side of [-1, 1]) {
        const tip = out.point(dx * rm - dz * side * size, ym - 0.03, dz * rm + dx * side * size,
          yaw, 0.5 + side * 0.5, (t + next) / 2, color);
        out.face(a, b, tip);
      }
    }
  }
  return out.build();
}

// Returns two plant shapes that share one material.
// Detail follows the saved quality choice and updates after a reload.
export function createBushes(lowPower = false) {
  let quality = null;
  try { quality = localStorage.getItem('jungle-quality'); } catch {}
  const level = quality === 'Low' ? 'Low' : quality === 'High' ? 'High' : quality === 'Medium' || lowPower ? 'Medium' : 'High';
  const d = {
    Low: { leaves: 7, segments: 2, fronds: 5, pairs: 4 },
    Medium: { leaves: 10, segments: 3, fronds: 7, pairs: 5 },
    High: { leaves: 14, segments: 4, fronds: 9, pairs: 7 }
  }[level];
  return {
    geometries: [broadLeafGeometry(d.leaves, d.segments), fernGeometry(d.fronds, d.pairs)],
    material: new THREE.MeshLambertMaterial({ map: leafTexture(), vertexColors: true })
  };
}
