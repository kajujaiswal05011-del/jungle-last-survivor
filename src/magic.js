import * as THREE from 'three';
import { heightAt, ALTAR } from './world.js';

const CSS = `
.spell { position: fixed; right: calc(128px + env(safe-area-inset-right)); width: 56px; height: 56px; border-radius: 50%; border: 2px solid #fff; color: #fff; font: 700 13px system-ui; text-shadow: 0 1px 2px #000; touch-action: none; }
#use, #take { z-index: 5; }
#take { position: fixed; left: 50%; bottom: calc(190px + env(safe-area-inset-bottom)); transform: translateX(-50%); white-space: nowrap; padding: 13px 24px; border: 2px solid #7ff; border-radius: 30px; background: #12281fee; color: #fff; font: 700 17px system-ui; }
#magicmsg { position: fixed; top: 32%; width: 100%; text-align: center; font: 700 22px Georgia, serif; color: #bff; text-shadow: 0 2px 4px #000; pointer-events: none; }
@media (pointer: fine) { .spell { right: auto; bottom: 20px !important; width: 68px; height: 68px; } }`;

const SPELLS = [
  { name: 'Fire', color: 0xff6a1a, cost: 25, cooldown: 1.5, damage: 35, bottom: 116 },
  { name: 'Ice', color: 0x58c8ff, cost: 30, cooldown: 5, damage: 15, bottom: 180 },
  { name: 'Bolt', color: 0xa56bff, cost: 50, cooldown: 10, damage: 70, bottom: 244 }
];

