import * as THREE from 'three';
import { heightAt, POND } from './world.js';

const PRESETS = {
  Low: { lod: 20, ratio: 1, shadow: 0, density: 0.35, motes: 0, fog: 48, rays: false },
  Medium: { lod: 30, ratio: 1.25, shadow: 1024, density: 0.65, motes: 70, fog: 60, rays: true },
  High: { lod: 45, ratio: 2, shadow: 2048, density: 1, motes: 160, fog: 75, rays: true }
};

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const speckle = () => canvasTexture(128, (g, n) => {
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 1400; i++) {
    const v = 165 + Math.random() * 90 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * n, Math.random() * n, 1 + Math.random() * 4, 1 + Math.random() * 4);
  }
});

export function createGfx({ renderer, scene, camera, pos, monster, touch }) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const haze = 0xaec28e;   // pale green-gold jungle haze
  scene.background = new THREE.Color(haze);
  scene.fog.color.set(haze);
  scene.fog.near = 14;

  let sun;
  scene.traverse(o => {
    if (o.isDirectionalLight) sun = o;
    if (o.isHemisphereLight) { o.color.set(0xcadcc2); o.groundColor.set(0x5c4c28); o.intensity = 1.7; }
  });
  sun.color.set(0xffd28a);
  sun.intensity = 3.0;
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 90 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  scene.add(sun.target);

  // Extra spikes for the monster
  const bone = new THREE.MeshLambertMaterial({ color: 0xe8dcb5 });
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), bone);
    s.position.set(0, 1.37 - i * 0.12, 0.1 - i * 0.2);
    s.rotation.x = -0.4 - i * 0.3;
    monster.add(s);
  }

  // Surface detail and shadows for solid objects
  const detail = speckle(), ground = speckle();
  ground.repeat.set(12, 12);
  const chunks = [];
  scene.traverse(o => {
    if (o.isInstancedMesh) {
      o.computeBoundingSphere();
      o.userData.full = o.count;
      o.userData.near = o.geometry;
      chunks.push(o);
    }
    const m = o.material;
    if (!o.isMesh || !m.isMeshLambertMaterial) return;
    if (!m.map) m.map = o.userData.ground ? ground : detail;
    o.receiveShadow = true;
    o.castShadow = !o.userData.ground && !o.userData.thin;
  });
  camera.traverse(o => { o.castShadow = o.receiveShadow = false; });

  // Sky gradient and distant mountains
  const skyGeo = new THREE.SphereGeometry(300, 24, 12);
  const top = new THREE.Color(0x86b4b8), low = new THREE.Color(haze), c = new THREE.Color();
  const colors = [];
  // Warm glow on the sun's side of the sky, kept low so it shows between trees
  const glow = new THREE.Color(0xffe2a0), toGlow = new THREE.Vector3(-24, 14, -10).normalize(), dir = new THREE.Vector3();
  for (let i = 0; i < skyGeo.attributes.position.count; i++) {
    c.copy(low).lerp(top, THREE.MathUtils.clamp(skyGeo.attributes.position.getY(i) / 150, 0, 1));
    dir.fromBufferAttribute(skyGeo.attributes.position, i).normalize();
    c.lerp(glow, Math.pow(Math.max(0, dir.dot(toGlow)), 5) * 0.65);
    colors.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  const far = new THREE.MeshBasicMaterial({ color: 0x87a077, fog: false });
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, h = 24 + (i * 7) % 17;
    const m = new THREE.Mesh(new THREE.ConeGeometry(40, h * 1.7, 7), far);
    m.position.set(Math.cos(a) * 205, h * 0.85 - 6, Math.sin(a) * 205);
    scene.add(m);
  }

  // Pond
  const ripple = canvasTexture(128, (g, n) => {
    g.fillStyle = '#9fd8d8';
    g.fillRect(0, 0, n, n);
    g.strokeStyle = '#eaffff';
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      g.arc(Math.random() * n, Math.random() * n, 3 + Math.random() * 10, 0, 2);
      g.stroke();
    }
  });
  ripple.repeat.set(3, 3);
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r, 40).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x2f8f96, map: ripple, transparent: true, opacity: 0.8, shininess: 90, specular: 0xfff0c0 }));
  water.position.set(POND.x, -0.25, POND.z);
  water.receiveShadow = true;
  scene.add(water);

  // Soft sun beams: bright in the middle, fading at the sides and ends
  const beam = canvasTexture(64, (g, n) => {
    const across = g.createLinearGradient(0, 0, n, 0);
    across.addColorStop(0, 'rgba(255,255,255,0)');
    across.addColorStop(0.5, 'rgba(255,255,255,1)');
    across.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = across;
    g.fillRect(0, 0, n, n);
    g.globalCompositeOperation = 'destination-in';
    const along = g.createLinearGradient(0, 0, 0, n);
    along.addColorStop(0, 'rgba(0,0,0,0)');
    along.addColorStop(0.35, 'rgba(0,0,0,1)');
    along.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = along;
    g.fillRect(0, 0, n, n);
  });
  const rays = new THREE.Group();
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xffdf96, map: beam, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(1.2 + i % 3 * 0.7, 18), rayMat);
    ray.userData.spot = [i * 17 % 48, i * 29 % 48];   // place inside a repeating 48 m square
    ray.rotation.order = 'YXZ';   // turn to the player first, then lean
    ray.rotation.z = -0.5;
    rays.add(ray);
  }
  scene.add(rays);

  // Pollen and dust that stay around the player
  const round = canvasTexture(32, g => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff');
    r.addColorStop(1, 'transparent');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  });
  const points = [];
  for (let i = 0; i < 160; i++) points.push(Math.random() * 30 - 15, 0.3 + Math.random() * 3, Math.random() * 30 - 15);
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xf1e3a6, size: 0.05, opacity: 0.6, map: round, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(motes);

  // Large landmarks that are not drawn once the fog hides them
  const landmarks = scene.children.filter(o => o.isGroup && o !== monster && o.position.lengthSq() > 1
    && (o.name === 'chest' || Math.hypot(o.position.x - 16, o.position.z - 10) < 1 || Math.hypot(o.position.x + 32, o.position.z + 34) < 1));
  // Add ?fps to the game address to see frames per second
  const meter = location.search.includes('fps') ? document.body.appendChild(document.createElement('div')) : null;
  if (meter) meter.style.cssText = 'position:fixed;bottom:4px;left:50%;color:#fff;font:700 14px monospace;text-shadow:0 0 3px #000;z-index:9';
  let frames = 0, since = performance.now();

  let preset, time = 0;
  function apply(name) {
    preset = PRESETS[name];
    renderer.setPixelRatio(Math.min(devicePixelRatio, preset.ratio));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.shadowMap.enabled = preset.shadow > 0;
    sun.castShadow = preset.shadow > 0;
    if (preset.shadow) sun.shadow.mapSize.set(preset.shadow, preset.shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    for (const m of chunks) if (m.userData.thin) m.count = Math.ceil(m.userData.full * preset.density);
    scene.fog.far = preset.fog;
    rays.visible = preset.rays;
    moteGeo.setDrawRange(0, preset.motes);
    for (const b of panel.querySelectorAll('button')) b.style.background = b.textContent === name ? '#f2b23a' : '#dde';
    try { localStorage.setItem('jungle-quality', name); } catch {}
  }

  // Settings menu (on PC press Esc first to free the mouse)
  document.body.insertAdjacentHTML('beforeend', `
    <button id="gear" aria-label="Graphics settings" style="position:fixed;z-index:8;left:50%;transform:translateX(-50%);top:calc(8px + env(safe-area-inset-top));width:40px;height:40px;border-radius:50%;border:1px solid #fff8;background:#0007;color:#fff;font-size:20px">⚙</button>
    <div id="panel" hidden style="position:fixed;z-index:8;left:50%;transform:translateX(-50%);top:calc(56px + env(safe-area-inset-top));display:flex;gap:8px;padding:10px;border-radius:10px;background:#0b1f17ee">
    ${Object.keys(PRESETS).map(n => `<button style="padding:10px 14px;border:0;border-radius:6px;font-weight:700">${n}</button>`).join('')}</div>`);
  const panel = document.getElementById('panel');
  document.getElementById('gear').onclick = () => { panel.hidden = !panel.hidden; };
  panel.onclick = e => { if (e.target.tagName === 'BUTTON') { apply(e.target.textContent); panel.hidden = true; } };
  let saved;
  try { saved = localStorage.getItem('jungle-quality'); } catch {}
  apply(PRESETS[saved] ? saved : touch ? 'Medium' : 'High');

  return {
    update(dt) {
      time += dt;
      sky.position.copy(camera.position);
      const x = Math.round(pos.x), z = Math.round(pos.z);
      sun.target.position.set(x, 0, z);
      sun.position.set(x - 24, 27, z - 10);
      ripple.offset.set(time * 0.03, time * 0.02);
      motes.position.set(pos.x, heightAt(pos.x, pos.z) + Math.sin(time) * 0.2, pos.z);
      motes.rotation.y = time * 0.03;
      if (rays.visible) for (const ray of rays.children) {
        // Beams stay put in the world and reappear around the player as you walk
        const [sx, sz] = ray.userData.spot;
        const dx = THREE.MathUtils.euclideanModulo(sx - pos.x, 48) - 24;
        const dz = THREE.MathUtils.euclideanModulo(sz - pos.z, 48) - 24;
        const d = Math.hypot(dx, dz);
        // Shrink away when very close or far, so they never fill the screen or pop in
        const size = THREE.MathUtils.smoothstep(d, 5, 11) * (1 - THREE.MathUtils.smoothstep(d, 17, 24));
        ray.visible = size > 0.01;
        ray.scale.x = size;
        ray.position.set(pos.x + dx, heightAt(pos.x + dx, pos.z + dz) + 8, pos.z + dz);
        ray.rotation.y = Math.atan2(-dx, -dz);
      }
      for (const m of chunks) {
        const s = m.boundingSphere;
        const d = Math.hypot(s.center.x - pos.x, s.center.z - pos.z) - s.radius;
        const close = d < preset.lod;
        m.visible = d < preset.fog && (close || !m.userData.hideFar);
        if (m.userData.far) m.geometry = close ? m.userData.near : m.userData.far;
      }
      for (const g of landmarks) g.visible = Math.hypot(g.position.x - pos.x, g.position.z - pos.z) < preset.fog + 20;
      frames++;
      if (meter && performance.now() - since > 1000) {
        meter.textContent = `${frames} fps · ${renderer.info.render.calls} draws`;
        frames = 0;
        since = performance.now();
      }
    }
  };
}
