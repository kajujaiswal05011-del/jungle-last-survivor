import * as THREE from 'three';
import './style.css';

const $ = id => document.getElementById(id);
const canvas = $('game');
const touch = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc9b0);
scene.fog = new THREE.Fog(0x9fc9b0, 15, 70);
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xeaffd8, 0x35462a, 2));
const sun = new THREE.DirectionalLight(0xfff0c0, 1.5);
sun.position.set(10, 20, 5);
scene.add(sun);

const mat = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0x3f6b32));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Fixed "random" numbers, so the jungle is the same on every visit
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pathX = z => Math.sin(z * 0.08) * 5;
const LIMIT = 50;           // edge of the play area
const solids = [];          // things the player cannot walk through

const dummy = new THREE.Object3D();
function many(geometry, color, items) {
  const mesh = new THREE.InstancedMesh(geometry, mat(color), items.length);
  items.forEach((it, i) => {
    dummy.position.set(it.x, it.y * it.s, it.z);
    dummy.scale.setScalar(it.s);
    dummy.rotation.y = it.x * 3;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  scene.add(mesh);
}

function scatter(count, gap, y, min, max) {
  const list = [];
  while (list.length < count) {
    const x = rand() * 110 - 55, z = rand() * 110 - 55;
    if (Math.abs(x - pathX(z)) > gap) list.push({ x, z, y, s: min + rand() * (max - min) });
  }
  return list;
}

const trees = scatter(260, 3.5, 0, 0.8, 1.4);
many(new THREE.CylinderGeometry(0.25, 0.4, 4, 6).translate(0, 2, 0), 0x6b4a2b, trees);
many(new THREE.ConeGeometry(2, 3, 7).translate(0, 4.5, 0), 0x24572e, trees);
many(new THREE.ConeGeometry(1.4, 2.5, 7).translate(0, 6, 0), 0x2f7038, trees);
trees.forEach(t => solids.push({ x: t.x, z: t.z, r: 0.4 * t.s }));

const rocks = scatter(60, 2.5, 0.2, 0.4, 1.1);
many(new THREE.DodecahedronGeometry(0.8), 0x7d8278, rocks);
rocks.forEach(t => solids.push({ x: t.x, z: t.z, r: 0.7 * t.s }));

many(new THREE.ConeGeometry(0.15, 0.6, 3), 0x69a83f, scatter(touch ? 900 : 1800, 1.8, 0.3, 0.6, 1.4));

// Walking path
const tile = new THREE.CircleGeometry(1.6, 8).rotateX(-Math.PI / 2);
const path = [];
for (let z = -55; z <= 55; z += 1.2) path.push({ x: pathX(z), y: 0.02, z, s: 1 });
many(tile, 0xa98a57, path);

// Player
const pos = new THREE.Vector3(pathX(40), 0, 40);
let yaw = 0, pitch = 0, vy = 0, playing = false;
const keys = {};
const stick = { x: 0, y: 0, id: null };

const jump = () => { if (playing && pos.y === 0) vy = 6; };
function look(dx, dy, speed) {
  yaw -= dx * speed;
  pitch = THREE.MathUtils.clamp(pitch - dy * speed, -1.4, 1.4);
}
function lock() {
  if (!touch) canvas.requestPointerLock()?.catch(() => {});
}

$('play').disabled = false;
$('play').textContent = 'Play';
$('play').onclick = () => {
  playing = true;
  $('menu').hidden = true;
  $('hud').hidden = false;
  lock();
};

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); jump(); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
addEventListener('mousemove', e => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0022);
});

// Touch look: one finger, tracked separately from the joystick
let drag = null;
canvas.addEventListener('pointerdown', e => {
  if (!playing) return;
  if (e.pointerType === 'mouse') return lock();
  if (drag) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  look(e.clientX - drag.x, e.clientY - drag.y, 0.005);
  drag.x = e.clientX;
  drag.y = e.clientY;
});
const endDrag = e => { if (drag?.id === e.pointerId) drag = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// Joystick
function moveStick(e) {
  if (e.pointerId !== stick.id) return;
  const r = $('stick').getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / 45;
  let y = (e.clientY - r.top - r.height / 2) / 45;
  const len = Math.max(1, Math.hypot(x, y));
  stick.x = x / len;
  stick.y = y / len;
  $('knob').style.transform = `translate(${stick.x * 40}px, ${stick.y * 40}px)`;
}
function endStick(e) {
  if (e.pointerId !== stick.id) return;
  Object.assign(stick, { x: 0, y: 0, id: null });
  $('knob').style.transform = '';
}
$('stick').addEventListener('pointerdown', e => {
  stick.id = e.pointerId;
  $('stick').setPointerCapture(e.pointerId);
  moveStick(e);
});
$('stick').addEventListener('pointermove', moveStick);
$('stick').addEventListener('pointerup', endStick);
$('stick').addEventListener('pointercancel', endStick);
$('jump').addEventListener('pointerdown', jump);
addEventListener('contextmenu', e => e.preventDefault());

function update(dt) {
  let x = stick.x + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  let f = -stick.y + (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const len = Math.max(1, Math.hypot(x, f));
  const step = 5 * dt / len;
  pos.x += (-Math.sin(yaw) * f + Math.cos(yaw) * x) * step;
  pos.z += (-Math.cos(yaw) * f - Math.sin(yaw) * x) * step;

  // Push the player out of trees and rocks
  for (const s of solids) {
    const dx = pos.x - s.x, dz = pos.z - s.z;
    const d = Math.hypot(dx, dz), min = s.r + 0.35;
    if (d < min && d > 0) {
      pos.x = s.x + dx / d * min;
      pos.z = s.z + dz / d * min;
    }
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -LIMIT, LIMIT);
  pos.z = THREE.MathUtils.clamp(pos.z, -LIMIT, LIMIT);

  vy -= 16 * dt;
  pos.y = Math.max(0, pos.y + vy * dt);
  if (pos.y === 0) vy = 0;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (playing) update(dt);
  camera.position.set(pos.x, pos.y + 1.7, pos.z);
  camera.rotation.set(pitch, yaw, 0);
  renderer.render(scene, camera);
});