export function createMagic({ scene, camera, pos, solids, combat, isPlaying }) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  const hud = document.getElementById('hud');
  const add = html => { hud.insertAdjacentHTML('beforeend', html); return hud.lastElementChild; };
  const bar = add('<div class="bar" hidden style="left:14px;top:calc(98px + env(safe-area-inset-top))">Magic<i style="background:#a56bff"></i></div>');
  const take = add('<button id="take" hidden></button>');
  const message = add('<div id="magicmsg"></div>');
  const fine = matchMedia('(pointer: fine)').matches;

  const glow = color => new THREE.MeshBasicMaterial({ color });
  const stone = new THREE.MeshLambertMaterial({ color: 0x6f7570, flatShading: true });
  function part(parent, geometry, material, x, y, z) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // Altar with glowing symbols
  const altar = new THREE.Group();
  altar.position.set(ALTAR.x, heightAt(ALTAR.x, ALTAR.z), ALTAR.z);
  scene.add(altar);
  part(altar, new THREE.CylinderGeometry(1.5, 1.8, 0.35, 8), stone, 0, 0.17, 0);
  part(altar, new THREE.CylinderGeometry(0.6, 0.8, 0.9, 8), stone, 0, 0.75, 0);
  part(altar, box(1.4, 0.2, 1.4), stone, 0, 1.3, 0);
  const rune = glow(0x4dffe0);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, x = Math.sin(a) * 3, z = Math.cos(a) * 3;
    part(altar, box(0.6, 2.2, 0.4), stone, x, 1.1, z).rotation.y = a;
    const mark = part(altar, new THREE.TorusGeometry(0.17, 0.035, 4, 3 + i % 3), rune, x * 0.92, 1.5, z * 0.92);
    mark.rotation.y = a;
    solids.push({ x: ALTAR.x + x, z: ALTAR.z + z, r: 0.35 });
  }
  part(altar, new THREE.TorusGeometry(2.3, 0.05, 4, 32), rune, 0, 0.06, 0).rotation.x = Math.PI / 2;
  solids.push({ x: ALTAR.x, z: ALTAR.z, r: 1.3 });

  const book = new THREE.Group();
  part(book, box(0.7, 0.06, 0.9), glow(0x5b2a86), 0, -0.09, 0);
  part(book, box(0.64, 0.12, 0.84), glow(0xf3e9c6), 0, 0, 0);
  part(book, box(0.7, 0.06, 0.9), glow(0x5b2a86), 0, 0.09, 0);
  part(book, new THREE.OctahedronGeometry(0.14), rune, 0, 0.17, 0);
  altar.add(book);
  // A faint beam of light helps the player find the altar
  const beam = part(altar, new THREE.CylinderGeometry(0.25, 0.25, 30, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x4dffe0, transparent: true, opacity: 0.25, depthWrite: false, fog: false }), 0, 16, 0);

  let unlocked = false, energy = 100, note = 0, shots = [], effects = [];
  const near = () => Math.hypot(pos.x - ALTAR.x, pos.z - ALTAR.z) < 3;
  const say = (text, time = 3) => { message.textContent = text; note = time; };

  function collect() {
    if (!isPlaying() || combat.dead || unlocked || !near()) return;
    unlocked = true;
    book.visible = beam.visible = bar.hidden = false;
    SPELLS.forEach(s => { s.button.hidden = false; });
    say('The Ancient Magic has awakened!', 4);
    navigator.vibrate?.([60, 60, 120]);
  }
  take.addEventListener('click', collect);

  function effect(mesh, life, grow) {
    scene.add(mesh);
    effects.push({ mesh, life, max: life, grow });
  }
  function burst(point, color) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.copy(point);
    effect(m, 0.35, 6);
  }
  const chestOfMonster = () => combat.monster.position.clone().setY(combat.monster.position.y + 0.9);

  function cast(spell) {
    if (!unlocked || !isPlaying() || combat.dead || spell.wait > 0) return;
    if (energy < spell.cost) return say('Not enough magic energy', 1.2);
    const from = camera.position.clone();
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const to = chestOfMonster().sub(from);
    const distance = to.length();
    to.normalize();
    const aimed = combat.alive && dir.dot(to) > 0.9;   // gentle aim help

    if (spell.name === 'Bolt') {
      if (!aimed || distance > 18) return say('No target for lightning', 1.2);
      const end = chestOfMonster();
      let a = end.clone().setY(end.y + 9);
      for (let i = 1; i <= 7; i++) {
        const b = end.clone().setY(end.y + 9 * (1 - i / 7));
        if (i < 7) { b.x += Math.random() - 0.5; b.z += Math.random() - 0.5; }
        const seg = new THREE.Mesh(box(0.1, 0.1, a.distanceTo(b)),
          new THREE.MeshBasicMaterial({ color: 0xe2ccff, transparent: true }));
        seg.position.copy(a).lerp(b, 0.5);
        seg.lookAt(b);
        effect(seg, 0.3, 0);
        a = b;
      }
      burst(end, spell.color);
      combat.damage(spell.damage);
    } else {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), glow(spell.color));
      const aim = aimed ? to : dir;
      mesh.position.copy(from).addScaledVector(aim, 0.8);
      scene.add(mesh);
      shots.push({ mesh, spell, velocity: aim.clone().multiplyScalar(22), life: 1.4 });
    }
    energy -= spell.cost;
    spell.wait = spell.cooldown;
  }

  SPELLS.forEach((spell, i) => {
    spell.wait = 0;
    spell.button = add(`<button class="spell" hidden style="bottom:calc(${spell.bottom}px + env(safe-area-inset-bottom))"></button>`);
    spell.button.style.background = '#' + spell.color.toString(16).padStart(6, '0') + 'aa';
    if (fine) spell.button.style.left = `calc(50% + ${(i - 1) * 80 - 34}px)`;
    spell.button.addEventListener('pointerdown', () => cast(spell));
  });
  addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'KeyE') collect();
    const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (i >= 0) cast(SPELLS[i]);
  });

  function update(dt) {
    book.position.y = 1.85 + Math.sin(performance.now() / 500) * 0.12;
    book.rotation.y += dt;
    take.hidden = unlocked || combat.dead || !near();
    take.textContent = 'Take the magic book' + (fine ? ' (E)' : '');
    if (note > 0 && (note -= dt) <= 0) message.textContent = '';
    if (unlocked) energy = Math.min(100, energy + 8 * dt);
    bar.lastElementChild.style.transform = `scaleX(${energy / 100})`;
    for (const [i, s] of SPELLS.entries()) {
      s.wait = Math.max(0, s.wait - dt);
      s.button.textContent = s.wait > 0 ? Math.ceil(s.wait) + 's' : (fine ? `${i + 1} ` : '') + s.name;
      s.button.style.opacity = s.wait > 0 || energy < s.cost ? 0.4 : 1;
    }

    shots = shots.filter(shot => {
      const p = shot.mesh.position;
      p.addScaledVector(shot.velocity, dt);
      shot.life -= dt;
      const hit = combat.alive && p.distanceTo(chestOfMonster()) < 1;
      const blocked = p.y < heightAt(p.x, p.z) ||
        (p.y < heightAt(p.x, p.z) + 3 && solids.some(s => Math.hypot(p.x - s.x, p.z - s.z) < s.r));
      if (!hit && !blocked && shot.life > 0) return true;
      if (hit) {
        combat.damage(shot.spell.damage);
        if (shot.spell.name === 'Ice') combat.slow(4);
      }
      burst(p, shot.spell.color);
      scene.remove(shot.mesh);
      shot.mesh.geometry.dispose();
      shot.mesh.material.dispose();
      return false;
    });

    effects = effects.filter(e => {
      e.life -= dt;
      e.mesh.material.opacity = Math.max(0, e.life / e.max);
      if (e.grow) e.mesh.scale.addScalar(e.grow * dt);
      if (e.life > 0) return true;
      scene.remove(e.mesh);
      e.mesh.geometry.dispose();
      e.mesh.material.dispose();
      return false;
    });
  }

  function reset() {
    energy = 100;
    SPELLS.forEach(s => { s.wait = 0; });
    shots.forEach(s => scene.remove(s.mesh));
    shots = [];
  }

  return { update, reset };
}
