// Interactions: the temple crystal and the ruins inscription
import * as THREE from 'three';
import { AREAS } from './world.js';

const DURATION = 4;   // seconds of animation
const CSS = `
#interact { position: fixed; z-index: 5; left: calc(16px + env(safe-area-inset-left)); bottom: calc(170px + env(safe-area-inset-bottom)); width: 170px; height: 64px; border-radius: 32px; border: 3px solid #7fffe0; background: #12281fee; color: #fff; font: 700 21px system-ui; box-shadow: 0 0 18px #7fffe088; touch-action: none; }
@media (orientation: landscape) { #interact { left: 50%; transform: translateX(-50%); bottom: calc(40px + env(safe-area-inset-bottom)); } }
@media (pointer: fine) { #interact { bottom: 110px; } }
#lore { position: fixed; z-index: 4; left: 50%; top: 22%; transform: translateX(-50%); width: min(88vw, 460px); padding: 16px 18px; border: 2px solid #e8c56a; border-radius: 12px; background: #0b1f17e6; color: #ffe9b8; font: 700 18px/1.5 Georgia, serif; text-align: center; pointer-events: none; }`;

export function createInteractions({ scene, pos, isPlaying }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  const add = html => { hud.insertAdjacentHTML('beforeend', html); return hud.lastElementChild; };
  const button = add('<button id="interact" hidden></button>');
  const lore = add('<div id="lore" hidden></div>');
  const fine = matchMedia('(pointer: fine)').matches;
  button.textContent = fine ? 'Interact (E)' : 'Interact';

  const temple = AREAS.find(a => a.name === 'temple'), ruins = AREAS.find(a => a.name === 'ruins');
  const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra });

  // Rising sparks and an expanding ring of light
  function effects(x, z, color, spread) {
    const count = 70, start = [];
    for (let i = 0; i < count; i++) {
      const a = i * 2.4, r = 0.3 + (i % 7) / 7 * spread;
      start.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, speed: 0.35 + (i % 5) * 0.12, offset: i / count });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size: 0.13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sparks.frustumCulled = false;   // the points move every frame
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2), glow(color));
    sparks.position.set(x, 0, z);
    ring.position.set(x, 0.15, z);
    sparks.visible = ring.visible = false;
    scene.add(sparks, ring);

    return (t, strength) => {
      sparks.visible = ring.visible = strength > 0;
      if (!sparks.visible) return;
      const p = geometry.attributes.position;
      start.forEach((s, i) => p.setXYZ(i, s.x, 0.2 + ((t * s.speed + s.offset) % 1) * 3, s.z));
      p.needsUpdate = true;
      sparks.material.opacity = strength;
      const wave = (t % 1.3) / 1.3;
      ring.scale.setScalar(0.4 + wave * 3);
      ring.material.opacity = strength * (1 - wave);
    };
  }

  // ---- Temple crystal ----
  const crystal = scene.getObjectByName('temple-crystal');
  const height = crystal.position.y;
  const crystalEffects = effects(temple.x, temple.z - 11.4, 0x7fffe0, 1.6);

  // ---- Ruins inscription: light laid over the carvings on the west wall ----
  const carving = glow(0xffc95c, { opacity: 0 });
  for (const z of [0, 2, 4]) {
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), carving);
    mark.position.set(ruins.x - 8.46, 1, ruins.z + z);
    mark.rotation.set(0, Math.PI / 2, Math.PI / 4);
    scene.add(mark);
  }
  const ruinEffects = effects(ruins.x - 7.6, ruins.z + 2, 0xffc95c, 0.9);

  const sites = [
    {
      x: temple.x, z: temple.z - 11.4, range: 3.2, sound: 'crystal',
      inFront: () => pos.z > temple.z - 12.5,   // not through the back wall
      message: 'When the jungle falls silent, the blade and the old magic must stand as one.',
      animate(t, strength) {
        crystal.position.y = height + strength * 0.9;
        crystal.scale.setScalar(1 + strength * 0.35);
        crystalEffects(t, strength);
      }
    },
    {
      x: ruins.x - 8.5, z: ruins.z + 2, range: 2.8, sound: 'inscription',
      inFront: () => pos.x > ruins.x - 8.5,   // not from behind the wall
      message: 'Ancient inscription discovered: We sealed the beast beneath the roots. The seal is breaking.',
      animate(t, strength) {
        carving.opacity = strength * (0.7 + Math.sin(t * 8) * 0.3);
        ruinEffects(t, strength);
      }
    }
  ];

  // Each discovery happens once per game session (until the page is reloaded)
  let active = null, time = 0, note = 0, spin = 0;
  const available = () => !active && isPlaying()
    ? sites.find(s => !s.done && s.inFront() && Math.hypot(pos.x - s.x, pos.z - s.z) < s.range)
    : null;

  function interact() {
    const site = available();
    if (!site) return;
    site.done = true;
    active = site;
    time = 0;
    button.hidden = true;
    lore.textContent = site.message;
    lore.hidden = false;
    note = 7;
    dispatchEvent(new CustomEvent('sfx', { detail: site.sound }));
    navigator.vibrate?.([40, 60, 80]);
  }
  // pointerdown also works while the other thumb is holding the joystick
  button.addEventListener('pointerdown', interact);
  addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat) interact(); });

  return {
    update(dt) {
      if (active) {
        time += dt;
        const strength = time < DURATION ? Math.min(1, time * 1.5, (DURATION - time) * 1.5) : 0;
        active.animate(time, strength);
        if (time >= DURATION) active = null;
      }
      spin += dt * (active === sites[0] ? 7 : sites[0].done ? 0.8 : 0.3);
      crystal.rotation.y = spin;
      if (sites[1].done && active !== sites[1]) carving.opacity = 0.25;   // stays faintly lit
      button.hidden = !available();
      if (note > 0 && (note -= dt) <= 0) lore.hidden = true;
    }
  };
}
