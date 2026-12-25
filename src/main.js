import * as THREE from 'three';
import './style.css';
import { buildWorld, heightAt, pathX, LIMIT } from './world.js';
import { createCombat } from './combat.js';
import { createMagic } from './magic.js';
import { createGfx } from './gfx.js';
import { createModels } from './models.js';
import { createWeapons } from './weapons.js';
import { createUI } from './ui.js';
import { buildStructures } from './structures.js';
import { createInteractions } from './interactions.js';
import { createShield } from './shield.js';

const $ = id => document.getElementById(id);
const canvas = $('game');
const touch = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 420);
camera.rotation.order = 'YXZ';
const solids = buildWorld(scene, touch);
const temple = buildStructures(scene, solids);   // temple and ruins; before models and gfx, so they get shadows

// Player
const pos = new THREE.Vector3(pathX(40), 0, 40);
let yaw = 0, pitch = 0, vy = 0, playing = false;
const keys = {};
const stick = { x: 0, y: 0, id: null };

// Running: hold Shift on PC, or tap the Run button on a phone to switch it on and off
let runOn = false;
const vel = new THREE.Vector2();
const run = document.createElement('button');
run.textContent = 'Run';
run.style.cssText = 'position:fixed;right:calc(128px + env(safe-area-inset-right));bottom:calc(36px + env(safe-area-inset-bottom));width:68px;height:68px;border-radius:50%;border:2px solid #fff7;color:#fff;font-size:16px;touch-action:none';
const paintRun = () => { run.style.background = runOn ? '#c98a14' : '#0005'; };
paintRun();
run.addEventListener('pointerdown', () => { if (!tired) runOn = !runOn; paintRun(); });
if (touch) $('hud').append(run);

const jump = () => { if (playing && !magic.busy && !ui.paused && pos.y === 0) vy = 6; };
function look(dx, dy, speed) {
  yaw -= dx * speed;
  pitch = THREE.MathUtils.clamp(pitch - dy * speed, -1.4, 1.4);
}
const combat = createCombat({
  scene, camera, canvas, pos, solids,
  getYaw: () => yaw,
  isPlaying: () => playing && !magic.busy && !ui.paused,   // no attacking during the ritual
  reset: () => { pos.set(pathX(40), 0, 40); yaw = pitch = vy = 0; vel.set(0, 0); runOn = false; paintRun(); setStamina(100); magic.reset(); }
});
const magic = createMagic({ scene, camera, pos, solids, combat, isPlaying: () => playing && !ui.paused });
const models = createModels({ scene, monster: combat.monster });   // before gfx, so it gets shadows
const gfx = createGfx({ renderer, scene, camera, pos, monster: combat.monster, touch });
// Stamina bar, under the health bar
let stamina = 100, tired = false;
$('hud').insertAdjacentHTML('beforeend', '<div class="bar" style="left:14px;top:calc(56px + env(safe-area-inset-top))">Stamina<i></i></div>');
const staminaFill = $('hud').lastElementChild.lastElementChild;
function setStamina(value) {
  stamina = THREE.MathUtils.clamp(value, 0, 100);
  if (stamina === 0) { tired = true; runOn = false; paintRun(); }
  if (stamina >= 25) tired = false;
  staminaFill.style.transform = `scaleX(${stamina / 100})`;
  staminaFill.style.background = tired ? '#888' : '#3fb6e8';
  run.style.opacity = tired ? 0.4 : 1;
}
setStamina(100);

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
  const running = !tired && (runOn || keys.ShiftLeft || keys.ShiftRight) && Math.hypot(x, f) > 0.1;
  setStamina(stamina + (running ? -22 : 14) * dt);   // about 4.5 s of running, 7 s to refill
  const speed = (running ? 8 : 5) / len;
  const ease = 1 - Math.exp(-10 * dt);   // smooth speeding up and slowing down
  vel.x += ((-Math.sin(yaw) * f + Math.cos(yaw) * x) * speed - vel.x) * ease;
  vel.y += ((-Math.cos(yaw) * f - Math.sin(yaw) * x) * speed - vel.y) * ease;
  pos.x += vel.x * dt;
  pos.z += vel.y * dt;

  // Push the player out of trees and rocks
  solids.resolve(pos, 0.35);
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

const weapons = createWeapons({ camera, dagger: combat.dagger, loot: combat.loot });
const ui = createUI({ pos, combat, magic, lock, getYaw: () => yaw, setYaw: v => { yaw = v; } });
const canAct = () => playing && !ui.paused && !magic.busy && !combat.dead;
const shield = createShield({ scene, camera, pos, combat, magic, isPlaying: canAct });
const interactions = createInteractions({ scene, camera, pos, combat, magic, shield, isPlaying: canAct });

let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (playing && !ui.paused) {
    temple.update(dt, combat.shieldUnlocked);   // hidden door; before the player moves
    if (magic.busy) vel.set(0, 0);
    else {
      if (!combat.dead) update(dt);
      combat.update(dt);   // the monster waits during the ritual
    }
    magic.update(dt);
    interactions.update(dt);   // frozen while the game is paused
    shield.update(dt);
  }
  camera.position.set(pos.x, heightAt(pos.x, pos.z) + pos.y + 1.7, pos.z);
  camera.rotation.set(pitch, yaw, 0);
  ui.update(dt, camera, now);
  weapons.update(dt);
  models.update(dt);
  gfx.update(dt);
  renderer.render(scene, camera);
});
