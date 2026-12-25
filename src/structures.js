// Stage 2: the ancient temple (north) and the ancient ruins (south)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AREAS } from './world.js';

// Both sites are on flat ground (height 0), inside the clearings made in Stage 1.
// All positions below are measured from the centre of each site.
export function buildStructures(scene, solids) {
  const lam = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const stone = lam(0x8b8a78), darkStone = lam(0x5f665c), moss = lam(0x477a32);
  const glow = new THREE.MeshBasicMaterial({ color: 0x7fffe0 });

  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (top, bottom, h, n = 8) => new THREE.CylinderGeometry(top, bottom, h, n);
  const rock = r => new THREE.DodecahedronGeometry(r);

  // Pieces are merged into one mesh per material, which keeps phones fast
  function site(name, build) {
    const centre = AREAS.find(a => a.name === name);
    const parts = new Map(), dummy = new THREE.Object3D();
    const put = (geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.updateMatrix();
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.applyMatrix4(dummy.matrix);
      if (!parts.has(material)) parts.set(material, []);
      parts.get(material).push(g);
    };
    // Invisible collision shapes
    const circle = (x, z, r) => solids.push({ x: centre.x + x, z: centre.z + z, r });
    const block = (x, z, w, d) => {
      const solid = { x: centre.x + x, z: centre.z + z, hw: w / 2, hd: d / 2 };
      solids.push(solid);
      return solid;
    };

    // For objects that must stay separate, so they can move
    const group = new THREE.Group();
    build({ put, circle, block, add: mesh => group.add(mesh) });

    for (const [material, list] of parts) group.add(new THREE.Mesh(mergeGeometries(list), material));
    // Hidden when far away in the fog
    const lod = new THREE.LOD();
    lod.position.set(centre.x, 0, centre.z);
    lod.addLevel(group, 0);
    lod.addLevel(new THREE.Object3D(), 95);
    scene.add(lod);
  }

  // The hidden stone door in the temple's west wall
  let door, doorSolid;

  // ---- Ancient temple (the entrance faces south, towards the camp) ----
  site('temple', ({ put, circle, block, add }) => {
    // A wall that is both visible and solid, with a mossy top
    const wall = (x, z, w, d) => {
      put(box(w, 4.2, d), stone, x, 2.1, z);
      put(box(w + 0.2, 0.25, d + 0.2), moss, x, 4.25, z);
      put(box(w + 0.15, 0.4, d + 0.15), darkStone, x, 0.2, z);
      block(x, z, w, d);
    };
    put(box(14, 0.08, 8), darkStone, 0, 0.02, -9.5);   // shrine floor
    wall(0, -13, 14, 1);        // back
    wall(-6.5, -11.625, 1, 1.75);   // left, behind the hidden door
    wall(-6.5, -7.375, 1, 1.75);    // left, in front of the hidden door
    put(box(1, 1, 2.5), stone, -6.5, 3.7, -9.5);          // stone over the hidden door
    put(box(1.2, 0.25, 2.5), moss, -6.5, 4.25, -9.5);

    // Small hidden chamber behind the door
    put(box(4, 0.08, 4), darkStone, -8.5, 0.02, -9.25);
    wall(-10.5, -9.25, 1, 5.5);
    wall(-8.5, -11.5, 3, 1);
    wall(-8.5, -7, 3, 1);
    put(box(4.6, 0.4, 5.5), darkStone, -8.75, 4.5, -9.25);   // chamber roof

    // The door looks like part of the wall until it opens
    door = new THREE.Group();
    const slab = new THREE.Mesh(box(1, 3.2, 2.5), stone);
    slab.position.y = 1.6;
    const trim = new THREE.Mesh(box(1.15, 0.4, 2.5), darkStone);
    trim.position.y = 0.2;
    const mark = new THREE.Mesh(box(0.06, 0.7, 0.25), glow);
    mark.position.set(0.55, 2.2, 0.5);
    door.add(slab, trim, mark);
    door.position.set(-6.5, 0, -9.5);
    add(door);
    doorSolid = block(-6.5, -9.5, 1, 2.5);
    wall(6.5, -9.5, 1, 6);      // right
    wall(-5.25, -6, 3.5, 1);    // front, left of the door
    wall(5.25, -6, 3.5, 1);     // front, right of the door
    put(box(7.6, 1, 1.2), darkStone, 0, 4.2, -6);      // stone over the door
    put(box(0.8, 0.8, 0.15), glow, 0, 4.2, -5.35, 0, 0, Math.PI / 4);

    // Stepped tower roof
    [[14.6, 8.6], [11, 6.4], [7.6, 4.6], [4.4, 3]].forEach(([w, d], i) => {
      put(box(w, 1, d), i % 2 ? darkStone : stone, 0, 4.9 + i, -9.5);
      put(box(w + 0.3, 0.14, d + 0.3), moss, 0, 5.4 + i, -9.5);
    });
    put(new THREE.ConeGeometry(1.2, 2.2, 4), stone, 0, 9.5, -9.5, 0, Math.PI / 4);

    // Shrine with a glowing crystal
    put(box(2, 1.1, 1.2), stone, 0, 0.55, -11.4);
    put(box(2.3, 0.2, 1.45), darkStone, 0, 1.15, -11.4);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), glow);
    crystal.name = 'temple-crystal';
    crystal.position.set(0, 1.95, -11.4);
    add(crystal);
    block(0, -11.4, 2.3, 1.45);
    for (const x of [-5.95, 5.95]) for (const z of [-11, -9, -7.5])
      if (x > 0 || z !== -9) put(box(0.06, 0.7, 0.25), glow, x, 2.2, z);   // that one is on the door

    // Guardian statues beside the door
    for (const x of [-4.6, 4.6]) {
      put(box(1.1, 0.6, 1.1), darkStone, x, 0.3, -4.6);
      put(cyl(0.35, 0.55, 1.4, 6), stone, x, 1.3, -4.6);
      put(rock(0.45), stone, x, 2.35, -4.6);
      for (const e of [-0.15, 0.15]) put(box(0.1, 0.08, 0.06), glow, x + e, 2.42, -4.18);
      for (const h of [-0.25, 0.25]) put(new THREE.ConeGeometry(0.12, 0.4, 5), darkStone, x + h, 2.85, -4.6, 0, 0, -h * 2);
      circle(x, -4.6, 0.65);
    }

    // Courtyard pillars
    for (const x of [-5.5, 5.5]) for (const z of [-3, 7]) {
      put(box(1.2, 0.4, 1.2), darkStone, x, 0.2, z);
      put(cyl(0.4, 0.5, 3.8), stone, x, 2.3, z);
      put(box(1.15, 0.4, 1.15), darkStone, x, 4.35, z);
      put(rock(0.4), moss, x, 4.7, z);
      circle(x, z, 0.6);
    }
  });

  // ---- Ancient ruins ----
  site('ruins', ({ put, circle, block }) => {
    // A crumbling wall made of uneven blocks
    const wall = (x, z, w, d) => {
      const alongX = w > d, length = Math.max(w, d), count = Math.round(length);
      const step = length / count;
      for (let i = 0; i < count; i++) {
        const offset = -length / 2 + step * (i + 0.5);
        const height = 1.3 + ((i * 7 + Math.round(length)) % 5) * 0.45;
        const px = alongX ? x + offset : x, pz = alongX ? z : z + offset;
        put(box(alongX ? step * 0.97 : w, height, alongX ? d : step * 0.97), i % 3 ? stone : darkStone, px, height / 2, pz);
        if (i % 2) put(box(alongX ? step : w + 0.1, 0.16, alongX ? d + 0.1 : step), moss, px, height + 0.05, pz);
      }
      block(x, z, w, d);
    };
    wall(-9, 2, 0.9, 8);
    wall(10, 3, 0.9, 6);
    wall(-4.5, 10, 7, 0.9);
    wall(9, 10, 4, 0.9);

    // Broken archway over the path
    for (const [x, height] of [[-4.8, 4.2], [1.2, 3.4]]) {
      put(box(1, height, 1), stone, x, height / 2, -6);
      put(box(1.25, 0.35, 1.25), darkStone, x, 0.17, -6);
      circle(x, -6, 0.65);
    }
    put(box(3.6, 0.6, 0.9), darkStone, -3.4, 4.45, -6, 0, 0, -0.05);
    put(box(1.4, 0.25, 1), moss, -4.4, 4.9, -6);

    // Broken columns of different heights
    [[-6, 4, 2.6], [-6, 8, 1.2], [6.5, 6, 3.3], [7, 1, 1.6]].forEach(([x, z, height], i) => {
      put(cyl(0.55, 0.65, 0.35), darkStone, x, 0.17, z);
      put(cyl(0.42, 0.48, height), stone, x, height / 2 + 0.3, z);
      put(rock(0.35), i % 2 ? moss : stone, x, height + 0.4, z, i, i * 2);
      circle(x, z, 0.6);
    });

    // A fallen column
    put(cyl(0.45, 0.45, 3.6), stone, -4, 0.45, 2, 0, 0, Math.PI / 2);
    put(box(0.9, 0.12, 0.7), moss, -4.6, 0.92, 2);
    block(-4, 2, 3.6, 0.9);

    // Glowing carvings on the old walls
    for (const z of [0, 2, 4]) put(box(0.06, 0.45, 0.45), glow, -8.52, 1, z, Math.PI / 4);

    // Small rubble that you can walk over
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4, r = 3 + (i * 5) % 11;
      put(rock(0.12 + (i % 4) * 0.06), [stone, darkStone, moss][i % 3], Math.cos(a) * r, 0.08, Math.sin(a) * r, i, i * 3);
    }
  });

  return doorControl(scene, door, doorSolid);
}

