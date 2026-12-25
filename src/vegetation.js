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

