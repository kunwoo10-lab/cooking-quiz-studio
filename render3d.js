/**
 * Cooking Quiz Studio — Fixed Quarter-View Three.js 3D Renderer (`render3d.js`).
 *
 * Shares the exact same `LAYOUT`, `WORLD_WIDTH`, `WORLD_HEIGHT`, and `gridToWorld`
 * coordinates from `kitchen.js` as `render2d.js`.
 *
 * Galaxy Tab S6 Lite (4GB RAM, 60Hz, Mali-G72) optimizations:
 * - Self-hosted vendored Three.js v0.170.0 (no build step, no CDN runtime risk)
 * - Auto low-spec preset on coarse-pointer / Android / <=4GB RAM devices:
 *   antialias: false, shadowMap.enabled: false, pixelRatio <= 1.0, no extra PointLight
 * - All static floor/wall/counter/station shells merged via `mergeGeometries` (1 draw call)
 * - All dynamic item/plate/chef/particle geometries & materials allocated once & pooled
 * - Simple flat circular Blob Shadow beneath chefs instead of real-time shadow maps
 */

import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  LAYOUT,
  TILE_TYPES,
  INGREDIENTS,
  gridToWorld,
  getChopResult,
  getMixResult,
  getCookResult,
  isCookedOnStove,
  matchPlateToRecipe,
} from './kitchen.js';

const MAX_PARTICLES = 48;
const MAX_POPUPS = 10;
const MAX_BADGES = 8;

export function isLowSpecDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch {
    // ignore matchMedia errors
  }
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|SM-P61/i.test(ua)) return true;
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4) return true;
  return false;
}

export function resolve3DQuality(pref = 'auto') {
  if (pref === 'low') return 'low';
  if (pref === 'high') return 'high';
  return isLowSpecDevice() ? 'low' : 'high';
}

function makeColoredBox(w, h, d, x, y, z, hex) {
  const raw = new THREE.BoxGeometry(w, h, d);
  const geo = raw.toNonIndexed();
  raw.dispose();
  geo.deleteAttribute('uv');
  geo.translate(x, y, z);

  const count = geo.attributes.position.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function buildStaticKitchenGeometry() {
  const parts = [];

  // Surrounding bistro floor base
  parts.push(makeColoredBox(WORLD_WIDTH + 8, 0.24, WORLD_HEIGHT + 8, WORLD_WIDTH / 2, -0.18, WORLD_HEIGHT / 2, 0xdfc4a5));
  // Subtle dark border trim around the kitchen mat
  parts.push(makeColoredBox(WORLD_WIDTH + 0.35, 0.14, WORLD_HEIGHT + 0.35, WORLD_WIDTH / 2, -0.09, WORLD_HEIGHT / 2, 0x7d5d44));

  for (let row = 0; row < WORLD_HEIGHT; row += 1) {
    for (let col = 0; col < WORLD_WIDTH; col += 1) {
      const symbol = LAYOUT[row][col];
      const def = TILE_TYPES[symbol];
      const wpos = gridToWorld(col, row, 0);
      const x = wpos.x;
      const z = wpos.z;

      // Checkerboard floor tile under every cell
      const floorHex = (row + col) % 2 === 0 ? 0xfbf3e5 : 0xefe1ca;
      parts.push(makeColoredBox(0.99, 0.08, 0.99, x, -0.04, z, floorHex));

      if (!def) continue;

      switch (def.type) {
        case 'wall': {
          parts.push(makeColoredBox(1.0, 1.06, 1.0, x, 0.53, z, 0x7a5942));
          parts.push(makeColoredBox(1.02, 0.14, 1.02, x, 1.12, z, 0x9c7659));
          break;
        }
        case 'counter': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0xa57c52));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xdcb88d));
          break;
        }
        case 'crate': {
          const ingColor = new THREE.Color(INGREDIENTS[def.ingredientId]?.color || '#E04B3E').getHex();
          // Outer slatted wooden crate
          parts.push(makeColoredBox(0.94, 0.70, 0.94, x, 0.35, z, 0x8f6033));
          parts.push(makeColoredBox(0.96, 0.12, 0.96, x, 0.74, z, 0xc6925c));
          // Inner dark bed
          parts.push(makeColoredBox(0.76, 0.08, 0.76, x, 0.77, z, 0x5c3a1d));
          // Visual ingredient cluster inside crate
          parts.push(makeColoredBox(0.28, 0.16, 0.28, x - 0.16, 0.85, z - 0.12, ingColor));
          parts.push(makeColoredBox(0.26, 0.18, 0.26, x + 0.15, 0.86, z - 0.08, ingColor));
          parts.push(makeColoredBox(0.27, 0.16, 0.27, x, 0.85, z + 0.15, ingColor));
          break;
        }
        case 'chopping': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0xad8355));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xe2be92));
          // Maple chopping board top
          parts.push(makeColoredBox(0.74, 0.055, 0.62, x, 0.865, z, 0xf6e7ce));
          break;
        }
        case 'mixer': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0x98a3ab));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xd2d8dc));
          // Motor pedestal
          parts.push(makeColoredBox(0.56, 0.16, 0.56, x, 0.92, z, 0x53626c));
          break;
        }
        case 'stove': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0x3b3432));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0x5f5755));
          // Knobs strip along south front face
          parts.push(makeColoredBox(0.14, 0.08, 0.06, x - 0.22, 0.62, z + 0.49, 0xd6b078));
          parts.push(makeColoredBox(0.14, 0.08, 0.06, x + 0.22, 0.62, z + 0.49, 0xd6b078));
          // Iron pan grate
          parts.push(makeColoredBox(0.68, 0.05, 0.68, x, 0.855, z, 0x262120));
          break;
        }
        case 'serving': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0xc4922b));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xf5d57a));
          // Bistro striped pass bar accents along east edge
          parts.push(makeColoredBox(0.18, 0.12, 0.20, x + 0.38, 0.90, z - 0.30, 0xd95b38));
          parts.push(makeColoredBox(0.18, 0.12, 0.20, x + 0.38, 0.90, z - 0.10, 0xfff8ee));
          parts.push(makeColoredBox(0.18, 0.12, 0.20, x + 0.38, 0.90, z + 0.10, 0xd95b38));
          parts.push(makeColoredBox(0.18, 0.12, 0.20, x + 0.38, 0.90, z + 0.30, 0xfff8ee));
          break;
        }
        case 'return': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0x8f7e6c));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xc8b8a7));
          parts.push(makeColoredBox(0.76, 0.04, 0.76, x, 0.855, z, 0xa2907e));
          break;
        }
        case 'sink': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0x7c9cad));
          // Cabinet rims framing recessed water basin
          parts.push(makeColoredBox(0.99, 0.12, 0.18, x, 0.78, z - 0.40, 0xc5d8e2));
          parts.push(makeColoredBox(0.99, 0.12, 0.18, x, 0.78, z + 0.40, 0xc5d8e2));
          parts.push(makeColoredBox(0.18, 0.12, 0.64, x - 0.40, 0.78, z, 0xc5d8e2));
          parts.push(makeColoredBox(0.18, 0.12, 0.64, x + 0.40, 0.78, z, 0xc5d8e2));
          // Water basin surface
          parts.push(makeColoredBox(0.64, 0.06, 0.64, x, 0.72, z, 0x5eb2d4));
          // Faucet riser
          parts.push(makeColoredBox(0.10, 0.28, 0.10, x + 0.34, 0.98, z, 0xe4edf2));
          parts.push(makeColoredBox(0.26, 0.08, 0.09, x + 0.24, 1.09, z, 0xe4edf2));
          break;
        }
        case 'plates': {
          parts.push(makeColoredBox(0.96, 0.72, 0.96, x, 0.36, z, 0xa57c52));
          parts.push(makeColoredBox(0.99, 0.12, 0.99, x, 0.78, z, 0xd8b185));
          break;
        }
        case 'trash': {
          parts.push(makeColoredBox(0.92, 0.68, 0.92, x, 0.34, z, 0x3a383a));
          parts.push(makeColoredBox(0.94, 0.10, 0.94, x, 0.73, z, 0x5b595b));
          parts.push(makeColoredBox(0.68, 0.08, 0.68, x, 0.79, z, 0x262426));
          parts.push(makeColoredBox(0.32, 0.07, 0.14, x, 0.84, z, 0xc84e43));
          break;
        }
        case 'extinguisher_rack': {
          parts.push(makeColoredBox(0.94, 0.72, 0.94, x, 0.36, z, 0x9aa4ad));
          parts.push(makeColoredBox(0.97, 0.12, 0.97, x, 0.78, z, 0xdde4e9));
          parts.push(makeColoredBox(0.62, 0.04, 0.62, x, 0.86, z, 0xc83e37));
          break;
        }
        default:
          break;
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