// Opens the hidden door: a shake, then the stone slides underground
function doorControl(scene, door, solid) {
  const SHAKE = 0.6, TIME = 3;
  const temple = AREAS.find(a => a.name === 'temple');
  const home = door.position.clone();

  // Dust puffs along the foot of the door, on both sides
  const COUNT = 50, start = [], points = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) start.push({
    side: i % 2 ? 1 : -1,
    z: ((i * 17) % COUNT) / COUNT * 2.6 - 1.3,
    speed: 0.3 + (i % 5) * 0.14,
    offset: ((i * 7) % COUNT) / COUNT
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const material = new THREE.PointsMaterial({ color: 0xc2b08a, size: 0.22, transparent: true, depthWrite: false });
  const dust = new THREE.Points(geometry, material);
  dust.position.set(temple.x - 6.5, 0, temple.z - 9.5);
  dust.frustumCulled = false;   // the points move every frame
  dust.visible = false;
  scene.add(dust);

  let time = null, opened = false, first = true;
  function finish() {
    opened = true;
    time = null;
    door.visible = dust.visible = false;
    solid.x = 1e9;   // moved far away: the doorway is now walkable
  }

  return {
    // Call every frame while playing. "unlocked" is the saved Ancient Shield unlock
    update(dt, unlocked) {
      // Already unlocked when the game starts (Continue or Survival): open at once
      if (first) { first = false; if (unlocked) finish(); }
      if (opened || !unlocked) return;
      if (time === null) {
        time = 0;
        dispatchEvent(new CustomEvent('sfx', { detail: 'door' }));
        navigator.vibrate?.([80, 50, 80, 50, 120]);
      }
      time += dt;
      if (time >= TIME) return finish();

      const k = Math.max(0, (time - SHAKE) / (TIME - SHAKE));
      const shake = 0.035 * (1 - k * 0.6);
      door.position.set(home.x + Math.sin(time * 61) * shake * 0.5, -3.4 * k * k * (3 - 2 * k), home.z + Math.sin(time * 47) * shake);

      // Fewer particles on the Low and Medium graphics settings
      geometry.setDrawRange(0, scene.fog.far < 55 ? 14 : scene.fog.far < 70 ? 30 : COUNT);
      start.forEach((p, i) => {
        const age = (time * p.speed * 2 + p.offset) % 1;
        points[i * 3] = p.side * (0.6 + age * 0.8);
        points[i * 3 + 1] = 0.1 + Math.sin(age * Math.PI) * p.speed;
        points[i * 3 + 2] = p.z * (1 + age * 0.3);
      });
      geometry.attributes.position.needsUpdate = true;
      material.opacity = Math.min(0.85, time * 3, (TIME - time) * 2);
      dust.visible = true;
    }
  };
}
