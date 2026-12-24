import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALTAR } from './world.js';

const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const glow = color => new THREE.MeshBasicMaterial({ color });
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const ball = r => new THREE.IcosahedronGeometry(r, 0);
const ring = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 4, 18, arc);
const pipe = points => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 16, 0.045, 5);

// Many small pieces are merged into one mesh per material, which keeps phones fast
function builder(parent) {
  const groups = new Map(), dummy = new THREE.Object3D();
  return {
    put(geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.updateMatrix();
      const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(dummy.matrix);
      if (!groups.has(material)) groups.set(material, []);
      groups.get(material).push(g);
    },
    done() { for (const [material, list] of groups) parent.add(new THREE.Mesh(mergeGeometries(list), material)); }
  };
}

export function createModels({ scene, monster }) {
  const at = (x, z) => scene.children.find(o => o.isGroup && Math.hypot(o.position.x - x, o.position.z - z) < 0.1);
  const metal = lam(0xb9bcb0), rust = lam(0x8a4b2d), dark = lam(0x232a2b), leaf = lam(0x3f8a34), vine = lam(0x35602a);
  const gold = lam(0xe0ad35), wood = lam(0x4b2b12), bone = lam(0xe8dcb5), stone = lam(0x626a66);

  // ---- Airplane wreck ----
  let b = builder(at(16, 10));
  const glass = new THREE.MeshPhongMaterial({ color: 0x3d7f96, shininess: 120, transparent: true, opacity: 0.85 });
  b.put(new THREE.SphereGeometry(0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.4, 0.9, 1), glass, 2.2, 2.05, 0);
  b.put(ring(0.86, 0.05, Math.PI), dark, 2.2, 2.05, 0, 0, Math.PI / 2);
  for (const x of [-2.6, -1.5, -0.5, 0.5, 1.5]) b.put(ring(1.32, 0.035), dark, x, 1.1, 0, 0, Math.PI / 2);
  for (let i = 0; i < 12; i++) {   // torn, jagged metal where the tail broke off
    const a = i / 12 * Math.PI * 2;
    b.put(cone(0.2, 0.4 + i % 3 * 0.3, 3), i % 2 ? rust : metal, -3.2, 1.1 + Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0, 0, Math.PI / 2);
  }
  b.put(cyl(0.5, 0.55, 1.4, 12), metal, 1, 0.75, 2.6, 0, 0, Math.PI / 2);   // engine
  b.put(ring(0.5, 0.09), dark, 1.72, 0.75, 2.6, 0, Math.PI / 2);
  for (let i = 0; i < 16; i++) {   // scattered panels and scorch patches
    const a = i * 2.4, r = 3 + i % 4;
    b.put(box(0.3 + i % 3 * 0.25, 0.06, 0.5), [metal, rust, dark][i % 3], Math.cos(a) * r, 0.08, Math.sin(a) * r, i % 2 * 0.3, a, 0.15);
  }
  for (const x of [-1.8, 0, 1.6]) {   // vines climbing over the body
    const path = [];
    for (let i = 0; i <= 6; i++) {
      const a = -1.9 + i * 0.63, p = [x + Math.sin(i * 2) * 0.35, 1.1 + Math.cos(a) * 1.4, Math.sin(a) * 1.4];
      path.push(p);
      b.put(ball(0.16).scale(1, 0.4, 1.4), leaf, p[0] + 0.1, p[1], p[2], i, i * 2);
    }
    b.put(pipe(path), vine);
  }
  for (let i = 0; i < 14; i++) b.put(ball(0.3 + i % 3 * 0.12).scale(1, 0.6, 1), leaf, -4 + i * 0.6, 0.15, (i % 2 ? 1 : -1) * (1.4 + i % 3 * 0.3));
  b.done();

  // ---- Treasure chest ----
  const chest = scene.getObjectByName('chest'), lid = chest.getObjectByName('lid');
  b = builder(chest);
  for (const z of [-0.455, 0.455]) for (const y of [0.18, 0.36, 0.54]) b.put(box(1.4, 0.025, 0.012), wood, 0, y, z);
  for (const x of [-0.71, 0.71]) for (const z of [-0.45, 0.45]) b.put(box(0.07, 0.74, 0.07), gold, x, 0.36, z);
  for (const x of [-0.45, 0.45]) b.put(cyl(0.05, 0.05, 0.22), dark, x, 0.7, -0.47, 0, 0, Math.PI / 2);   // hinges
  b.put(box(0.24, 0.24, 0.05), gold, 0, 0.45, 0.48);
  b.put(box(0.04, 0.1, 0.06), dark, 0, 0.45, 0.49);
  b.done();
  b = builder(lid);   // these swing with the lid
  for (const x of [-0.5, 0, 0.5]) b.put(ring(0.46, x ? 0.04 : 0.015, Math.PI), x ? gold : wood, x, 0, 0.45, 0, Math.PI / 2);
  b.put(box(1.42, 0.06, 0.05), gold, 0, 0.03, 0.9);
  b.done();
  const hasp = new THREE.Group();
  hasp.position.set(0, 0.05, 0.93);
  hasp.add(new THREE.Mesh(box(0.14, 0.24, 0.035).translate(0, -0.11, 0), gold));
  lid.add(hasp);
  const shine = new THREE.Mesh(box(1.2, 0.01, 0.7), new THREE.MeshBasicMaterial({ color: 0xffd766, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  shine.position.y = 0.72;
  chest.add(shine);

  // ---- Ancient altar ----
  const altar = at(ALTAR.x, ALTAR.z), rune = glow(0x4dffe0);
  b = builder(altar);
  b.put(cyl(2.5, 2.7, 0.12, 12), stone, 0, 0.02, 0);
  b.put(ring(0.72, 0.07), stone, 0, 0.4, 0, Math.PI / 2);
  b.put(ring(0.64, 0.06), stone, 0, 1.15, 0, Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a);
    b.put(box(0.8, 0.18, 0.6), stone, x * 3, 2.28, z * 3, 0, a);
    b.put(cone(0.22, 0.4, 4), stone, x * 3, 2.55, z * 3, 0, a);
    for (const y of [0.55, 0.95, 1.9]) b.put(box(0.3, 0.035, 0.02), rune, x * 2.78, y, z * 2.78, 0, a, y);
    b.put(box(0.05, 0.02, 0.8), rune, x * 1.9, 0.1, z * 1.9, 0, a);
    b.put(ring(0.12, 0.018, 4.5), rune, x * 0.69, 0.75, z * 0.69, 0, a, i);
  }
  b.done();
  const halo = new THREE.Group();   // floating stones and sparks
  const mote = ball(0.05);
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(i < 5 ? ball(0.16) : mote, i < 5 ? stone : rune);
    m.position.set(Math.cos(i * 2.4) * (1.6 + i % 3 * 0.4), 1 + i % 6 * 0.4, Math.sin(i * 2.4) * (1.6 + i % 3 * 0.4));
    halo.add(m);
  }
  altar.add(halo);

  // ---- Monster (same body, legs and materials the AI already uses) ----
  const skin = monster.children[0].material, hide = lam(0x3d2350), belly = lam(0xa9789f), black = glow(0x16030a);
  const legs = monster.children.filter(m => m.position.y === 0.55);
  b = builder(monster);
  b.put(ball(0.42).scale(0.9, 0.9, 0.6), belly, 0, 0.68, 0.32);
  b.put(box(0.34, 0.17, 0.26), skin, 0, 1.17, 0.82);        // snout
  b.put(box(0.3, 0.08, 0.24), hide, 0, 0.98, 0.8, 0.25);   // lower jaw
  for (const x of [-1, 1]) {
    b.put(box(0.22, 0.07, 0.14), hide, x * 0.16, 1.42, 0.81, 0, 0, x * 0.35);   // angry brow
    b.put(box(0.03, 0.08, 0.02), black, x * 0.16, 1.33, 0.865);                 // pupil
    b.put(box(0.045, 0.035, 0.02), black, x * 0.08, 1.21, 0.955);               // nostril
    b.put(cone(0.13, 0.36, 4), skin, x * 0.43, 1.42, 0.35, 0, 0, -x * 1.1);     // ear
    b.put(cone(0.08, 0.38, 6), bone, x * 0.44, 1.93, 0.3, -0.7, 0, -x * 0.7);   // curved horn tip
    b.put(ball(0.25), hide, x * 0.47, 1.02, 0.12);                              // shoulder
    b.put(cone(0.07, 0.3, 5), bone, x * 0.6, 1.23, 0.1, 0, 0, -x * 0.6);
    for (const t of [0.05, 0.12]) b.put(cone(0.028, 0.1, 4), bone, x * t, 1.07, 0.92, Math.PI);
  }
  for (let i = 0; i < 5; i++) b.put(ball(0.2 - i * 0.03), i % 2 ? hide : skin, 0, 0.75 + i * i * 0.025, -0.6 - i * 0.18);
  b.put(cone(0.11, 0.3, 4), bone, 0, 1.22, -1.42, -0.9);
  b.done();
  for (const leg of legs) {
    const claws = builder(leg);
    claws.put(box(0.26, 0.12, 0.3), hide, 0, -0.5, 0.05);
    for (const x of [-0.08, 0, 0.08]) claws.put(cone(0.035, 0.17, 4), bone, x, -0.53, 0.26, Math.PI / 2);
    claws.done();
  }

  let time = 0;
  return {
    update(dt) {
      time += dt;
      const open = THREE.MathUtils.clamp(-lid.rotation.x / 1.9, 0, 1);
      hasp.rotation.x = -Math.min(1, open * 3) * 1.4;
      shine.material.opacity = open * (0.35 + Math.sin(time * 4) * 0.12);
      halo.rotation.y = time * 0.25;
      halo.position.y = Math.sin(time * 1.3) * 0.15;
      rune.color.setHSL(0.47, 1, 0.55 + Math.sin(time * 2) * 0.18);
    }
  };
}
