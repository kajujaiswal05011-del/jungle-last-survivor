import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const LIMIT = 50;
export const pathX = z => Math.sin(z * 0.08) * 5;
const CAMP = { x: 14, z: 12, r: 11 };   // crash-site clearing
export const ALTAR = { x: -32, z: -34 };   // hidden deep in the jungle
export const POND = { x: 26, z: -28, r: 7 };
const ramp = d => THREE.MathUtils.smoothstep(d, 0, 9);

// Ground height at any point. Flat on the path and clearing, hills elsewhere.
export function heightAt(x, z) {
  const flat = Math.min(ramp(Math.abs(x - pathX(z)) - 2), ramp(Math.hypot(x - CAMP.x, z - CAMP.z) - CAMP.r), ramp(Math.hypot(x - ALTAR.x, z - ALTAR.z) - 5),
    ramp(Math.hypot(x - POND.x, z - POND.z) - POND.r - 1));
  const hills = Math.sin(x * 0.13) * Math.cos(z * 0.11) * 1.8 + Math.sin((x + z) * 0.23) * 0.4;
  const rim = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - LIMIT) * 0.5;
  const bumps = Math.sin(x * 0.41) * Math.sin(z * 0.37) * 0.25;
  const fromPond = Math.hypot(x - POND.x, z - POND.z);
  const pond = THREE.MathUtils.smoothstep(fromPond, POND.r - 4, POND.r + 1);   // 0 in the pond
  return ((hills + bumps) * flat + rim) * pond - (1 - pond) * 0.9;
}

