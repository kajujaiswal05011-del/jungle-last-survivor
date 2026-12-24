import * as THREE from 'three';

// Add future weapons to this list; Q or a tap on the weapon icon switches between owned ones
export const WEAPONS = [{ id: 'dagger', name: 'Ancient Dagger', icon: '🗡️' }];

export function createWeapons({ camera, dagger, loot }) {
  const lam = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const steel = new THREE.MeshPhongMaterial({ color: 0xdfe9f2, shininess: 100, specular: 0xffffff, flatShading: true });
  const gold = lam(0xd9a93a), leather = lam(0x4a2416), rune = new THREE.MeshBasicMaterial({ color: 0x55f0ff });
  function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function model() {
    const g = new THREE.Group(), shape = new THREE.Shape();
    [[-0.022, 0], [-0.03, 0.08], [-0.019, 0.21], [0, 0.29], [0.019, 0.21], [0.03, 0.08], [0.022, 0]]
      .forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
    const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 1 });
    part(g, blade, steel, 0, 0.045, -0.002);
    part(g, new THREE.BoxGeometry(0.006, 0.17, 0.016), rune, 0, 0.15, 0);
    for (const side of [-1, 1]) part(g, new THREE.ConeGeometry(0.016, 0.085, 5), gold, side * 0.048, 0.045, 0).rotation.z = -side * 1.25;
    part(g, new THREE.OctahedronGeometry(0.028), gold, 0, 0.038, 0);
    part(g, new THREE.CylinderGeometry(0.015, 0.018, 0.11, 8), leather, 0, -0.03, 0);
    for (let i = 0; i < 4; i++) part(g, new THREE.TorusGeometry(0.018, 0.003, 4, 8), gold, 0, -0.07 + i * 0.027, 0).rotation.x = Math.PI / 2;
    part(g, new THREE.OctahedronGeometry(0.025), rune, 0, -0.1, 0);
    return g;
  }
  for (const target of [dagger, loot]) target.children.forEach(c => { c.visible = false; });
  loot.add(model());

  // Hand gripping the dagger
  const holder = model(), skin = lam(0xc58c66);
  part(holder, new THREE.BoxGeometry(0.06, 0.07, 0.055), skin, 0.012, -0.03, 0);
  for (let i = 0; i < 4; i++) part(holder, new THREE.BoxGeometry(0.05, 0.015, 0.022), skin, -0.008, -0.058 + i * 0.018, 0.028);
  const arm = part(holder, new THREE.CylinderGeometry(0.03, 0.052, 0.32, 7), lam(0x3e4a2c), 0.08, -0.17, 0.08);
  arm.rotation.set(-0.5, 0, 0.55);
  dagger.add(holder);

  const slash = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.25, 24, 1, 0.3, 2.3),
    new THREE.MeshBasicMaterial({ color: 0x9ff6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  slash.position.set(0, -0.08, -0.65);
  camera.add(slash);

  let time = 0, swing = 0, draw = 1, had = false, current = 0;
  addEventListener('sfx', e => { if (e.detail === 'attack') swing = 1; });
  const slot = document.createElement('button');
  slot.id = 'weapon';
  document.getElementById('hud').append(slot);
  const next = () => { current = (current + 1) % WEAPONS.length; };
  slot.addEventListener('click', next);
  addEventListener('keydown', e => { if (e.code === 'KeyQ') next(); });

  return {
    update(dt) {
      time += dt;
      const armed = dagger.visible;
      if (armed && !had) draw = 0;   // pickup animation
      had = armed;
      draw = Math.min(1, draw + dt * 0.9);
      swing = Math.max(0, swing - dt * 4);
      const k = 1 - draw;
      holder.position.set(-k * 0.2, Math.sin(time * 2) * 0.006 + k * 0.12, -k * 0.05);
      holder.rotation.set(0, k * Math.PI * 4, Math.sin(time * 1.4) * 0.03 - Math.sin(swing * Math.PI) * 0.5);
      slash.material.opacity = Math.sin(swing * Math.PI) * 0.8;
      slash.rotation.z = swing * 1.8 - 0.9;
      slot.textContent = armed ? `${WEAPONS[current].icon} ${WEAPONS[current].name}` : '✋ No weapon';
    }
  };
}
