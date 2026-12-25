import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGroundMaterial, groundWeights } from './ground.js';
import { createGrass, createBushes } from './vegetation.js';

export const LIMIT = 95;
import { createSolids } from './collision.js';
export const pathX = z => Math.sin(z * 0.08) * 5;
const CAMP = { x: 14, z: 12, r: 11 };   // crash-site clearing
export const ALTAR = { x: -32, z: -34 };   // hidden deep in the jungle
export const POND = { x: 26, z: -28, r: 7 };
const ramp = d => THREE.MathUtils.smoothstep(d, 0, 9);

// Ground height at any point. Flat on the path and clearing, hills elsewhere.
// Sites for the four new areas (buildings come in later stages)
export const AREAS = [
  { name: 'temple', x: 0, z: -80, r: 14 }, { name: 'village', x: 75, z: 5, r: 16 },
  { name: 'falls', x: -75, z: -5, r: 14 }, { name: 'ruins', x: 0, z: 80, r: 14 }
];
// Trails as lists of points. The original path (pathX) continues north and south
const TRAILS = [
  [[20, 12], [35, 0], [55, 5], [75, 5]],
  [[-2, -34], [-32, -34], [-45, -20], [-60, -8], [-75, -5]],
  [[75, 5], [62, -55], [0, -80], [-60, -55], [-75, -5], [-55, 55], [0, 80], [55, 58], [75, 5]]
];
const SEGMENTS = TRAILS.flatMap(t => t.slice(1).map((b, i) => [...t[i], b[0] - t[i][0], b[1] - t[i][1]]));
function sideTrail(x, z) {
  let best = Infinity;
  for (const [ax, az, dx, dz] of SEGMENTS) {
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * k, z - az - dz * k));
  }
  return best;
}
export const trailDist = (x, z) => Math.min(Math.abs(x - pathX(z)), sideTrail(x, z));

export function heightAt(x, z) {
  const flat = Math.min(ramp(trailDist(x, z) - 2), ...AREAS.map(a => ramp(Math.hypot(x - a.x, z - a.z) - a.r)), ramp(Math.hypot(x - CAMP.x, z - CAMP.z) - CAMP.r), ramp(Math.hypot(x - ALTAR.x, z - ALTAR.z) - 5),
    ramp(Math.hypot(x - POND.x, z - POND.z) - POND.r - 1));
  const hills = Math.sin(x * 0.13) * Math.cos(z * 0.11) * 1.8 + Math.sin((x + z) * 0.23) * 0.4;
  const rim = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - LIMIT) * 0.5;
  const bumps = Math.sin(x * 0.41) * Math.sin(z * 0.37) * 0.25;
  const fromPond = Math.hypot(x - POND.x, z - POND.z);
  const pond = THREE.MathUtils.smoothstep(fromPond, POND.r - 4, POND.r + 1);   // 0 in the pond
  return ((hills + bumps) * flat + rim) * pond - (1 - pond) * 0.9;
}

