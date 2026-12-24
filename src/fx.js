import * as THREE from 'three';

// Hand poses: x (share of screen width), y, z, tilt, roll, finger curl (0 open, 1 closed)
export const POSES = {
  rest: [1.3, -0.65, -0.55, -0.5, 0, '0000'],
  fireCharge: [0.7, -0.16, -0.55, -0.3, 0.3, '1111'],
  fireThrow: [0.35, -0.08, -0.75, -1.1, 0, '0000'],
  iceSign: [0.3, -0.13, -0.55, -0.1, 0.7, '0011'],
  iceThrow: [0.5, -0.07, -0.72, -1.2, -0.3, '0011'],
  boltClose: [0.28, -0.14, -0.55, -0.2, 1.3, '0000'],
  boltWide: [0.8, -0.1, -0.58, -0.4, 0.4, '0110'],
  boltPush: [0.3, -0.07, -0.74, -1.3, 0, '0000'],
  cross: [-0.15, -0.14, -0.55, -0.2, 0.8, '0011'],
  clasp: [0.12, -0.18, -0.52, -0.3, 0, '1111'],
  seal: [0.22, -0.1, -0.6, -0.2, 0.9, '0110'],
  open: [0.85, -0.17, -0.6, -0.8, -0.5, '0000']
};

export function createFx(scene, camera) {
  const skin = new THREE.MeshLambertMaterial({ color: 0xc58c66, flatShading: true });
  const cloth = new THREE.MeshLambertMaterial({ color: 0x3e4a2c, flatShading: true });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  function part(parent, geometry, material, x, y, z) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // Two procedural arms fixed to the camera (side: 1 right, -1 left)
  const hands = [1, -1].map(side => {
    const g = new THREE.Group();
    part(g, box(0.07, 0.075, 0.028), skin, 0, 0, 0);
    const fingers = [-0.026, -0.009, 0.009, 0.026].map(x =>
      part(g, box(0.014, 0.058, 0.018).translate(0, 0.029, 0), skin, x, 0.036, 0));
    part(g, box(0.017, 0.05, 0.02).translate(0, 0.025, 0), skin, -0.036 * side, -0.015, 0).rotation.z = 0.8 * side;
    part(g, new THREE.CylinderGeometry(0.028, 0.04, 0.14, 6), skin, 0, -0.1, 0);
    part(g, new THREE.CylinderGeometry(0.043, 0.058, 0.32, 6), cloth, 0, -0.32, 0);
    g.position.set(0.3 * side, -0.65, -0.55);
    g.visible = false;
    camera.add(g);
    return { g, fingers, side, target: 'rest' };
  });

  // Small glowing particles (shared shapes and materials keep this light)
  const dot = new THREE.OctahedronGeometry(1);
  const materials = {};
  const mat = c => materials[c] ??= new THREE.MeshBasicMaterial({ color: c });
  let bits = [];
  function spawn(point, color, count, speed, life, size = 0.04, gravity = 0, parent = scene) {
    for (let i = 0; i < count && bits.length < 160; i++) {
      const m = new THREE.Mesh(dot, mat(color));
      m.position.copy(point);
      m.scale.setScalar(size);
      parent.add(m);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.4 + Math.random()));
      bits.push({ m, v, life, max: life, size, gravity });
    }
  }

  function update(dt) {
    const ease = 1 - Math.exp(-14 * dt);
    const width = Math.min(0.24, camera.aspect * 0.34);
    for (const h of hands) {
      const [x, y, z, tilt, roll, curl] = POSES[h.target];
      h.g.position.lerp({ x: x * width * h.side, y, z }, ease);
      h.g.rotation.x += (tilt - h.g.rotation.x) * ease;
      h.g.rotation.z += (roll * h.side - h.g.rotation.z) * ease;
      h.fingers.forEach((f, i) => { f.rotation.x += (-1.9 * curl[h.side > 0 ? i : 3 - i] - f.rotation.x) * ease; });
      h.g.visible = h.target !== 'rest' || h.g.position.y > -0.55;
    }
    bits = bits.filter(b => {
      b.life -= dt;
      b.v.y -= b.gravity * dt;
      b.m.position.addScaledVector(b.v, dt);
      b.m.scale.setScalar(Math.max(0.001, b.size * b.life / b.max));
      if (b.life > 0) return true;
      b.m.removeFromParent();
      return false;
    });
  }

  // Ritual book with opening covers and a ring of runes
  const book = new THREE.Group();
  const covers = [-1, 1].map(side => {
    const hinge = new THREE.Group();
    part(hinge, box(0.14, 0.19, 0.014), mat(0x5b2a86), side * 0.07, 0, -0.008);
    part(hinge, box(0.125, 0.17, 0.012), mat(0xf3e9c6), side * 0.066, 0, 0.005);
    for (let i = 0; i < 4; i++) part(hinge, box(0.08, 0.007, 0.002), mat(0x9a4dff), side * 0.066, 0.05 - i * 0.033, 0.013);
    book.add(hinge);
    return hinge;
  });
  const runes = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    part(runes, new THREE.TorusGeometry(0.022, 0.004, 4, 3 + i % 3), mat(0xc58bff), Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0);
  }
  book.add(runes);
  book.visible = false;
  camera.add(book);

  return {
    spawn, update,
    pose(right, left = 'rest') { hands[0].target = right; hands[1].target = left; },
    handPoint(i) { camera.updateMatrixWorld(); return hands[i].g.localToWorld(new THREE.Vector3(0, 0.07, -0.02)); },
    ritualBook(t) {
      book.visible = t >= 0;
      if (t < 0) return;
      const open = THREE.MathUtils.smoothstep(t, 0.5, 1.5);
      book.position.set(0, -0.25 + 0.3 * Math.min(1, t) + Math.sin(t * 3) * 0.008, -0.8);
      covers[0].rotation.y = (1 - open) * 1.55;
      covers[1].rotation.y = -(1 - open) * 1.55;
      runes.rotation.z = t * 1.5;
      runes.scale.setScalar(Math.max(0.01, open));
    }
  };
}