export function createRenderer3D(canvas, options = {}) {
  const quality = resolve3DQuality(options.qualityPref || 'auto');
  const fxLayer = options.fxLayer || null;
  const onContextLost = options.onContextLost || null;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: quality === 'high',
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: false,
  });
  renderer.shadowMap.enabled = false;
  const dprCap = quality === 'low' ? 1.0 : 1.5;
  const activeDpr = Math.min(window.devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(activeDpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfc4a5);

  const camera = new THREE.PerspectiveCamera(35, 16 / 10, 0.5, 65);

  // Lighting (frozen at init to avoid shader recompilation hitches)
  const hemiLight = new THREE.HemisphereLight(0xfff8ed, 0x9c7b5c, 1.15);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff1d6, 0.92);
  dirLight.position.set(11, 18, 13);
  scene.add(dirLight);

  if (quality === 'high') {
    const warmPoint = new THREE.PointLight(0xffcf88, 0.52, 18);
    warmPoint.position.set(WORLD_WIDTH / 2, 5.8, WORLD_HEIGHT / 2);
    scene.add(warmPoint);
  }

  // Handle WebGL context loss safely
  let destroyed = false;
  function handleContextLost(e) {
    e.preventDefault();
    if (!destroyed && onContextLost) {
      onContextLost('webglcontextlost');
    }
  }
  canvas.addEventListener('webglcontextlost', handleContextLost, false);

  // Track all geometries/materials for clean disposal
  const geometries = [];
  const materials = [];
  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackMat = (m) => { materials.push(m); return m; };

  // === 1. Single merged static kitchen mesh ===
  const staticGeo = trackGeo(buildStaticKitchenGeometry());
  const staticMat = trackMat(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const staticMesh = new THREE.Mesh(staticGeo, staticMat);
  staticMesh.matrixAutoUpdate = false;
  staticMesh.updateMatrix();
  scene.add(staticMesh);

  // === 2. Shared reusable geometries & materials ===
  const geo = {
    plateBase: trackGeo(new THREE.CylinderGeometry(0.30, 0.25, 0.06, 14)),
    plateRim: trackGeo(new THREE.CylinderGeometry(0.33, 0.30, 0.025, 14)),
    bunBot: trackGeo(new THREE.CylinderGeometry(0.24, 0.23, 0.08, 12)),
    bunTop: trackGeo(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    patty: trackGeo(new THREE.CylinderGeometry(0.23, 0.23, 0.075, 12)),
    meatRaw: trackGeo(new THREE.BoxGeometry(0.34, 0.12, 0.24)),
    tomatoWhole: trackGeo(new THREE.SphereGeometry(0.17, 10, 8)),
    slice: trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.055, 10)),
    lettuceBall: trackGeo(new THREE.DodecahedronGeometry(0.19, 0)),
    lettuceFlat: trackGeo(new THREE.CylinderGeometry(0.25, 0.24, 0.045, 9)),
    berry: trackGeo(new THREE.ConeGeometry(0.13, 0.24, 8)),
    cup: trackGeo(new THREE.CylinderGeometry(0.16, 0.13, 0.26, 10)),
    cupLiquid: trackGeo(new THREE.CylinderGeometry(0.145, 0.12, 0.18, 10)),
    straw: trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 6)),
    bowl: trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.16, 12)),
    bowlLiquid: trackGeo(new THREE.CylinderGeometry(0.205, 0.205, 0.04, 12)),
    soupCream: trackGeo(new THREE.TorusGeometry(0.115, 0.022, 6, 12)),
    soupBasil: trackGeo(new THREE.BoxGeometry(0.095, 0.018, 0.055)),
    burntBlob: trackGeo(new THREE.DodecahedronGeometry(0.17, 0)),
    knifeBlade: trackGeo(new THREE.BoxGeometry(0.34, 0.03, 0.09)),
    knifeHandle: trackGeo(new THREE.BoxGeometry(0.16, 0.045, 0.06)),
    mixerJar: trackGeo(new THREE.CylinderGeometry(0.22, 0.19, 0.42, 12)),
    mixerBlade: trackGeo(new THREE.BoxGeometry(0.26, 0.025, 0.05)),
    mixerFill: trackGeo(new THREE.CylinderGeometry(0.18, 0.16, 0.24, 10)),
    burnerRing: trackGeo(new THREE.TorusGeometry(0.26, 0.035, 6, 16)),
    skillet: trackGeo(new THREE.CylinderGeometry(0.29, 0.25, 0.08, 14)),
    skilletHandle: trackGeo(new THREE.BoxGeometry(0.26, 0.04, 0.07)),
    bellDome: trackGeo(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    bellBase: trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 12)),
    bellBtn: trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8)),
    barBg: trackGeo(new THREE.PlaneGeometry(0.76, 0.12)),
    barFill: trackGeo(new THREE.PlaneGeometry(0.72, 0.08)),
    reticleCorner: trackGeo(new THREE.BoxGeometry(0.26, 0.05, 0.07)),
    particle: trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.09)),
    // Chef parts
    chefTorso: trackGeo(new THREE.CylinderGeometry(0.20, 0.25, 0.48, 12)),
    chefCollar: trackGeo(new THREE.TorusGeometry(0.195, 0.055, 6, 12)),
    chefApron: trackGeo(new THREE.CylinderGeometry(0.232, 0.260, 0.24, 12)),
    chefHatBand: trackGeo(new THREE.CylinderGeometry(0.168, 0.162, 0.058, 10)),
    playerRing: trackGeo(new THREE.RingGeometry(0.30, 0.38, 20)),
    chefHead: trackGeo(new THREE.SphereGeometry(0.19, 12, 10)),
    chefEye: trackGeo(new THREE.SphereGeometry(0.03, 6, 6)),
    chefHatBase: trackGeo(new THREE.CylinderGeometry(0.16, 0.15, 0.14, 10)),
    chefHatPuff: trackGeo(new THREE.SphereGeometry(0.12, 8, 8)),
    chefArrow: trackGeo(new THREE.ConeGeometry(0.10, 0.18, 3)),
    blobShadow: trackGeo(new THREE.CircleGeometry(0.36, 16)),
    speedRing: trackGeo(new THREE.RingGeometry(0.39, 0.47, 20)),
    stunStar: trackGeo(new THREE.OctahedronGeometry(0.075, 0)),
    // v4.6.0: Extinguisher, fire & foam pooled low-poly primitives (zero PointLight)
    extBody: trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 8)),
    extCap: trackGeo(new THREE.CylinderGeometry(0.055, 0.085, 0.08, 8)),
    extNozzle: trackGeo(new THREE.BoxGeometry(0.16, 0.04, 0.04)),
    extStripe: trackGeo(new THREE.CylinderGeometry(0.114, 0.114, 0.07, 8)),
    flameCone: trackGeo(new THREE.ConeGeometry(0.24, 0.56, 6)),
    foamPuff: trackGeo(new THREE.SphereGeometry(0.13, 6, 5)),
  };

  const mat = {
    plateClean: trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff })),
    plateDirty: trackMat(new THREE.MeshLambertMaterial({ color: 0xc2b5a6 })),
    bun: trackMat(new THREE.MeshLambertMaterial({ color: 0xe6ad60 })),
    bunBot: trackMat(new THREE.MeshLambertMaterial({ color: 0xd49246 })),
    meatRaw: trackMat(new THREE.MeshLambertMaterial({ color: 0xc94b53 })),
    meatChopped: trackMat(new THREE.MeshLambertMaterial({ color: 0xd96e6e })),
    meatCooked: trackMat(new THREE.MeshLambertMaterial({ color: 0x6d3e2b })),
    tomato: trackMat(new THREE.MeshLambertMaterial({ color: 0xe04b3e })),
    tomatoSoup: trackMat(new THREE.MeshLambertMaterial({ color: 0xe25536 })),
    lettuce: trackMat(new THREE.MeshLambertMaterial({ color: 0x52b660 })),
    berry: trackMat(new THREE.MeshLambertMaterial({ color: 0xde3e6b })),
    berryPuree: trackMat(new THREE.MeshLambertMaterial({ color: 0xe85a86 })),
    burnt: trackMat(new THREE.MeshLambertMaterial({ color: 0x2e2624 })),
    white: trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff })),
    cream: trackMat(new THREE.MeshLambertMaterial({ color: 0xfff5ea })),
    steel: trackMat(new THREE.MeshLambertMaterial({ color: 0xd8e1e7 })),
    darkWood: trackMat(new THREE.MeshLambertMaterial({ color: 0x453127 })),
    iron: trackMat(new THREE.MeshLambertMaterial({ color: 0x312c2b })),
    glass: trackMat(new THREE.MeshLambertMaterial({ color: 0xdaf2fb, transparent: true, opacity: 0.45 })),
    burnerIdle: trackMat(new THREE.MeshBasicMaterial({ color: 0x5e544f })),
    burnerHeat: trackMat(new THREE.MeshBasicMaterial({ color: 0xf48b28 })),
    burnerUrgent: trackMat(new THREE.MeshBasicMaterial({ color: 0xe63b32 })),
    brass: trackMat(new THREE.MeshLambertMaterial({ color: 0xf0be3c })),
    brassBright: trackMat(new THREE.MeshBasicMaterial({ color: 0xffe26b })),
    barBg: trackMat(new THREE.MeshBasicMaterial({ color: 0x2e211b, transparent: true, opacity: 0.8 })),
    barGreen: trackMat(new THREE.MeshBasicMaterial({ color: 0x4ca95f })),
    barPink: trackMat(new THREE.MeshBasicMaterial({ color: 0xde4b74 })),
    barBlue: trackMat(new THREE.MeshBasicMaterial({ color: 0x3a97d4 })),
    barGold: trackMat(new THREE.MeshBasicMaterial({ color: 0xf2a93b })),
    barRed: trackMat(new THREE.MeshBasicMaterial({ color: 0xe63b32 })),
    reticle: trackMat(new THREE.MeshBasicMaterial({ color: 0xffd152 })),
    chefWhite: trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff })),
    chefCollar: trackMat(new THREE.MeshLambertMaterial({ color: 0xd95b38 })),
    chefSkin: trackMat(new THREE.MeshLambertMaterial({ color: 0xf6cba5 })),
    chefInk: trackMat(new THREE.MeshBasicMaterial({ color: 0x2e211b })),
    arrow: trackMat(new THREE.MeshBasicMaterial({ color: 0xffd152 })),
    blobShadow: trackMat(new THREE.MeshBasicMaterial({ color: 0x2b1d14, transparent: true, opacity: 0.30, depthWrite: false })),
    speedRing: trackMat(new THREE.MeshBasicMaterial({ color: 0x44bef5, transparent: true, opacity: 0.85, depthWrite: false })),
    stunGold: trackMat(new THREE.MeshBasicMaterial({ color: 0xffd54a })),
    shockwave: trackMat(new THREE.MeshBasicMaterial({ color: 0xffd152, transparent: true, opacity: 0.9, depthWrite: false })),
    extRed: trackMat(new THREE.MeshLambertMaterial({ color: 0xd92b2b })),
    extDark: trackMat(new THREE.MeshLambertMaterial({ color: 0x2b292c })),
    extYellow: trackMat(new THREE.MeshBasicMaterial({ color: 0xffe066 })),
    flameOuter: trackMat(new THREE.MeshBasicMaterial({ color: 0xff5a1f })),
    flameMid: trackMat(new THREE.MeshBasicMaterial({ color: 0xff9224 })),
    flameCore: trackMat(new THREE.MeshBasicMaterial({ color: 0xffe066 })),
    foam: trackMat(new THREE.MeshBasicMaterial({ color: 0xedf9ff, transparent: true, opacity: 0.88, depthWrite: false })),
  };

  const collarMaterials = {
    '#D95B38': mat.chefCollar,
    '#2D88C4': trackMat(new THREE.MeshLambertMaterial({ color: 0x2d88c4 })),
    '#3B9A62': trackMat(new THREE.MeshLambertMaterial({ color: 0x3b9a62 })),
    '#E59A24': trackMat(new THREE.MeshLambertMaterial({ color: 0xe59a24 })),
    '#B84B84': trackMat(new THREE.MeshLambertMaterial({ color: 0xb84b84 })),
  };

  const playerRingMaterials = {
    '#D95B38': trackMat(new THREE.MeshBasicMaterial({ color: 0xd95b38, transparent: true, opacity: 0.82, depthWrite: false })),
    '#2D88C4': trackMat(new THREE.MeshBasicMaterial({ color: 0x2d88c4, transparent: true, opacity: 0.82, depthWrite: false })),
    '#3B9A62': trackMat(new THREE.MeshBasicMaterial({ color: 0x3b9a62, transparent: true, opacity: 0.82, depthWrite: false })),
    '#E59A24': trackMat(new THREE.MeshBasicMaterial({ color: 0xe59a24, transparent: true, opacity: 0.82, depthWrite: false })),
    '#B84B84': trackMat(new THREE.MeshBasicMaterial({ color: 0xb84b84, transparent: true, opacity: 0.82, depthWrite: false })),
  };

  const particleMaterials = {
    cream: trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    smoke: trackMat(new THREE.MeshBasicMaterial({ color: 0x524743 })),
    burn: trackMat(new THREE.MeshBasicMaterial({ color: 0xc83e37 })),
    gold: trackMat(new THREE.MeshBasicMaterial({ color: 0xf2a93b })),
    green: trackMat(new THREE.MeshBasicMaterial({ color: 0x4ca95f })),
    tomato: trackMat(new THREE.MeshBasicMaterial({ color: 0xe04b3e })),
    berry: trackMat(new THREE.MeshBasicMaterial({ color: 0xde3e6b })),
    blue: trackMat(new THREE.MeshBasicMaterial({ color: 0x62cdf7 })),
  };

  // === 3. Reusable Item Slot Builder (zero allocations in render loop) ===
  function createExtinguisherVisual() {
    const ext = new THREE.Group();
    const body = new THREE.Mesh(geo.extBody, mat.extRed);
    body.position.y = 0.18;
    const stripe = new THREE.Mesh(geo.extStripe, mat.extYellow);
    stripe.position.y = 0.22;
    const cap = new THREE.Mesh(geo.extCap, mat.extDark);
    cap.position.y = 0.38;
    const nozzle = new THREE.Mesh(geo.extNozzle, mat.extDark);
    nozzle.position.set(0.09, 0.40, 0);
    nozzle.rotation.z = -0.3;
    ext.add(body, stripe, cap, nozzle);
    return ext;
  }

  function createItemSlot() {
    const group = new THREE.Group();
    group.visible = false;

    const extGroup = createExtinguisherVisual();
    extGroup.visible = false;
    group.add(extGroup);

    const plateGroup = new THREE.Group();
    const plateBase = new THREE.Mesh(geo.plateBase, mat.plateClean);
    plateBase.position.y = 0.03;
    const plateRim = new THREE.Mesh(geo.plateRim, mat.plateClean);
    plateRim.position.y = 0.06;
    plateGroup.add(plateBase, plateRim);
    group.add(plateGroup);

    // Pre-built layered burger visual
    const burgerGroup = new THREE.Group();
    const bBot = new THREE.Mesh(geo.bunBot, mat.bunBot);
    bBot.position.y = 0.09;
    const bPatty = new THREE.Mesh(geo.patty, mat.meatCooked);
    bPatty.position.y = 0.16;
    const bTom = new THREE.Mesh(geo.slice, mat.tomato);
    bTom.position.y = 0.22;
    bTom.scale.set(1.6, 0.8, 1.6);
    const bLet = new THREE.Mesh(geo.lettuceFlat, mat.lettuce);
    bLet.position.y = 0.25;
    const bTop = new THREE.Mesh(geo.bunTop, mat.bun);
    bTop.position.y = 0.26;
    burgerGroup.add(bBot, bPatty, bTom, bLet, bTop);
    group.add(burgerGroup);

    // Pre-built single ingredient visual slots (up to 4)
    const ingSlots = [];
    for (let i = 0; i < 4; i += 1) {
      const slot = new THREE.Group();
      const sphere = new THREE.Mesh(geo.tomatoWhole, mat.tomato);
      sphere.position.y = 0.14;
      const block = new THREE.Mesh(geo.meatRaw, mat.meatRaw);
      block.position.y = 0.08;
      const disc = new THREE.Mesh(geo.patty, mat.meatCooked);
      disc.position.y = 0.09;
      const leaf = new THREE.Mesh(geo.lettuceBall, mat.lettuce);
      leaf.position.y = 0.14;
      const berry = new THREE.Mesh(geo.berry, mat.berry);
      berry.rotation.x = Math.PI;
      berry.position.y = 0.15;
      const bunTop = new THREE.Mesh(geo.bunTop, mat.bun);
      bunTop.position.y = 0.08;
      const bowl = new THREE.Mesh(geo.bowl, mat.cream);
      bowl.position.y = 0.10;
      const bowlLiq = new THREE.Mesh(geo.bowlLiquid, mat.tomatoSoup);
      bowlLiq.position.y = 0.17;
      const soupCream = new THREE.Mesh(geo.soupCream, mat.cream);
      soupCream.rotation.x = Math.PI / 2;
      soupCream.position.y = 0.194;
      const soupBasil = new THREE.Mesh(geo.soupBasil, mat.lettuce);
      soupBasil.position.set(0.03, 0.206, -0.02);
      soupBasil.rotation.y = 0.55;
      const cup = new THREE.Mesh(geo.cup, mat.glass);
      cup.position.y = 0.15;
      const cupLiq = new THREE.Mesh(geo.cupLiquid, mat.berryPuree);
      cupLiq.position.y = 0.12;
      const straw = new THREE.Mesh(geo.straw, mat.white);
      straw.position.set(0.06, 0.28, 0);
      straw.rotation.z = -0.25;
      const burnt = new THREE.Mesh(geo.burntBlob, mat.burnt);
      burnt.position.y = 0.12;

      slot.add(sphere, block, disc, leaf, berry, bunTop, bowl, bowlLiq, soupCream, soupBasil, cup, cupLiq, straw, burnt);
      group.add(slot);
      ingSlots.push({ slot, sphere, block, disc, leaf, berry, bunTop, bowl, bowlLiq, soupCream, soupBasil, cup, cupLiq, straw, burnt });
    }

    function hideIngSlot(s) {
      s.sphere.visible = false;
      s.block.visible = false;
      s.disc.visible = false;
      s.leaf.visible = false;
      s.berry.visible = false;
      s.bunTop.visible = false;
      s.bowl.visible = false;
      s.bowlLiq.visible = false;
      s.soupCream.visible = false;
      s.soupBasil.visible = false;
      s.cup.visible = false;
      s.cupLiq.visible = false;
      s.straw.visible = false;
      s.burnt.visible = false;
    }

    function applyIngredient(s, id, ingState) {
      hideIngSlot(s);
      s.slot.visible = true;

      if (ingState === 'burnt') {
        s.burnt.visible = true;
        return;
      }

      if (id === 'tomato') {
        if (ingState === 'raw') {
          s.sphere.material = mat.tomato;
          s.sphere.visible = true;
        } else if (ingState === 'chopped') {
          s.disc.material = mat.tomato;
          s.disc.scale.set(0.85, 0.65, 0.85);
          s.disc.visible = true;
        } else if (ingState === 'soup') {
          s.bowl.scale.set(1.04, 1.0, 1.04);
          s.bowlLiq.scale.set(1.04, 1.0, 1.04);
          s.bowl.visible = true;
          s.bowlLiq.material = mat.tomatoSoup;
          s.bowlLiq.visible = true;
          s.soupCream.visible = true;
          s.soupBasil.visible = true;
        } else {
          // tomato puree (needs stove to become soup)
          s.bowl.scale.set(0.86, 0.85, 0.86);
          s.bowlLiq.scale.set(0.86, 1.0, 0.86);
          s.bowl.visible = true;
          s.bowlLiq.material = mat.tomato;
          s.bowlLiq.visible = true;
        }
      } else if (id === 'lettuce') {
        if (ingState === 'raw') {
          s.leaf.visible = true;
          s.leaf.scale.set(1, 1, 1);
        } else {
          s.disc.material = mat.lettuce;
          s.disc.scale.set(1.05, 0.55, 1.05);
          s.disc.visible = true;
        }
      } else if (id === 'meat') {
        if (ingState === 'raw') {
          s.block.material = mat.meatRaw;
          s.block.visible = true;
        } else if (ingState === 'chopped') {
          s.disc.material = mat.meatChopped;
          s.disc.scale.set(0.95, 1.0, 0.95);
          s.disc.visible = true;
        } else {
          s.disc.material = mat.meatCooked;
          s.disc.scale.set(1.0, 1.0, 1.0);
          s.disc.visible = true;
        }
      } else if (id === 'bun') {
        s.bunTop.visible = true;
      } else if (id === 'berry') {
        if (ingState === 'raw') {
          s.berry.visible = true;
        } else {
          s.cup.visible = true;
          s.cupLiq.visible = true;
          s.straw.visible = true;
        }
      }
    }

    function itemSignature(item) {
      if (!item) return '';
      if (item.kind === 'extinguisher') return 'ext';
      if (item.kind === 'plate') {
        let cs = '';
        if (Array.isArray(item.contents)) {
          for (let i = 0; i < item.contents.length; i += 1) {
            const c = item.contents[i];
            cs += `${i ? ',' : ''}${c?.id || ''}:${c?.state || ''}`;
          }
        }
        return `p:${item.dirty ? 1 : 0}:${cs}`;
      }
      return `i:${item.id || ''}:${item.state || ''}`;
    }

    let lastItemSig = '';
    function setItem(item) {
      const sig = itemSignature(item);
      if (sig === lastItemSig) return;
      lastItemSig = sig;
      if (!item) {
        group.visible = false;
        return;
      }
      group.visible = true;
      extGroup.visible = false;
      burgerGroup.visible = false;
      for (const s of ingSlots) s.slot.visible = false;

      if (item.kind === 'extinguisher') {
        plateGroup.visible = false;
        extGroup.visible = true;
        return;
      }

      if (item.kind === 'plate') {
        plateGroup.visible = true;
        plateBase.material = item.dirty ? mat.plateDirty : mat.plateClean;
        plateRim.material = item.dirty ? mat.plateDirty : mat.plateClean;
        if (item.dirty || !item.contents || item.contents.length === 0) return;

        const matched = matchPlateToRecipe(item.contents);
        if (matched && (matched.id === 'classic_burger' || matched.id === 'deluxe_burger')) {
          burgerGroup.visible = true;
          bTom.visible = matched.id === 'deluxe_burger';
          return;
        }

        const n = Math.min(item.contents.length, 4);
        for (let i = 0; i < n; i += 1) {
          const entry = item.contents[i];
          const s = ingSlots[i];
          applyIngredient(s, entry.id, entry.state);
          if (n === 1) {
            s.slot.position.set(0, 0.04, 0);
            s.slot.scale.set(0.95, 0.95, 0.95);
          } else {
            const ang = (Math.PI * 2 * i) / n;
            s.slot.position.set(Math.cos(ang) * 0.14, 0.04, Math.sin(ang) * 0.14);
            s.slot.scale.set(0.66, 0.66, 0.66);
          }
        }
      } else {
        plateGroup.visible = false;
        const s = ingSlots[0];
        applyIngredient(s, item.id, item.state);
        s.slot.position.set(0, 0, 0);
        s.slot.scale.set(1, 1, 1);
      }
    }

    return { group, setItem };
  }

  function createProgressBarRig(x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.x = -0.82;
    group.visible = false;

    const bg = new THREE.Mesh(geo.barBg, mat.barBg);
    const fill = new THREE.Mesh(geo.barFill, mat.barGreen);
    fill.position.z = 0.008;
    group.add(bg, fill);
    scene.add(group);

    return {
      update(ratio, fillMat) {
        if (ratio <= 0.01) {
          group.visible = false;
          return;
        }
        group.visible = true;
        const clamped = Math.min(1, ratio);
        fill.scale.x = clamped;
        fill.position.x = -(1 - clamped) * 0.36;
        fill.material = fillMat;
      },
      hide() {
        group.visible = false;
      },
    };
  }

  // === 4. Target reticle ===
  const reticleGroup = new THREE.Group();
  reticleGroup.visible = false;
  const cornerOffsets = [
    [-0.42, -0.42, 1, 1],
    [0.42, -0.42, -1, 1],
    [-0.42, 0.42, 1, -1],
    [0.42, 0.42, -1, -1],
  ];
  for (const [cx, cz, sx, sz] of cornerOffsets) {
    const hBar = new THREE.Mesh(geo.reticleCorner, mat.reticle);
    hBar.position.set(cx + sx * 0.11, 0.90, cz);
    const vBar = new THREE.Mesh(geo.reticleCorner, mat.reticle);
    vBar.rotation.y = Math.PI / 2;
    vBar.position.set(cx, 0.90, cz + sz * 0.11);
    reticleGroup.add(hBar, vBar);
  }
  scene.add(reticleGroup);

  // === 5. Per-station dynamic rigs ===
  const stationRigs = {};
  for (let row = 0; row < WORLD_HEIGHT; row += 1) {
    for (let col = 0; col < WORLD_WIDTH; col += 1) {
      const symbol = LAYOUT[row][col];
      const def = TILE_TYPES[symbol];
      if (!def || !def.interactive) continue;
      const key = `${col},${row}`;
      const wp = gridToWorld(col, row, 0);
      const rig = { key, col, row, type: def.type, x: wp.x, z: wp.z };

      if (['counter', 'chopping', 'mixer', 'stove'].includes(def.type)) {
        const slot = createItemSlot();
        slot.group.position.set(wp.x, def.type === 'stove' ? 0.92 : 0.85, wp.z);
        scene.add(slot.group);
        rig.itemSlot = slot;
      }

      if (def.type === 'chopping') {
        const knife = new THREE.Group();
        const blade = new THREE.Mesh(geo.knifeBlade, mat.steel);
        blade.position.x = -0.06;
        const handle = new THREE.Mesh(geo.knifeHandle, mat.darkWood);
        handle.position.x = 0.18;
        knife.add(blade, handle);
        knife.position.set(wp.x, 0.92, wp.z + 0.05);
        knife.rotation.y = 0.45;
        scene.add(knife);
        rig.knife = knife;
        rig.bar = createProgressBarRig(wp.x, 1.48, wp.z);
      }

      if (def.type === 'mixer') {
        const jar = new THREE.Mesh(geo.mixerJar, mat.glass);
        jar.position.set(wp.x, 1.21, wp.z);
        scene.add(jar);
        const fill = new THREE.Mesh(geo.mixerFill, mat.berryPuree);
        fill.position.set(wp.x, 1.12, wp.z);
        fill.visible = false;
        scene.add(fill);
        const blade = new THREE.Mesh(geo.mixerBlade, mat.steel);
        blade.position.set(wp.x, 1.03, wp.z);
        scene.add(blade);
        rig.mixerFill = fill;
        rig.mixerBlade = blade;
        rig.bar = createProgressBarRig(wp.x, 1.65, wp.z);
      }

      if (def.type === 'stove') {
        const burner = new THREE.Mesh(geo.burnerRing, mat.burnerIdle);
        burner.rotation.x = Math.PI / 2;
        burner.position.set(wp.x, 0.89, wp.z);
        scene.add(burner);
        const skillet = new THREE.Mesh(geo.skillet, mat.iron);
        skillet.position.set(wp.x, 0.91, wp.z);
        skillet.visible = false;
        scene.add(skillet);
        const handle = new THREE.Mesh(geo.skilletHandle, mat.iron);
        handle.position.set(wp.x - 0.34, 0.93, wp.z + 0.16);
        handle.rotation.y = 0.4;
        handle.visible = false;
        scene.add(handle);
        rig.burner = burner;
        rig.skillet = skillet;
        rig.skilletHandle = handle;
        rig.bar = createProgressBarRig(wp.x, 1.56, wp.z);

        const fireGroup = new THREE.Group();
        fireGroup.position.set(wp.x, 0.92, wp.z);
        fireGroup.visible = false;
        const fOuter = new THREE.Mesh(geo.flameCone, mat.flameOuter);
        fOuter.position.set(0, 0.28, 0);
        const fMid = new THREE.Mesh(geo.flameCone, mat.flameMid);
        fMid.position.set(0.09, 0.24, -0.06);
        fMid.scale.setScalar(0.78);
        const fCore = new THREE.Mesh(geo.flameCone, mat.flameCore);
        fCore.position.set(-0.07, 0.20, 0.07);
        fCore.scale.setScalar(0.52);
        fireGroup.add(fOuter, fMid, fCore);
        scene.add(fireGroup);
        rig.fireGroup = fireGroup;
        rig.flameMeshes = [fOuter, fMid, fCore];

        const foamGroup = new THREE.Group();
        foamGroup.position.set(wp.x, 1.05, wp.z);
        foamGroup.visible = false;
        const foamOffsets = [
          [-0.18, 0.04, 0.12],
          [0.18, 0.08, -0.10],
          [0.0, 0.18, 0.02],
          [-0.08, 0.12, -0.16],
        ];
        const foamMeshes = foamOffsets.map(([fx, fy, fz]) => {
          const fm = new THREE.Mesh(geo.foamPuff, mat.foam);
          fm.position.set(fx, fy, fz);
          foamGroup.add(fm);
          return fm;
        });
        scene.add(foamGroup);
        rig.foamGroup = foamGroup;
        rig.foamMeshes = foamMeshes;
        rig.foamDecayTimer = 0;
      }

      if (def.type === 'extinguisher_rack') {
        const rackExt = createExtinguisherVisual();
        rackExt.position.set(wp.x, 0.88, wp.z);
        scene.add(rackExt);
        rig.rackExt = rackExt;
      }

      if (def.type === 'serving') {
        const bell = new THREE.Group();
        const dome = new THREE.Mesh(geo.bellDome, mat.brass);
        dome.position.y = 0.05;
        const base = new THREE.Mesh(geo.bellBase, mat.darkWood);
        base.position.y = 0.025;
        const btn = new THREE.Mesh(geo.bellBtn, mat.cream);
        btn.position.y = 0.27;
        bell.add(dome, base, btn);
        bell.position.set(wp.x - 0.06, 0.84, wp.z);
        scene.add(bell);
        rig.bell = bell;
        rig.bellDome = dome;
      }

      if (['plates', 'return', 'sink'].includes(def.type)) {
        const plates = [];
        for (let i = 0; i < 4; i += 1) {
          const m = new THREE.Mesh(geo.plateBase, def.type === 'plates' ? mat.plateClean : mat.plateDirty);
          m.position.set(wp.x, (def.type === 'sink' ? 0.79 : 0.87) + i * 0.065, wp.z);
          m.visible = false;
          scene.add(m);
          plates.push(m);
        }
        rig.plateStack = plates;
        if (def.type === 'sink') {
          rig.bar = createProgressBarRig(wp.x, 1.52, wp.z);
        }
      }

      stationRigs[key] = rig;
    }
  }

  // === 6. Chef Rig Pool ===
  const chefRigs = new Map();
  function getOrCreateChefRig(id) {
    let rig = chefRigs.get(id);
    if (rig) return rig;

    const root = new THREE.Group();

    // Blob shadow (no real-time shadow map!)
    const shadow = new THREE.Mesh(geo.blobShadow, mat.blobShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    root.add(shadow);

    // Ground team-color ring (shown in multiplayer)
    const playerRing = new THREE.Mesh(geo.playerRing, playerRingMaterials['#D95B38']);
    playerRing.rotation.x = -Math.PI / 2;
    playerRing.position.y = 0.020;
    playerRing.visible = false;
    root.add(playerRing);

    // Speed buff pulsing ring
    const speedRing = new THREE.Mesh(geo.speedRing, mat.speedRing);
    speedRing.rotation.x = -Math.PI / 2;
    speedRing.position.y = 0.024;
    speedRing.visible = false;
    root.add(speedRing);

    // Pooled orbiting 3D dizzy stars halo shown during 1s stun
    const stunHalo = new THREE.Group();
    stunHalo.position.y = 1.18;
    stunHalo.visible = false;
    for (let i = 0; i < 3; i += 1) {
      const ang = (Math.PI * 2 * i) / 3;
      const star = new THREE.Mesh(geo.stunStar, mat.stunGold);
      star.position.set(Math.cos(ang) * 0.28, 0, Math.sin(ang) * 0.28);
      stunHalo.add(star);
    }
    root.add(stunHalo);

    const body = new THREE.Group();
    const torso = new THREE.Mesh(geo.chefTorso, mat.chefWhite);
    torso.position.y = 0.28;
    const apron = new THREE.Mesh(geo.chefApron, mat.chefCollar);
    apron.position.y = 0.20;
    const collar = new THREE.Mesh(geo.chefCollar, mat.chefCollar);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.50;
    const head = new THREE.Mesh(geo.chefHead, mat.chefSkin);
    head.position.y = 0.67;

    const eyeL = new THREE.Mesh(geo.chefEye, mat.chefInk);
    eyeL.position.set(0.17, 0.69, -0.07);
    const eyeR = new THREE.Mesh(geo.chefEye, mat.chefInk);
    eyeR.position.set(0.17, 0.69, 0.07);

    // Pleated chef hat (toque) with colored team band
    const hatBase = new THREE.Mesh(geo.chefHatBase, mat.chefWhite);
    hatBase.position.y = 0.86;
    const hatBand = new THREE.Mesh(geo.chefHatBand, mat.chefCollar);
    hatBand.position.y = 0.822;
    const puff1 = new THREE.Mesh(geo.chefHatPuff, mat.chefWhite);
    puff1.position.set(-0.08, 0.96, 0);
    const puff2 = new THREE.Mesh(geo.chefHatPuff, mat.chefWhite);
    puff2.position.set(0.08, 0.96, 0);
    const puff3 = new THREE.Mesh(geo.chefHatPuff, mat.chefWhite);
    puff3.position.set(0, 1.0, 0);

    // Facing pointer arrow ahead of feet
    const arrow = new THREE.Mesh(geo.chefArrow, mat.arrow);
    arrow.rotation.z = -Math.PI / 2;
    arrow.position.set(0.42, 0.04, 0);

    const heldSlot = createItemSlot();
    heldSlot.group.position.set(0.46, 0.48, 0);
    heldSlot.group.scale.set(0.9, 0.9, 0.9);

    body.add(torso, apron, collar, head, eyeL, eyeR, hatBase, hatBand, puff1, puff2, puff3, arrow, heldSlot.group);
    root.add(body);
    scene.add(root);

    rig = { root, body, collar, apron, hatBand, playerRing, shadow, speedRing, stunHalo, heldSlot };
    chefRigs.set(id, rig);
    return rig;
  }

  // === 7. Pooled 3D Particles & Collision Shockwave ===
  const particlePool = [];
  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    const mesh = new THREE.Mesh(geo.particle, particleMaterials.cream);
    mesh.visible = false;
    scene.add(mesh);
    particlePool.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, gravity: 0, life: 0, maxLife: 1, baseScale: 1 });
  }
  let particleCursor = 0;

  const shockwaveMesh = new THREE.Mesh(geo.speedRing, mat.shockwave);
  shockwaveMesh.rotation.x = -Math.PI / 2;
  shockwaveMesh.position.y = 0.08;
  shockwaveMesh.visible = false;
  scene.add(shockwaveMesh);
  const shockwaveState = { mesh: shockwaveMesh, active: false, life: 0, maxLife: 0.38 };

  // v4.6.0: Pooled floor items (16) and parabolic flying items (6) — zero runtime mesh creation
  const FLOOR_SLOT_POOL_SIZE = 16;
  const floorSlotPool = [];
  for (let i = 0; i < FLOOR_SLOT_POOL_SIZE; i += 1) {
    const slot = createItemSlot();
    scene.add(slot.group);
    const shadow = new THREE.Mesh(geo.blobShadow, mat.blobShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.018;
    shadow.scale.setScalar(0.55);
    shadow.visible = false;
    scene.add(shadow);
    floorSlotPool.push({ slot, shadow });
  }

  const THROW_SLOT_POOL_SIZE = 6;
  const throwSlotPool = [];
  for (let i = 0; i < THROW_SLOT_POOL_SIZE; i += 1) {
    const slot = createItemSlot();
    scene.add(slot.group);
    const shadow = new THREE.Mesh(geo.blobShadow, mat.blobShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.setScalar(0.5);
    shadow.visible = false;
    scene.add(shadow);
    throwSlotPool.push({ slot, shadow });
  }
  const visualThrows = [];

  function findStoveRig(wx, wz) {
    const direct = stationRigs[`${Math.floor(wx)},${Math.floor(wz)}`];
    if (direct && direct.type === 'stove') return direct;
    let best = null;
    let bestD = Infinity;
    for (const rig of Object.values(stationRigs)) {
      if (rig.type !== 'stove') continue;
      const d = Math.hypot(rig.x - wx, rig.z - wz);
      if (d < bestD) {
        bestD = d;
        best = rig;
      }
    }
    return bestD <= 1.2 ? best : null;
  }

  function spawnParticle(wx, wy, wz, vx, vy, vz, matKey, life, scale = 1, gravity = 0) {
    const p = particlePool[particleCursor];
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.gravity = gravity;
    p.life = life;
    p.maxLife = life;
    p.baseScale = scale;
    p.mesh.material = particleMaterials[matKey] || particleMaterials.cream;
    p.mesh.position.set(wx, wy, wz);
    p.mesh.scale.setScalar(scale);
    p.mesh.visible = true;
  }

  // === 8. Projected HTML Overlay Pools (crisp Korean popups, badges, stun & chef names) ===
  const popupPool = [];
  const badgePool = [];
  const namePool = [];
  const stunPool = [];
  if (fxLayer) {
    fxLayer.innerHTML = '';
    for (let i = 0; i < MAX_POPUPS; i += 1) {
      const el = document.createElement('span');
      el.className = 'world-fx-popup hidden';
      fxLayer.appendChild(el);
      popupPool.push({ el, active: false, x: 0, y: 0, z: 0, life: 0, maxLife: 1, comic: false });
    }
    for (let i = 0; i < MAX_BADGES; i += 1) {
      const el = document.createElement('span');
      el.className = 'world-fx-badge hidden';
      fxLayer.appendChild(el);
      badgePool.push(el);
    }
    for (let i = 0; i < 5; i += 1) {
      const el = document.createElement('span');
      el.className = 'world-fx-name hidden';
      fxLayer.appendChild(el);
      namePool.push(el);
    }
    for (let i = 0; i < 5; i += 1) {
      const el = document.createElement('span');
      el.className = 'world-fx-stun hidden';
      el.textContent = '💫';
      fxLayer.appendChild(el);
      stunPool.push(el);
    }
  }
  let popupCursor = 0;

  // Pre-allocated functional station labels (projected only inside resize() -> 0 per-frame cost)
  const stationLabels = [];
  if (fxLayer) {
    for (let r = 0; r < WORLD_HEIGHT; r += 1) {
      for (let c = 0; c < WORLD_WIDTH; c += 1) {
        const def = TILE_TYPES[LAYOUT[r][c]];
        if (!def?.shortLabel) continue;
        const el = document.createElement('span');
        el.className = 'fx-station-label hidden';
        el.textContent = def.shortLabel;
        fxLayer.appendChild(el);
        const wp = gridToWorld(c, r);
        stationLabels.push({
          key: `${c},${r}`,
          x: wp.x,
          y: def.type === 'mixer' ? 1.56 : def.type === 'stove' ? 1.42 : 1.24,
          z: wp.z,
          el,
        });
      }
    }
  }

  // Pooled 3D waiting customers outside the serving window (max 3 orders)
  const CUSTOMER_SLOT_POS = [
    { x: WORLD_WIDTH + 0.52, z: 3.1 },
    { x: WORLD_WIDTH + 0.52, z: 4.4 },
    { x: WORLD_WIDTH + 0.52, z: 5.7 },
  ];
  const customerShirtCache = new Map();
  function getCustomerShirtMat(hex) {
    const k = hex || '#4E82C4';
    if (customerShirtCache.has(k)) return customerShirtCache.get(k);
    const m = new THREE.MeshLambertMaterial({ color: k });
    materials.push(m);
    customerShirtCache.set(k, m);
    return m;
  }
  const customerRigs = CUSTOMER_SLOT_POS.map((pos) => {
    const root = new THREE.Group();
    root.position.set(pos.x, 0, pos.z);
    root.rotation.y = Math.PI; // face -X toward kitchen
    root.visible = false;

    const shadow = new THREE.Mesh(geo.blobShadow, mat.blobShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    root.add(shadow);

    const body = new THREE.Group();
    const torso = new THREE.Mesh(geo.chefTorso, getCustomerShirtMat('#4E82C4'));
    torso.position.y = 0.28;
    const head = new THREE.Mesh(geo.chefHead, mat.chefSkin);
    head.position.y = 0.67;
    const eyeL = new THREE.Mesh(geo.chefEye, mat.chefInk);
    eyeL.position.set(0.17, 0.69, -0.07);
    const eyeR = new THREE.Mesh(geo.chefEye, mat.chefInk);
    eyeR.position.set(0.17, 0.69, 0.07);
    body.add(torso, head, eyeL, eyeR);
    root.add(body);
    scene.add(root);

    let moodEl = null;
    if (fxLayer) {
      moodEl = document.createElement('span');
      moodEl.className = 'fx-cust-mood hidden';
      fxLayer.appendChild(moodEl);
    }
    return { root, body, torso, moodEl, baseX: pos.x, baseZ: pos.z };
  });

  function setElHidden(el, hidden) {
    if (!el) return;
    if (el._hidden === hidden) return;
    el._hidden = hidden;
    el.classList.toggle('hidden', hidden);
  }
  function setElText(el, text) {
    if (!el) return;
    const str = text == null ? '' : String(text);
    if (el._text === str) return;
    el._text = str;
    el.textContent = str;
  }
  function setElBg(el, bg) {
    if (!el || el._bg === bg) return;
    el._bg = bg;
    el.style.background = bg;
  }
  function setElBorder(el, borderColor) {
    if (!el || el._border === borderColor) return;
    el._border = borderColor;
    el.style.borderColor = borderColor;
  }
  function setElClass(el, cls, active) {
    if (!el) return;
    const key = `_c_${cls}`;
    if (el[key] === active) return;
    el[key] = active;
    el.classList.toggle(cls, active);
  }

  function spawnPopup(wx, wy, wz, text, color = '#2E211B', comic = false) {
    if (popupPool.length === 0 || !text) return;
    const pop = popupPool[popupCursor];
    popupCursor = (popupCursor + 1) % MAX_POPUPS;
    pop.active = true;
    pop.comic = Boolean(comic);
    pop.x = wx;
    pop.y = wy;
    pop.z = wz;
    pop.life = pop.comic ? 1.25 : 1.05;
    pop.maxLife = pop.life;
    setElText(pop.el, text);
    if (pop.el._color !== color) {
      pop.el._color = color;
      pop.el.style.color = color;
    }
    setElClass(pop.el, 'comic-bonk', pop.comic);
    setElHidden(pop.el, false);
  }

  const _projVec = new THREE.Vector3();
  let viewW = 1000;
  let viewH = 600;

  function projectToScreen(wx, wy, wz, targetEl, extraOpacity = 1) {
    _projVec.set(wx, wy, wz).project(camera);
    if (_projVec.z < -1 || _projVec.z > 1) {
      setElHidden(targetEl, true);
      return;
    }
    const sx = ((_projVec.x * 0.5 + 0.5) * viewW).toFixed(1);
    const sy = ((-_projVec.y * 0.5 + 0.5) * viewH).toFixed(1);
    setElHidden(targetEl, false);
    const tf = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;
    if (targetEl._tf !== tf) {
      targetEl._tf = tf;
      targetEl.style.transform = tf;
    }
    const op = extraOpacity >= 0.99 ? '1' : extraOpacity.toFixed(2);
    if (targetEl._op !== op) {
      targetEl._op = op;
      targetEl.style.opacity = op;
    }
  }

  // === 9. Effect Events ===
  let lastRenderPhase = '';
  function clearTransientEffects() {
    visualThrows.length = 0;
    for (const rig of Object.values(stationRigs)) {
      if (rig.type === 'stove') {
        rig.foamDecayTimer = 0;
        if (rig.foamGroup) rig.foamGroup.visible = false;
      }
    }
    shockwaveState.active = false;
    shockwaveState.life = 0;
    shockwaveState.mesh.visible = false;
    for (const p of particlePool) {
      p.active = false;
      p.life = 0;
      p.mesh.visible = false;
    }
    for (const pop of popupPool) {
      pop.active = false;
      pop.life = 0;
      setElHidden(pop.el, true);
    }
    for (const entry of floorSlotPool) {
      entry.slot.setItem(null);
      entry.shadow.visible = false;
    }
    for (const entry of throwSlotPool) {
      entry.slot.setItem(null);
      entry.shadow.visible = false;
    }
  }

  function pushEffect(evt) {
    if (!evt) return;
    const wx = typeof evt.x === 'number' ? evt.x : WORLD_WIDTH / 2;
    const wz = typeof evt.y === 'number' ? evt.y : WORLD_HEIGHT / 2;

    switch (evt.type) {
      case 'start': {
        clearTransientEffects();
        break;
      }
      case 'chop': {
        const key = evt.itemId === 'lettuce' ? 'green' : evt.itemId === 'tomato' ? 'tomato' : 'berry';
        for (let i = 0; i < 4; i += 1) {
          spawnParticle(wx, 1.05, wz, (Math.random() - 0.5) * 1.8, 1.8 + Math.random(), (Math.random() - 0.5) * 1.8, key, 0.38, 0.85, -7);
        }
        break;
      }
      case 'mix': {
        const key = evt.itemId === 'tomato' ? 'tomato' : 'berry';
        for (let i = 0; i < 3; i += 1) {
          spawnParticle(wx, 1.25, wz, (Math.random() - 0.5) * 1.4, 1.5 + Math.random(), (Math.random() - 0.5) * 1.4, key, 0.32, 0.75, -5);
        }
        break;
      }
      case 'wash': {
        for (let i = 0; i < 3; i += 1) {
          spawnParticle(wx + (Math.random() - 0.5) * 0.3, 1.0, wz + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.5, 1.2, (Math.random() - 0.5) * 0.5, 'blue', 0.45, 0.9, 0.6);
        }
        break;
      }
      case 'chop_done':
      case 'mix_done':
      case 'cook_done':
      case 'wash_done': {
        const mk = evt.type === 'wash_done' ? 'blue' : evt.type === 'chop_done' ? 'green' : 'gold';
        for (let i = 0; i < 7; i += 1) {
          const ang = (Math.PI * 2 * i) / 7;
          spawnParticle(wx, 1.1, wz, Math.cos(ang) * 1.4, 1.9, Math.sin(ang) * 1.4, mk, 0.48, 0.95, -4);
        }
        spawnPopup(wx, 1.65, wz, evt.text, evt.color || '#3B9A62');
        break;
      }
      case 'serve': {
        const pal = ['gold', 'green', 'tomato', 'berry', 'cream'];
        for (let i = 0; i < 14; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.0 + Math.random() * 1.9;
          spawnParticle(wx, 1.25, wz, Math.cos(ang) * spd, 2.5 + Math.random() * 1.2, Math.sin(ang) * spd, pal[i % pal.length], 0.72, 1.15, -5.5);
        }
        spawnPopup(wx, 1.75, wz, evt.text, evt.color || '#3B9A62');
        break;
      }
      case 'burn': {
        for (let i = 0; i < 10; i += 1) {
          spawnParticle(wx + (Math.random() - 0.5) * 0.3, 1.1, wz + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, 'smoke', 0.75, 1.35, 0.5);
        }
        spawnPopup(wx, 1.7, wz, evt.text || '탔어요!', '#C83E37');
        break;
      }
      case 'trash':
      case 'pickup':
      case 'drop': {
        if (evt.text) spawnPopup(wx, 1.55, wz, evt.text, evt.color || '#6E4C3B');
        break;
      }
      case 'dash': {
        const dx = Number(evt.dx) || 0;
        const dz = Number(evt.dy) || -1;
        for (let i = 0; i < 6; i += 1) {
          spawnParticle(
            wx - dx * 0.2 + (Math.random() - 0.5) * 0.25,
            0.25 + Math.random() * 0.25,
            wz - dz * 0.2 + (Math.random() - 0.5) * 0.25,
            -dx * (1.5 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6,
            0.4 + Math.random() * 0.4,
            -dz * (1.5 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6,
            i % 2 === 0 ? 'blue' : 'cream',
            0.34,
            0.9,
            0,
          );
        }
        break;
      }
      case 'bonk': {
        const pal = ['gold', 'tomato', 'cream'];
        for (let i = 0; i < 14; i += 1) {
          const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.25;
          const spd = 1.6 + Math.random() * 1.4;
          spawnParticle(wx, 0.9, wz, Math.cos(ang) * spd, 2.0 + Math.random() * 1.1, Math.sin(ang) * spd, pal[i % pal.length], 0.52, 1.1, -5.5);
        }
        shockwaveState.active = true;
        shockwaveState.life = shockwaveState.maxLife;
        shockwaveState.mesh.position.set(wx, 0.08, wz);
        shockwaveState.mesh.scale.setScalar(0.35);
        mat.shockwave.opacity = 0.9;
        shockwaveState.mesh.visible = true;
        spawnPopup(wx, 2.28, wz, evt.text || '💥 꽈당!', '#FF4D1F', true);
        break;
      }
      case 'throw': {
        if (evt.item && typeof evt.fromX === 'number') {
          if (visualThrows.length >= THROW_SLOT_POOL_SIZE) visualThrows.shift();
          visualThrows.push({
            item: evt.item,
            fromX: evt.fromX,
            fromY: evt.fromY,
            toX: evt.toX,
            toY: evt.toY,
            duration: Math.max(0.18, Number(evt.duration) || 0.3),
            arcHeight: Number(evt.arcHeight) || 0.85,
            elapsed: 0,
          });
        }
        break;
      }
      case 'catch': {
        if (evt.text) spawnPopup(wx, 1.55, wz, evt.text, evt.color || '#2EC4B6');
        break;
      }
      case 'fire_start': {
        spawnPopup(wx, 1.95, wz, evt.text || '🔥 화재 발생!', '#FF4D1F', true);
        break;
      }
      case 'extinguish_spray': {
        const stoveRig = findStoveRig(wx, wz);
        if (stoveRig) stoveRig.foamDecayTimer = Math.max(stoveRig.foamDecayTimer || 0, 0.25);
        break;
      }
      case 'fire_extinguished': {
        const stoveRig = findStoveRig(wx, wz);
        if (stoveRig) stoveRig.foamDecayTimer = 0.38;
        spawnPopup(wx, 1.95, wz, evt.text || '🔥 불 껐다!', '#2E9FD6', true);
        break;
      }
      case 'time_bonus': {
        if (evt.text) spawnPopup(wx, 1.92, wz, evt.text, evt.color || '#1F8A4D', true);
        break;
      }
      case 'time_penalty': {
        spawnPopup(wx, 1.92, wz, evt.text || '-10초', evt.color || '#E03131', true);
        break;
      }
      default:
        break;
    }
  }

  // === 10. Fixed Quarter-View Camera Resize ===
  function resize() {
    const rect = canvas.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth));
    viewH = Math.max(240, Math.round(rect.height || window.innerHeight));

    renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / viewH;

    // Frame full 14x9 kitchen cleanly beneath top order HUD & clear of bottom-right buttons
    const aspect = viewW / viewH;
    const distScale = aspect < 1.35 ? 1.24 : aspect < 1.65 ? 1.09 : 1.02;
    camera.position.set(WORLD_WIDTH / 2, 14.3 * distScale, WORLD_HEIGHT / 2 + 12.1 * distScale);
    camera.lookAt(WORLD_WIDTH / 2, 0.2, WORLD_HEIGHT / 2 - 0.72);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Project fixed station label positions once per resize (zero per-frame projection!)
    for (const lbl of stationLabels) {
      _projVec.set(lbl.x, lbl.y, lbl.z).project(camera);
      const sx = (_projVec.x * 0.5 + 0.5) * viewW;
      const sy = (-_projVec.y * 0.5 + 0.5) * viewH;
      lbl.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  // === 11. Main Frame Render ===
  let animTime = 0;
  let steamTimer = 0;
  let lastDrawCalls = 0;

  function render(state, dt = 0.016) {
    if (destroyed) return;
    if (state.phase !== lastRenderPhase) {
      if (state.phase === 'title' || (lastRenderPhase !== 'playing' && state.phase === 'playing')) {
        clearTransientEffects();
      }
      lastRenderPhase = state.phase;
    }
    animTime += dt;
    steamTimer -= dt;

    const primaryPlayer = state.players[state.localPlayerId] || state.players.p1 || Object.values(state.players)[0];
    const targetKey = state.phase === 'playing' ? primaryPlayer?.targetStationKey : null;

    if (targetKey && state.stations[targetKey]) {
      const tst = state.stations[targetKey];
      reticleGroup.visible = true;
      reticleGroup.position.set(tst.col + 0.5, 0, tst.row + 0.5);
    } else {
      reticleGroup.visible = false;
    }

    const emitSteamNow = steamTimer <= 0 && state.phase === 'playing';
    if (emitSteamNow) steamTimer = 0.26;

    // Update dynamic stations & projected badges
    let badgeIdx = 0;
    for (const [key, rig] of Object.entries(stationRigs)) {
      const st = state.stations[key];
      if (!st) continue;
      const isWorking = primaryPlayer?.workingStationKey === key && primaryPlayer?.workPulse > 0.1;

      if (rig.itemSlot) {
        rig.itemSlot.setItem(st.item);
        if (st.item && isWorking && rig.type === 'chopping') {
          rig.itemSlot.group.position.y = 0.85 + Math.abs(Math.sin(animTime * 28)) * 0.04;
        } else if (st.item) {
          rig.itemSlot.group.position.y = rig.type === 'stove' ? 0.92 : 0.85;
        }
      }

      if (rig.type === 'chopping') {
        rig.knife.visible = !st.item || isWorking;
        if (isWorking) {
          rig.knife.position.y = 1.02 + Math.abs(Math.sin(animTime * 26)) * 0.18;
        } else {
          rig.knife.position.y = 0.91;
        }
        rig.bar.update(st.progress, mat.barGreen);
      }

      if (rig.type === 'mixer') {
        const hasItem = Boolean(st.item);
        rig.mixerFill.visible = hasItem;
        if (hasItem) {
          rig.mixerFill.material = st.item.id === 'tomato' ? mat.tomato : mat.berryPuree;
          rig.mixerFill.scale.y = 0.45 + Math.min(1, st.progress || 0.2) * 0.65;
        }
        if (isWorking) {
          rig.mixerBlade.rotation.y += dt * 18;
        }
        rig.bar.update(st.progress, mat.barPink);
      }

      if (rig.type === 'extinguisher_rack' && rig.rackExt) {
        rig.rackExt.visible = Boolean(st.hasExtinguisher);
      }

      if (rig.type === 'stove') {
        const hasItem = Boolean(st.item);
        const cooking = hasItem && Boolean(getCookResult(st.item));
        const burning = hasItem && isCookedOnStove(st.item);
        rig.skillet.visible = hasItem;
        rig.skilletHandle.visible = hasItem;

        const spraying = Object.values(state.players || {}).some(
          (p) => p?.heldItem?.kind === 'extinguisher' && p.workingStationKey === key && (p.holdingInteract || p.workPulse > 0.1),
        );

        if (st.onFire) {
          rig.fireGroup.visible = true;
          const flick = Math.sin(animTime * 18 + rig.col);
          rig.flameMeshes[0].scale.set(1 + flick * 0.08, 0.95 + Math.abs(flick) * 0.28, 1 - flick * 0.08);
          rig.flameMeshes[0].rotation.y = animTime * 3.5;
          rig.flameMeshes[1].scale.set(0.76 - flick * 0.06, 0.8 + Math.abs(Math.sin(animTime * 22)) * 0.26, 0.76 + flick * 0.06);
          rig.flameMeshes[1].rotation.y = -animTime * 4.2;
          rig.flameMeshes[2].scale.set(0.5 + flick * 0.05, 0.56 + Math.abs(Math.cos(animTime * 26)) * 0.22, 0.5 + flick * 0.05);
          rig.burner.material = mat.burnerUrgent;
          if ((st.extinguishProgress || 0) > 0) {
            rig.bar.update(st.extinguishProgress, mat.barBlue);
          } else {
            rig.bar.hide();
          }
          if (badgeIdx < badgePool.length) {
            const b = badgePool[badgeIdx++];
            setElText(b, '🔥');
            setElBg(b, '#FF4D1F');
            projectToScreen(rig.x, 1.95, rig.z, b, 1);
          }
        } else {
          rig.fireGroup.visible = false;
          if (cooking) {
            rig.burner.material = mat.burnerHeat;
            rig.bar.update(st.cookProgress, st.cookProgress > 0.72 ? mat.barGold : mat.barGreen);
          } else if (burning) {
            const urgent = st.burnProgress > 0.55;
            rig.burner.material = urgent && Math.sin(animTime * 18) > 0 ? mat.burnerUrgent : mat.burnerHeat;
            rig.bar.update(st.burnProgress, urgent && Math.sin(animTime * 18) > 0 ? mat.barRed : mat.barGold);
            if (urgent && badgeIdx < badgePool.length) {
              const b = badgePool[badgeIdx++];
              setElText(b, '!');
              setElBg(b, '#C83E37');
              projectToScreen(rig.x, 1.85, rig.z, b, 1);
            }
          } else {
            rig.burner.material = mat.burnerIdle;
            rig.bar.hide();
          }

          if (emitSteamNow && hasItem && (cooking || (burning && st.burnProgress > 0.35) || st.item.state === 'burnt')) {
            spawnParticle(
              rig.x + (Math.random() - 0.5) * 0.25,
              1.1,
              rig.z + (Math.random() - 0.5) * 0.25,
              (Math.random() - 0.5) * 0.2,
              0.95 + Math.random() * 0.3,
              (Math.random() - 0.5) * 0.2,
              st.item.state === 'burnt' ? 'smoke' : 'cream',
              0.55,
              st.item.state === 'burnt' ? 1.15 : 0.8,
              0.4,
            );
          }
        }

        if (spraying) {
          rig.foamDecayTimer = Math.max(rig.foamDecayTimer || 0, 0.22);
        } else if (rig.foamDecayTimer > 0) {
          rig.foamDecayTimer = Math.max(0, rig.foamDecayTimer - dt);
        }
        rig.foamGroup.visible = rig.foamDecayTimer > 0;
        if (rig.foamGroup.visible) {
          for (let fi = 0; fi < rig.foamMeshes.length; fi += 1) {
            const fm = rig.foamMeshes[fi];
            const ps = 0.85 + Math.sin(animTime * 20 + fi * 1.6) * 0.24;
            fm.scale.setScalar(ps);
          }
        }
      }

      if (rig.type === 'serving') {
        const canServe = primaryPlayer?.heldItem?.kind === 'plate'
          && !primaryPlayer.heldItem.dirty
          && (() => {
            const m = matchPlateToRecipe(primaryPlayer.heldItem.contents);
            return m && state.orders.some((o) => o.recipeId === m.id);
          })();
        const pulse = canServe ? 1 + Math.sin(animTime * 10) * 0.16 : 1;
        rig.bell.scale.setScalar(pulse);
        rig.bellDome.material = canServe ? mat.brassBright : mat.brass;
      }

      if (rig.plateStack) {
        const count = rig.type === 'plates' ? st.plateCount : st.dirtyCount;
        for (let i = 0; i < rig.plateStack.length; i += 1) {
          rig.plateStack[i].visible = i < count;
        }
        if (count > 0 && badgeIdx < badgePool.length) {
          const b = badgePool[badgeIdx++];
          setElText(b, count);
          setElBg(b, rig.type === 'plates' ? '#3B9A62' : rig.type === 'sink' ? '#2A87C4' : '#C83E37');
          projectToScreen(rig.x + 0.28, 1.32, rig.z - 0.25, b, 1);
        }
        if (rig.type === 'sink') {
          rig.bar.update(st.washProgress, mat.barBlue);
        }
      }
    }

    // Hide unused projected badges
    for (let i = badgeIdx; i < badgePool.length; i += 1) {
      setElHidden(badgePool[i], true);
    }

    // Toggle pre-allocated station labels (zero per-frame matrix projection)
    const showLabels = state.settings?.showLabels !== false && state.phase === 'playing';
    for (const lbl of stationLabels) {
      setElHidden(lbl.el, !showLabels);
      if (showLabels) {
        setElClass(lbl.el, 'targeted', lbl.key === targetKey);
      }
    }

    // Update pooled 3D waiting customers outside the serving window
    const orders = state.phase === 'playing' && Array.isArray(state.orders) ? state.orders : [];
    for (let i = 0; i < customerRigs.length; i += 1) {
      const cr = customerRigs[i];
      const ord = orders[i];
      if (!ord) {
        cr.root.visible = false;
        if (cr.moodEl) setElHidden(cr.moodEl, true);
        continue;
      }
      const stage = ord.impatienceStage || 0;
      cr.root.visible = true;
      cr.torso.material = getCustomerShirtMat(ord.customer?.shirtColor);
      const speed = stage === 2 ? 18 : stage === 1 ? 10 : 3.2;
      const hopAmp = stage === 2 ? 0.16 : stage === 1 ? 0.08 : 0.02;
      const hop = Math.abs(Math.sin(animTime * speed + i * 1.4)) * hopAmp;
      const shakeZ = stage === 2 ? Math.sin(animTime * 34 + i) * 0.06 : 0;
      cr.root.position.set(cr.baseX, 0, cr.baseZ + shakeZ);
      cr.body.position.y = hop;
      if (cr.moodEl) {
        setElText(cr.moodEl, stage === 2 ? '😡💢' : stage === 1 ? '😟💦' : '😊');
        setElClass(cr.moodEl, 'mood-warn', stage === 1);
        setElClass(cr.moodEl, 'mood-angry', stage === 2);
        projectToScreen(cr.baseX, 1.38 + hop, cr.baseZ + shakeZ, cr.moodEl, 1);
      }
    }

    // Update chef rigs & projected multi-chef names
    const activeIds = new Set(Object.keys(state.players));
    for (const [rid, rig] of chefRigs.entries()) {
      rig.root.visible = activeIds.has(rid);
    }
    const showNames = activeIds.size > 1;
    let nameIdx = 0;
    let stunIdx = 0;

    for (const [id, pl] of Object.entries(state.players)) {
      const rig = getOrCreateChefRig(id);
      rig.root.visible = true;
      rig.root.position.set(pl.x, 0, pl.y);
      const colorKey = String(pl.color || '#D95B38').trim().toUpperCase();
      const accentMat = collarMaterials[colorKey] || mat.chefCollar;
      rig.collar.material = accentMat;
      rig.apron.material = accentMat;
      rig.hatBand.material = accentMat;
      const isLocal = id === state.localPlayerId;
      rig.playerRing.visible = showNames;
      if (showNames) {
        rig.playerRing.material = playerRingMaterials[colorKey] || playerRingMaterials['#D95B38'];
        rig.playerRing.scale.setScalar(isLocal ? 1.12 : 0.96);
      }
      const isDashing = (pl.dashTimer || 0) > 0;
      const isStunned = (pl.stunTimer || 0) > 0;
      const bob = isDashing ? 0.06 : (pl.moving ? Math.abs(Math.sin(pl.walkPhase)) * 0.09 : Math.sin(animTime * 2.5) * 0.015);
      rig.body.position.y = bob;
      // Local +X is forward in chef body; map (facingX, facingY) -> Three.js (x, z)
      rig.body.rotation.y = Math.atan2(-pl.facingY, pl.facingX);
      if (isStunned) {
        rig.body.rotation.z = Math.sin(animTime * 24) * 0.22;
        rig.body.rotation.x = Math.cos(animTime * 19) * 0.14;
        rig.stunHalo.visible = true;
        rig.stunHalo.rotation.y = animTime * 7.5;
        if (stunIdx < stunPool.length) {
          const stunTag = stunPool[stunIdx++];
          projectToScreen(pl.x, (showNames ? 2.02 : 1.58) + bob, pl.y, stunTag, 1);
        }
      } else {
        rig.body.rotation.z = isDashing ? -0.28 : 0;
        rig.body.rotation.x = 0;
        rig.stunHalo.visible = false;
      }
      rig.heldSlot.setItem(pl.heldItem);

      if (pl.speedBuffTimer > 0 || isDashing) {
        rig.speedRing.visible = true;
        const pScale = isDashing ? 1.25 + Math.sin(animTime * 30) * 0.16 : 0.92 + Math.sin(animTime * 14) * 0.14;
        rig.speedRing.scale.setScalar(pScale);
        if ((emitSteamNow && pl.moving) || isDashing) {
          spawnParticle(pl.x, 0.2, pl.y, -pl.facingX * 0.5, 0.7, -pl.facingY * 0.5, isDashing || Math.random() > 0.5 ? 'blue' : 'gold', isDashing ? 0.22 : 0.35, 0.7, 0);
        }
      } else {
        rig.speedRing.visible = false;
      }

      if (showNames && pl.name && nameIdx < namePool.length) {
        const tag = namePool[nameIdx++];
        setElText(tag, isLocal ? `★ ${pl.name}` : pl.name);
        setElBorder(tag, pl.color || '#D95B38');
        setElClass(tag, 'is-local', isLocal);
        projectToScreen(pl.x, 1.42 + bob, pl.y, tag, 1);
      }
    }

    for (let i = nameIdx; i < namePool.length; i += 1) {
      setElHidden(namePool[i], true);
    }
    for (let i = stunIdx; i < stunPool.length; i += 1) {
      setElHidden(stunPool[i], true);
    }

    // Update pooled floor items (zero runtime mesh creation)
    const floorItems = Array.isArray(state.floorItems) ? state.floorItems : [];
    for (let i = 0; i < FLOOR_SLOT_POOL_SIZE; i += 1) {
      const entry = floorSlotPool[i];
      const fi = floorItems[i];
      if (fi && fi.item) {
        entry.slot.setItem(fi.item);
        entry.slot.group.position.set(fi.x, 0.08 + Math.sin(animTime * 4 + i) * 0.04, fi.y);
        entry.slot.group.rotation.y = animTime * 1.1 + i;
        entry.shadow.position.set(fi.x, 0.018, fi.y);
        entry.shadow.visible = true;
      } else {
        entry.slot.setItem(null);
        entry.shadow.visible = false;
      }
    }

    // Update pooled parabolic thrown items
    for (let i = visualThrows.length - 1; i >= 0; i -= 1) {
      visualThrows[i].elapsed += dt;
      if (visualThrows[i].elapsed >= visualThrows[i].duration) {
        visualThrows.splice(i, 1);
      }
    }
    const activeThrows = Array.isArray(state.thrownItems) && state.thrownItems.length > 0
      ? state.thrownItems
      : visualThrows;
    for (let i = 0; i < THROW_SLOT_POOL_SIZE; i += 1) {
      const entry = throwSlotPool[i];
      const th = activeThrows[i];
      if (th && th.item) {
        const t = Math.min(1, Math.max(0, (th.elapsed || 0) / Math.max(0.05, th.duration || 0.3)));
        const arc = Math.sin(Math.PI * t);
        const x = th.fromX + (th.toX - th.fromX) * t;
        const z = th.fromY + (th.toY - th.fromY) * t;
        const y = 0.52 + arc * (th.arcHeight || 0.85);
        entry.slot.setItem(th.item);
        entry.slot.group.position.set(x, y, z);
        entry.slot.group.rotation.y = animTime * 7 + i;
        entry.shadow.position.set(x, 0.02, z);
        entry.shadow.scale.setScalar(0.52 - arc * 0.16);
        entry.shadow.visible = true;
      } else {
        entry.slot.setItem(null);
        entry.shadow.visible = false;
      }
    }

    // Update pooled collision shockwave ring
    if (shockwaveState.active) {
      shockwaveState.life -= dt;
      if (shockwaveState.life <= 0) {
        shockwaveState.active = false;
        shockwaveState.mesh.visible = false;
      } else {
        const prog = 1 - shockwaveState.life / shockwaveState.maxLife;
        shockwaveState.mesh.scale.setScalar(0.35 + prog * 1.95);
        mat.shockwave.opacity = Math.max(0, 0.9 * (1 - prog));
      }
    }

    // Update pooled 3D particles
    for (const p of particlePool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const ratio = Math.max(0.15, p.life / p.maxLife);
      p.mesh.scale.setScalar(p.baseScale * ratio);
    }

    // Update projected HTML floating popups
    for (const pop of popupPool) {
      if (!pop.active) continue;
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.active = false;
        setElHidden(pop.el, true);
        continue;
      }
      pop.y += dt * (pop.comic ? 0.55 : 0.9);
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      projectToScreen(pop.x, pop.y, pop.z, pop.el, alpha);
    }

    // Subtle warm rush-time background shift
    if (state.isRushTime && state.phase === 'playing') {
      const pulse = 0.5 + Math.sin(animTime * 6) * 0.5;
      scene.background.setRGB(0.87 + pulse * 0.05, 0.72 - pulse * 0.04, 0.60 - pulse * 0.04);
    } else {
      scene.background.setHex(0xdfc4a5);
    }

    renderer.render(scene, camera);
    lastDrawCalls = renderer.info.render.calls;
  }

  function destroy() {
    destroyed = true;
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    if (fxLayer) fxLayer.innerHTML = '';
    customerShirtCache.clear();
    chefRigs.clear();
    stationLabels.length = 0;
    popupPool.length = 0;
    badgePool.length = 0;
    namePool.length = 0;
    stunPool.length = 0;
    visualThrows.length = 0;
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    renderer.dispose();
  }

  function getInfo() {
    return {
      mode: '3d',
      quality,
      label: quality === 'low' ? '3D (저사양)' : '3D (고화질)',
      pixelRatio: activeDpr,
      drawCalls: lastDrawCalls,
    };
  }

  resize();

  return {
    resize,
    pushEffect,
    render,
    destroy,
    getInfo,
  };
}