export function buildWorld(scene, lowPower) {
  const solids = createSolids();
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

  // Terrain in square tiles, so tiles out of sight are not drawn
  const groundMat = createGroundMaterial({ size: 512 });
  groundMat.vertexColors = true;   // tint that keeps paths lighter than the jungle floor
  const n = new THREE.Vector3();
  const TILE = 40;
  for (let tx = -100; tx <= 100; tx += TILE) for (let tz = -100; tz <= 100; tz += TILE) {
    const land = new THREE.PlaneGeometry(TILE, TILE, 24, 24).rotateX(-Math.PI / 2).translate(tx, 0, tz);
    const p = land.attributes.position, normals = land.attributes.normal, colors = [], mix = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, heightAt(x, z));
      n.set(heightAt(x - 0.5, z) - heightAt(x + 0.5, z), 1, heightAt(x, z - 0.5) - heightAt(x, z + 0.5)).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
      let edge = Math.min(trailDist(x, z) - 1.6, Math.hypot(x - CAMP.x, z - CAMP.z) - 6);
      for (const area of AREAS) edge = Math.min(edge, Math.hypot(x - area.x, z - area.z) - area.r * 0.6);
      mix.push(...groundWeights(x, z, edge, Math.hypot(x - POND.x, z - POND.z) - POND.r));
      const onPath = 1 - THREE.MathUtils.smoothstep(edge, -0.5, 1.5);
      colors.push(0.8 + 0.5 * onPath, 0.88 + 0.3 * onPath, 0.75 + 0.3 * onPath);
    }
    land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    land.setAttribute('groundMix', new THREE.Float32BufferAttribute(mix, 4));
    const mesh = new THREE.Mesh(land, groundMat);
    mesh.userData.ground = true;
    scene.add(mesh);
  }
  // Keeps the random sequence where it was, so the original forest does not move
  for (let i = 0; i < 10201; i++) rand();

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
  function many(geometry, color, items, material, thin = false, far = null) {
    const chunks = {};
    for (const it of items) (chunks[Math.floor(it.x / 30) + ',' + Math.floor(it.z / 30)] ??= []).push(it);
    for (const list of Object.values(chunks)) {
      const mesh = new THREE.InstancedMesh(geometry, material ?? mat(color), list.length);
      mesh.userData.thin = thin;
      mesh.userData.far = far;                  // simple shape used in the distance
      mesh.userData.hideFar = thin || far === 0; // 0: not drawn in the distance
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
  // The new outer forest has its own random numbers
  let outerSeed = 99;
  const rand2 = () => (outerSeed = (outerSeed * 16807) % 2147483647) / 2147483647;
  function grow(original, count, min, max) {
    const list = original.filter(t => sideTrail(t.x, t.z) > 3);
    for (let added = 0; added < count;) {
      const x = rand2() * 224 - 112, z = rand2() * 224 - 112;
      if (Math.max(Math.abs(x), Math.abs(z)) < 58 || trailDist(x, z) < 3.5
          || AREAS.some(a => Math.hypot(x - a.x, z - a.z) < a.r + 2)) continue;
      list.push({ x, z, s: min + rand2() * (max - min) });
      added++;
    }
    return list;
  }
  const block = (items, size) => {
    for (const t of items) if (Math.max(Math.abs(t.x), Math.abs(t.z)) < LIMIT + 2) solids.push({ x: t.x, z: t.z, r: size * t.s });
  };
  const allPines = grow(pines, 250, 0.8, 1.5), allLeafy = grow(leafy, 230, 0.8, 1.4), allWide = grow(wide, 150, 0.8, 1.3);
  const trees = [...allPines, ...allLeafy, ...allWide];
  many(trunk, 0, trees, leafMat, false, 0);
  [allPines, allLeafy, allWide].forEach((list, i) => many(forms[i], 0, list, leafMat, false,
    shaded([new THREE.ConeGeometry(1.9, 6.5, 5).translate(0, 3.9, 0)], [0x2a6238, 0x4f8c33, 0x6d9a35][i])));
  block(trees, 0.4);

  const rocks = grow(scatter(90, 2.8, 0.4, 1.3), 120, 0.4, 1.5);
  many(new THREE.DodecahedronGeometry(0.8).translate(0, 0.3, 0), 0x777d74, rocks);
  block(rocks, 0.7);

  // Each map chunk gets one bush shape, so no extra draw calls are added
  const bushes = createBushes(lowPower);
  const bushList = grow(scatter(260, 2.5, 0.5, 1.2), 320, 0.5, 1.2);
  bushes.geometries.forEach((geometry, k) => many(geometry, 0,
    bushList.filter(b => ((Math.floor(b.x / 30) + Math.floor(b.z / 30)) & 1) === k), bushes.material, false, 0));
  const grass = createGrass(lowPower);
  many(grass.geometry, 0, grow(scatter(lowPower ? 2600 : 3800, 1.7, 0.6, 1.4), lowPower ? 2500 : 4500, 0.6, 1.4), grass.material, true);

  // Grass tufts gaps filled with flowers and path pebbles
  for (const color of [0xffd84a, 0xf06fa0, 0xe9f0ff])
    many(new THREE.OctahedronGeometry(0.09).translate(0, 0.45, 0), color, scatter(150, 1.8, 0.6, 1.3), null, true);
  const pebbles = [];
  for (let z = -92; z < 92; z += 0.7) pebbles.push({ x: pathX(z) + (rand() - 0.5) * 3, z, s: 0.4 + rand() });
  many(new THREE.DodecahedronGeometry(0.11).translate(0, 0.1, 0), 0x9c9484, pebbles, null, true);

  // Pebbles on the side trails
  const stones = [];
  for (const [ax, az, dx, dz] of SEGMENTS) {
    for (let i = 0; i < Math.hypot(dx, dz); i += 1.2)
      stones.push({ x: ax + dx * i / Math.hypot(dx, dz) + rand2() - 0.5, z: az + dz * i / Math.hypot(dx, dz) + rand2() - 0.5, s: 0.5 + rand2() });
  }
  many(new THREE.DodecahedronGeometry(0.11).translate(0, 0.1, 0), 0x9c9484, stones, null, true);

  // A glowing marker stone at each new site
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7fffe0 });
  for (const a of AREAS) {
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.7, 4, 5), mat(0x6f7570));
    stone.position.set(a.x + 4, 2, a.z);
    const light = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), glowMat);
    light.position.y = 2.6;
    stone.add(light);
    scene.add(stone);
    solids.push({ x: a.x + 4, z: a.z, r: 0.7 });
  }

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
