import * as THREE from 'three';
import dirtUrl from './textures/dirt.webp';
import mudUrl from './textures/mud.webp';
import leavesUrl from './textures/leaves.webp';
import grassUrl from './textures/grass.webp';

const smooth = THREE.MathUtils.smoothstep;

// How much dirt, mud, leaves and grass to show at one terrain point.
// edge: distance outside a path or clearing (negative means on it)
// pondGap: distance outside the pond's edge
export function groundWeights(x, z, edge, pondGap) {
  const a = Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.27 + Math.sin(x * 0.13) * 2);
  const b = Math.sin(x * 0.53 + Math.sin(z * 0.29) * 2) * Math.sin(z * 0.47 + Math.sin(x * 0.21) * 2);
  const path = 1 - smooth(edge + b * 0.7, -0.5, 1.5);
  const mud = Math.max(smooth(a, 0.45, 0.85) * 0.75, 1 - smooth(pondGap, 0.5, 3));
  const grass = smooth(b, 0.3, 0.8) * 0.7 * (1 - path);
  const dry = 1 - mud;
  return [path * dry, mud, (1 - path - grass) * dry, grass * dry];   // adds up to 1
}

// size: texture width in pixels (512 saves memory, 1024 is sharper)
export function createGroundMaterial({ size = 512 } = {}) {
  let wanted = size;

  // Each texture starts as a plain color, so the ground is never black while loading
  function layer(url, fallback) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const g = canvas.getContext('2d');
    g.fillStyle = fallback;
    g.fillRect(0, 0, 4, 4);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;

    const load = () => {
      const image = new Image();
      image.onload = () => {
        texture.dispose();   // needed because the canvas changes size
        canvas.width = canvas.height = wanted;
        canvas.getContext('2d').drawImage(image, 0, 0, wanted, wanted);
        texture.needsUpdate = true;
      };
      image.onerror = () => console.warn('Ground texture did not load:', url);
      image.src = url;
    };
    load();
    return { texture, load };
  }

  const dirt = layer(dirtUrl, '#5a3f2a');
  const mud = layer(mudUrl, '#35281c');
  const leaves = layer(leavesUrl, '#4d3b22');
  const grass = layer(grassUrl, '#33451f');

  const brightness = { value: 1.15 };
  // "map" is set so that gfx.js does not replace it with its grey speckle
  const material = new THREE.MeshLambertMaterial({ map: dirt.texture });

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      mudMap: { value: mud.texture },
      leafMap: { value: leaves.texture },
      grassMap: { value: grass.texture },
      groundBrightness: brightness
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 groundMix;
        varying vec4 vGroundMix;
        varying vec2 vGroundPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGroundMix = groundMix;
        vGroundPos = (modelMatrix * vec4(transformed, 1.0)).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D mudMap;
        uniform sampler2D leafMap;
        uniform sampler2D grassMap;
        uniform float groundBrightness;
        varying vec4 vGroundMix;
        varying vec2 vGroundPos;`)
      .replace('#include <map_fragment>', `
        vec3 cDirt = texture2D(map, vGroundPos / 3.0).rgb;
        vec3 cMud = texture2D(mudMap, vGroundPos / 3.7).rgb;
        vec3 cLeaf = texture2D(leafMap, vGroundPos / 2.6).rgb;
        vec3 cGrass = texture2D(grassMap, vGroundPos / 3.3).rgb;

        // Brighter bits of each picture win first, giving ragged, natural edges
        vec3 lum = vec3(0.3, 0.6, 0.1);
        vec4 w = vGroundMix * vGroundMix
          * (0.25 + 3.0 * vec4(dot(cDirt, lum), dot(cMud, lum), dot(cLeaf, lum), dot(cGrass, lum)));
        w /= max(dot(w, vec4(1.0)), 0.0001);
        vec3 soilColor = cDirt * w.x + cMud * w.y + cLeaf * w.z + cGrass * w.w;

        // Large light and dark patches help hide the repeating pattern
        float patches = sin(vGroundPos.x * 0.37 + sin(vGroundPos.y * 0.23) * 2.0)
          * sin(vGroundPos.y * 0.31 + sin(vGroundPos.x * 0.19) * 2.0);
        diffuseColor.rgb *= soilColor * groundBrightness * (1.0 + 0.18 * patches);
      `);
  };
  material.customProgramCacheKey = () => 'jungle-ground';

  // For stage G3: change texture size when the quality preset changes
  material.userData.setTextureSize = next => {
    if (next === wanted) return;
    wanted = next;
    for (const l of [dirt, mud, leaves, grass]) l.load();
  };

  return material;
}