export function buildWorld(scene, lowPower) {
  const solids = [];
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  scene.background = new THREE.Color(0x8fb8a8);
  scene.fog = new THREE.Fog(0x8fb8a8, 10, 65);
  scene.add(new THREE.HemisphereLight(0xd8f0e0, 0x2c3a20, 1.8));
  const sun = new THREE.DirectionalLight(0xffd59a, 2);
  sun.position.set(-20, 25, 10);
  scene.add(sun);

  const materials = {};
  const mat = color => materials[color] ??= new THREE.MeshLambertMaterial({ color, flatShading: true });

  // Terrain with patchy colours
  const land = new THREE.PlaneGeometry(150, 150, 100, 100).rotateX(-Math.PI / 2);
  const p = land.attributes.position, colors = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, heightAt(x, z));
    const edge = Math.min(Math.abs(x - pathX(z)) - 1.6, Math.hypot(x - CAMP.x, z - CAMP.z) - 6);
    c.set(0x4a7a32).lerp(new THREE.Color(0x2f5a2c), 0.5 + 0.5 * Math.sin(x * 0.19) * Math.sin(z * 0.23));
    c.lerp(new THREE.Color(0xa8854f), 1 - THREE.MathUtils.smoothstep(edge, -0.5, 1.5));
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 1.5) c.set(0x9a8a5c);
    c.offsetHSL(0, 0, (rand() - 0.5) * 0.06);
    colors.push(c.r, c.g, c.b);
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(land, new THREE.MeshLambertMaterial({ vertexColors: true })));
  scene.children.at(-1).userData.ground = true;
  land.computeVertexNormals();

  function scatter(count, gap, min, max) {
    const list = [];
    while (list.length < count) {
      const x = rand() * 116 - 58, z = rand() * 116 - 58;
      if (Math.abs(x - pathX(z)) > gap && Math.hypot(x - CAMP.x, z - CAMP.z) > CAMP.r + gap - 2
          && Math.hypot(x - ALTAR.x, z - ALTAR.z) > 4 + gap
          && Math.hypot(x - POND.x, z - POND.z) > POND.r + 0.5)
        list.push({ x, z, s: min + rand() * (max - min) });
    }
    return list;
  }

  // Plants are grouped into square chunks so off-screen ones are not drawn
  const dummy = new THREE.Object3D();
  function many(geometry, color, items, material, thin = false) {
    const chunks = {};
    for (const it of items) (chunks[Math.floor(it.x / 30) + ',' + Math.floor(it.z / 30)] ??= []).push(it);
    for (const list of Object.values(chunks)) {
      const mesh = new THREE.InstancedMesh(geometry, material ?? mat(color), list.length);
      mesh.userData.thin = thin;
      list.forEach((it, i) => {
        dummy.position.set(it.x, heightAt(it.x, it.z) - 0.1, it.z);
        dummy.scale.setScalar(it.s);
        dummy.rotation.y = it.x * 3;
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      scene.add(mesh);
    }
  }

  // Detailed trees: trunk, branches and layered foliage, shaded darker underneath
  const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  function shaded(parts, color) {
    const g = mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q));
    g.computeBoundingBox();
    const { min, max } = g.boundingBox, a = g.attributes.position, list = [], k = new THREE.Color();
    for (let i = 0; i < a.count; i++) {
      k.set(color).multiplyScalar(0.6 + 0.8 * (a.getY(i) - min.y) / (max.y - min.y));
      list.push(k.r, k.g, k.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(list, 3));
    return g;
  }
  const blob = (r, x, y, z) => new THREE.IcosahedronGeometry(r, 1).scale(1, 0.75, 1).translate(x, y, z);
  const limb = (y, tilt, turn) => new THREE.CylinderGeometry(0.07, 0.13, 1.8, 5).translate(0, 0.9, 0).rotateZ(tilt).rotateY(turn).translate(0, y, 0);
  const trunk = shaded([new THREE.CylinderGeometry(0.22, 0.4, 4.6, 8).translate(0, 2.3, 0),
    new THREE.ConeGeometry(0.65, 0.9, 7).translate(0, 0.4, 0), limb(2.6, 0.9, 0), limb(3.1, -0.8, 1.2), limb(3.5, 0.7, 4)], 0x6e4a2e);
  const forms = [
    shaded([0, 1, 2, 3].map(i => new THREE.ConeGeometry(2.1 - i * 0.4, 2, 10).translate(0, 3.3 + i * 1.05, 0)), 0x2a6238),
    shaded([blob(1.6, 0, 5.3, 0), blob(1.2, -1.4, 4.4, 0.2), blob(1.1, 1.3, 4.6, -0.4), blob(1, 0.3, 4.5, 1.3), blob(0.9, -0.2, 6.2, -0.5)], 0x4f8c33),
    shaded([blob(1.3, -1.2, 4.9, 0), blob(1.3, 1.1, 5.4, 0.5), blob(1, 0, 6, -0.8), blob(0.8, 0.4, 3.9, -1.3)], 0x6d9a35)
  ];
  const pines = scatter(150, 3.5, 0.8, 1.5);
  const leafy = scatter(140, 3.5, 0.8, 1.4);
  const wide = scatter(90, 3.5, 0.8, 1.3);
  many(trunk, 0, [...pines, ...leafy, ...wide], leafMat);
  [pines, leafy, wide].forEach((list, i) => many(forms[i], 0, list, leafMat));
  for (const t of [...pines, ...leafy, ...wide]) solids.push({ x: t.x, z: t.z, r: 0.4 * t.s });

  const rocks = scatter(90, 2.8, 0.4, 1.3);
  many(new THREE.DodecahedronGeometry(0.8).translate(0, 0.3, 0), 0x777d74, rocks);
  for (const t of rocks) solids.push({ x: t.x, z: t.z, r: 0.7 * t.s });

  many(new THREE.IcosahedronGeometry(0.8, 0).scale(1, 0.7, 1).translate(0, 0.4, 0), 0x4d8a34, scatter(260, 2.5, 0.5, 1.2));
  many(new THREE.ConeGeometry(0.14, 0.7, 3).translate(0, 0.35, 0), 0x7bb244, scatter(lowPower ? 2600 : 3800, 1.7, 0.6, 1.4), null, true);

  // Grass tufts gaps filled with flowers and path pebbles
  for (const color of [0xffd84a, 0xf06fa0, 0xe9f0ff])
    many(new THREE.OctahedronGeometry(0.09).translate(0, 0.45, 0), color, scatter(150, 1.8, 0.6, 1.3), null, true);
  const pebbles = [];
  for (let z = -55; z < 55; z += 0.7) pebbles.push({ x: pathX(z) + (rand() - 0.5) * 3, z, s: 0.4 + rand() });
  many(new THREE.DodecahedronGeometry(0.11).translate(0, 0.1, 0), 0x9c9484, pebbles, null, true);

  // Crashed airplane (built from simple shapes)
  function part(parent, geometry, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geometry, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (a, b, len) => new THREE.CylinderGeometry(a, b, len, 9).rotateZ(-Math.PI / 2);
  const white = 0xd9d6c8, red = 0xb3432f, dark = 0x26302f;

  const plane = new THREE.Group();
  plane.position.set(CAMP.x + 2, 0, CAMP.z - 2);
  scene.add(plane);
  part(plane, tube(1.3, 1.3, 6), white, 0, 1.1, 0, 0, 0, -0.06);        // body
  part(plane, tube(0.4, 1.3, 1.8), red, 3.9, 0.9, 0, 0, 0, -0.06);      // nose
  part(plane, box(0.15, 2.4, 0.25), dark, 4.85, 0.85, 0, 0.7);          // propeller
  part(plane, box(1.8, 0.18, 5), white, 0.5, 1.1, 3.4, 0.17);           // wing still attached
  part(plane, box(1.8, 0.18, 5), white, -1, 0.2, -5.5, 0, 0.7);         // broken wing
  part(plane, tube(1.1, 0.4, 3), white, -5.2, 0.8, 0.9, 0, -0.35, 0.1); // torn-off tail
  part(plane, box(1.2, 2, 0.15), red, -6.2, 2.1, 0.55, 0, -0.35, 0.3);  // tail fin
  for (let x = -2; x <= 2; x++) part(plane, box(0.5, 0.45, 2.65), dark, x, 1.45, 0);
  for (const x of [-2.2, 0, 2.2, 3.8]) solids.push({ x: plane.position.x + x, z: plane.position.z, r: 1.3 });
  solids.push({ x: plane.position.x - 5.2, z: plane.position.z + 0.9, r: 1.3 });

  // Treasure chest (closed for now)
  const chest = new THREE.Group();
  chest.position.set(CAMP.x - 3, 0, CAMP.z + 4);
  chest.rotation.y = -0.6;
  chest.name = 'chest';
  scene.add(chest);
  const lid = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0, 0, 0.45);
  part(chest, box(1.4, 0.7, 0.9), 0x7a4a22, 0, 0.35, 0);
  const top = part(chest, lid, 0x8c5828, 0, 0.7, -0.45);   // pivot = rear hinge
  top.name = 'lid';
  top.material = new THREE.MeshLambertMaterial({ color: 0x8c5828, flatShading: true, side: THREE.DoubleSide });
  part(top, box(1.4, 0.05, 0.9), 0x5a3418, 0, 0.025, 0.45);   // closes the underside of the lid
  for (const x of [-0.5, 0.5]) part(chest, box(0.12, 0.74, 0.94), 0xe0ad35, x, 0.36, 0);
  part(chest, box(0.22, 0.28, 0.08), 0xe0ad35, 0, 0.62, 0.48);
  solids.push({ x: chest.position.x, z: chest.position.z, r: 0.75 });

  return solids;
}
