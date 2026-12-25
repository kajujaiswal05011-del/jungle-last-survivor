// Ancient Shield: blocks all monster damage for a short time
import * as THREE from 'three';

const DURATION = 6, COST = 40, COOLDOWN = 20;
const CSS = `
#shield { right: calc(128px + env(safe-area-inset-right)); bottom: calc(308px + env(safe-area-inset-bottom)); background: #1f7fd6cc; }
@media (max-width: 360px) { #shield { right: 116px; } }
@media (pointer: coarse) and (orientation: landscape) { #shield { right: calc(192px + env(safe-area-inset-right)); bottom: calc(116px + env(safe-area-inset-bottom)) !important; } }
@media (pointer: fine) { #shield { right: auto; left: calc(50% + 126px); } }
#ward { position: fixed; inset: 0; pointer-events: none; opacity: 0; box-shadow: inset 0 0 70px 22px #3fa9ff; }
#shieldmsg { position: fixed; top: 40%; width: 100%; text-align: center; font: 700 20px Georgia, serif; color: #bfe6ff; text-shadow: 0 2px 4px #000; pointer-events: none; }`;

export function createShield({ scene, camera, pos, combat, magic, isPlaying }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  const add = html => { hud.insertAdjacentHTML('beforeend', html); return hud.lastElementChild; };
  const veil = add('<div id="ward"></div>');
  const message = add('<div id="shieldmsg"></div>');
  const button = add('<button id="shield" class="spell" hidden>Shield</button>');
  const fine = matchMedia('(pointer: fine)').matches;

  const glow = extra => new THREE.MeshBasicMaterial({ color: 0x5fc4ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra });
  // A dome of light around the player
  const bubble = new THREE.Group();
  const shellMat = glow({ wireframe: true });
  bubble.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), shellMat));
  const ringMat = glow();
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.65, 32).rotateX(-Math.PI / 2), ringMat);
  ring.position.y = -1.55;
  bubble.add(ring);
  // Extra layer and sparks for the higher graphics settings
  const outerMat = glow({ wireframe: true });
  const outer = new THREE.Mesh(new THREE.IcosahedronGeometry(1.95, 1), outerMat);
  const points = [];
  for (let i = 0; i < 80; i++) {
    const y = 1 - (i + 0.5) / 40, r = Math.sqrt(1 - y * y), a = i * 2.4;
    points.push(Math.cos(a) * r * 1.6, y * 1.6, Math.sin(a) * r * 1.6);
  }
  // Spread the first sparks evenly, so a smaller number still surrounds the player
  const mixed = [];
  for (let i = 0; i < 80; i++) mixed.push(...points.slice((i * 27 % 80) * 3, (i * 27 % 80) * 3 + 3));
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(mixed, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0xbfe9ff, size: 0.07, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  bubble.add(outer, sparks);
  bubble.visible = false;
  scene.add(bubble);

  let active = 0, wait = 0, warded = 0, hit = 0, note = 0, time = 0;
  const sound = detail => dispatchEvent(new CustomEvent('sfx', { detail }));
  const say = text => { message.textContent = text; note = 1.5; };

  // Combat asks this before the player takes damage
  combat.protect(() => {
    if (active > 0) { hit = 1; sound('block'); return true; }
    return warded > 0;
  });

  function cast() {
    if (!combat.shieldUnlocked || !isPlaying() || active > 0 || wait > 0) return;
    if (!magic.spend(COST)) { sound('lowmana'); return say('Not enough magic energy'); }
    active = DURATION;
    wait = COOLDOWN;
    sound('shield');
    navigator.vibrate?.(50);
  }
  button.addEventListener('pointerdown', cast);
  addEventListener('keydown', e => { if (e.code === 'Digit4' && !e.repeat) cast(); });

  return {
    // Silent protection, used while the temple awakens
    ward(seconds) { warded = seconds; },
    update(dt) {
      time += dt;
      if (combat.dead) active = wait = warded = 0;   // a fresh start on Try again
      const was = active;
      active = Math.max(0, active - dt);
      if (was > 0 && active === 0 && !combat.dead) sound('shieldend');
      wait = Math.max(0, wait - dt);
      warded = Math.max(0, warded - dt);
      hit = Math.max(0, hit - dt * 3);
      if (note > 0 && (note -= dt) <= 0) message.textContent = '';

      button.hidden = !combat.shieldUnlocked;
      button.textContent = active > 0 ? 'ON ' + Math.ceil(active) : wait > 0 ? Math.ceil(wait) + 's' : (fine ? '4 ' : '') + 'Shield';
      button.style.opacity = active === 0 && wait > 0 ? 0.4 : 1;

      bubble.visible = active > 0;
      // Blinks during the last 1.5 seconds as a warning
      const power = active === 0 ? 0 : active < 1.5 ? 0.4 + 0.6 * Math.abs(Math.sin(time * 10)) : 1;
      veil.style.opacity = power * 0.55 + hit * 0.45;
      if (!bubble.visible) return;
      const level = scene.fog.far < 55 ? 1 : scene.fog.far < 70 ? 2 : 3;   // Low, Medium, High
      bubble.position.set(pos.x, camera.position.y - 0.1, pos.z);
      bubble.rotation.y = time * 0.6;
      shellMat.opacity = (0.16 + hit * 0.5) * power;
      ringMat.opacity = 0.5 * power;
      sparks.visible = level > 1;
      sparkGeo.setDrawRange(0, level === 3 ? 80 : 30);
      sparkMat.opacity = power;
      outer.visible = level === 3;
      outer.rotation.y = -time * 1.4;
      outerMat.opacity = 0.09 * power;
    }
  };
}
