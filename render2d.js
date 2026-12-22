/**
 * Cooking Quiz Studio — 2D Canvas Renderer (60Hz Optimized for Galaxy Tab S6 Lite).
 *
 * Uses the exact same WORLD_WIDTH / WORLD_HEIGHT / tile units defined in kitchen.js
 * so a future 3D renderer can drop in alongside this module without changing game logic.
 */

import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  INGREDIENTS,
  getChopResult,
  getMixResult,
  getCookResult,
  isCookedOnStove,
  matchPlateToRecipe,
} from './kitchen.js';

const MAX_PARTICLES = 80;
const MAX_POPUPS = 12;

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawFillRoundRect(ctx, x, y, w, h, r, fill) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawStrokeRoundRect(ctx, x, y, w, h, r, stroke, lineWidth = 2) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

export function createRenderer2D(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const bgCanvas = document.createElement('canvas');
  const bgCtx = bgCanvas.getContext('2d');

  let viewW = 1000;
  let viewH = 600;
  let dpr = 1;
  let tileSize = 56;
  let originX = 0;
  let originY = 0;
  let animTime = 0;
  let steamTimer = 0;

  // Fixed-cap effect pools
  const particles = [];
  const popups = [];
  const shockwaves = [];
  const visualThrows = [];

  function spawnParticle(x, y, vx, vy, size, color, life, gravity = 0) {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push({ x, y, vx, vy, size, color, life, maxLife: life, gravity });
  }

  function spawnPopup(x, y, text, color = '#2E211B', comic = false) {
    if (popups.length >= MAX_POPUPS) {
      popups.shift();
    }
    const maxLife = comic ? 1.2 : 1.05;
    popups.push({ x, y, text, color, life: maxLife, maxLife, comic: Boolean(comic) });
  }

  let lastRenderPhase = '';
  function clearTransientEffects() {
    particles.length = 0;
    popups.length = 0;
    shockwaves.length = 0;
    visualThrows.length = 0;
  }

  function pushEffect(evt) {
    if (!evt) return;
    const wx = typeof evt.x === 'number' ? evt.x : WORLD_WIDTH / 2;
    const wy = typeof evt.y === 'number' ? evt.y : WORLD_HEIGHT / 2;

    switch (evt.type) {
      case 'start': {
        clearTransientEffects();
        break;
      }
      case 'chop': {
        const col = INGREDIENTS[evt.itemId]?.color || '#E8D5B7';
        for (let i = 0; i < 4; i += 1) {
          spawnParticle(
            wx,
            wy - 0.1,
            (Math.random() - 0.5) * 1.8,
            -0.8 - Math.random() * 1.2,
            0.055 + Math.random() * 0.03,
            col,
            0.35 + Math.random() * 0.18,
            4.5,
          );
        }
        break;
      }
      case 'chop_done':
      case 'mix_done':
      case 'cook_done': {
        for (let i = 0; i < 8; i += 1) {
          const ang = (Math.PI * 2 * i) / 8;
          spawnParticle(
            wx,
            wy - 0.1,
            Math.cos(ang) * 1.2,
            Math.sin(ang) * 1.2 - 0.4,
            0.06,
            evt.color || '#F2A93B',
            0.48,
            1.2,
          );
        }
        if (evt.text) spawnPopup(wx, wy - 0.45, evt.text, evt.color || '#3B9A62');
        break;
      }
      case 'mix': {
        const col = INGREDIENTS[evt.itemId]?.color || '#D9436D';
        for (let i = 0; i < 3; i += 1) {
          spawnParticle(
            wx + (Math.random() - 0.5) * 0.2,
            wy - 0.15,
            (Math.random() - 0.5) * 1.2,
            -1.0 - Math.random() * 0.8,
            0.05,
            col,
            0.32,
            3.0,
          );
        }
        break;
      }
      case 'wash': {
        for (let i = 0; i < 3; i += 1) {
          spawnParticle(
            wx + (Math.random() - 0.5) * 0.35,
            wy - 0.1,
            (Math.random() - 0.5) * 0.8,
            -0.9 - Math.random() * 0.8,
            0.06 + Math.random() * 0.04,
            '#D8F3FF',
            0.45,
            -0.6,
          );
        }
        break;
      }
      case 'wash_done': {
        for (let i = 0; i < 8; i += 1) {
          spawnParticle(
            wx + (Math.random() - 0.5) * 0.4,
            wy - 0.1,
            (Math.random() - 0.5) * 1.5,
            -1.2 - Math.random() * 0.8,
            0.07,
            i % 2 === 0 ? '#FFFFFF' : '#7FD1F7',
            0.55,
            -0.5,
          );
        }
        if (evt.text) spawnPopup(wx, wy - 0.45, evt.text, '#2579B0');
        break;
      }
      case 'serve': {
        const palette = ['#F2A93B', '#3B9A62', '#E04B3E', '#FFF3C4', '#D9436D'];
        for (let i = 0; i < 16; i += 1) {
          const ang = -Math.PI + Math.random() * Math.PI * 2;
          const spd = 1.0 + Math.random() * 2.1;
          spawnParticle(
            wx,
            wy - 0.15,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd - 1.0,
            0.075,
            palette[i % palette.length],
            0.65 + Math.random() * 0.3,
            3.2,
          );
        }
        if (evt.text) spawnPopup(wx, wy - 0.55, evt.text, evt.color || '#3B9A62');
        break;
      }
      case 'dash': {
        const dx = Number(evt.dx) || 0;
        const dy = Number(evt.dy) || -1;
        for (let i = 0; i < 6; i += 1) {
          spawnParticle(
            wx - dx * 0.15 + (Math.random() - 0.5) * 0.25,
            wy - dy * 0.15 + (Math.random() - 0.5) * 0.25,
            -dx * (1.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.5,
            -dy * (1.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.5,
            0.065 + Math.random() * 0.03,
            i % 2 === 0 ? '#5ED4F8' : '#FFF4D4',
            0.34,
            0,
          );
        }
        break;
      }
      case 'bonk': {
        const pal = ['#FFD447', '#FF6B35', '#FFF6D6'];
        for (let i = 0; i < 14; i += 1) {
          const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.25;
          const spd = 1.6 + Math.random() * 1.4;
          spawnParticle(
            wx,
            wy - 0.1,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd - 0.5,
            0.08 + Math.random() * 0.04,
            pal[i % pal.length],
            0.46 + Math.random() * 0.16,
            2.6,
          );
        }
        if (shockwaves.length >= 6) shockwaves.shift();
        shockwaves.push({ x: wx, y: wy, life: 0.36, maxLife: 0.36 });
        spawnPopup(wx, wy - 0.55, evt.text || '💥 꽈당!', '#FF4D1F', true);
        break;
      }
      case 'burn': {
        for (let i = 0; i < 12; i += 1) {
          spawnParticle(
            wx + (Math.random() - 0.5) * 0.35,
            wy - 0.2,
            (Math.random() - 0.5) * 0.8,
            -1.4 - Math.random() * 1.2,
            0.09 + Math.random() * 0.06,
            i % 2 === 0 ? '#3E3632' : '#7A6860',
            0.8,
            -0.4,
          );
        }
        if (evt.text) spawnPopup(wx, wy - 0.5, evt.text, '#C83E37');
        break;
      }
      case 'trash':
      case 'pickup':
      case 'drop': {
        if (evt.text) spawnPopup(wx, wy - 0.4, evt.text, evt.color || '#6E4C3B');
        break;
      }
      case 'throw': {
        if (evt.item && typeof evt.fromX === 'number') {
          if (visualThrows.length >= 6) visualThrows.shift();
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
        if (evt.text) spawnPopup(wx, wy - 0.45, evt.text, evt.color || '#2EC4B6');
        break;
      }
      case 'fire_start': {
        spawnPopup(wx, wy - 0.6, evt.text || '🔥 화재 발생!', '#FF4D1F', true);
        break;
      }
      case 'extinguish_spray': {
        for (let i = 0; i < 3; i += 1) {
          spawnParticle(
            wx + (Math.random() - 0.5) * 0.4,
            wy + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.9,
            -0.6 - Math.random() * 0.7,
            0.075 + Math.random() * 0.04,
            i % 2 === 0 ? '#FFFFFF' : '#D9F4FF',
            0.28,
            -0.2,
          );
        }
        break;
      }
      case 'fire_extinguished': {
        spawnPopup(wx, wy - 0.6, evt.text || '🔥 불 껐다!', '#2E9FD6', true);
        break;
      }
      case 'time_bonus': {
        if (evt.text) spawnPopup(wx, wy - 0.6, evt.text, evt.color || '#1F8A4D', true);
        break;
      }
      case 'time_penalty': {
        spawnPopup(wx, wy - 0.6, evt.text || '-10초', evt.color || '#E03131', true);
        break;
      }
      default:
        break;
    }
  }

  function rebuildStaticBackground() {
    bgCanvas.width = Math.max(1, Math.round(viewW * dpr));
    bgCanvas.height = Math.max(1, Math.round(viewH * dpr));
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Warm bistro dining backdrop surrounding the kitchen
    const bgGrad = bgCtx.createLinearGradient(0, 0, 0, viewH);
    bgGrad.addColorStop(0, '#E9D9C5');
    bgGrad.addColorStop(1, '#D5BEA2');
    bgCtx.fillStyle = bgGrad;
    bgCtx.fillRect(0, 0, viewW, viewH);

    // Subtle soft kitchen drop shadow
    const kw = WORLD_WIDTH * tileSize;
    const kh = WORLD_HEIGHT * tileSize;
    drawFillRoundRect(bgCtx, originX - 8, originY - 6, kw + 16, kh + 20, 18, 'rgba(65, 42, 26, 0.22)');

    // Checkerboard kitchen floor tiles
    for (let row = 0; row < WORLD_HEIGHT; row += 1) {
      for (let col = 0; col < WORLD_WIDTH; col += 1) {
        const tx = originX + col * tileSize;
        const ty = originY + row * tileSize;
        const isLight = (row + col) % 2 === 0;
        bgCtx.fillStyle = isLight ? '#FBF3E5' : '#EFE1CA';
        bgCtx.fillRect(tx, ty, tileSize + 0.5, tileSize + 0.5);

        // Subtle grout highlight
        bgCtx.strokeStyle = 'rgba(138, 108, 82, 0.12)';
        bgCtx.lineWidth = 1;
        bgCtx.strokeRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      }
    }

    // Soft interior ambient rim along top wall
    const shadeGrad = bgCtx.createLinearGradient(0, originY + tileSize, 0, originY + tileSize * 1.45);
    shadeGrad.addColorStop(0, 'rgba(65, 42, 26, 0.16)');
    shadeGrad.addColorStop(1, 'rgba(65, 42, 26, 0)');
    bgCtx.fillStyle = shadeGrad;
    bgCtx.fillRect(originX + tileSize * 0.1, originY + tileSize, kw - tileSize * 0.2, tileSize * 0.45);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth));
    viewH = Math.max(240, Math.round(rect.height || window.innerHeight));
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    // Reserve clean breathing room for top order cards/HUD & bottom tablet controls
    const topReserve = Math.min(126, Math.max(106, viewH * 0.18));
    const bottomReserve = Math.min(54, Math.max(40, viewH * 0.068));
    const sideReserve = Math.min(120, Math.max(36, viewW * 0.095));

    const availW = Math.max(200, viewW - sideReserve * 2);
    const availH = Math.max(160, viewH - topReserve - bottomReserve);

    tileSize = Math.floor(Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT));
    tileSize = Math.max(24, Math.min(tileSize, 88));

    const kw = WORLD_WIDTH * tileSize;
    const kh = WORLD_HEIGHT * tileSize;
    originX = Math.round((viewW - kw) / 2);
    originY = Math.round(topReserve + (availH - kh) / 2);

    rebuildStaticBackground();
  }

  function drawProgressBar(x, y, w, h, ratio, fill, bg = 'rgba(46,33,27,0.72)') {
    drawFillRoundRect(ctx, x, y, w, h, h / 2, bg);
    if (ratio > 0.01) {
      drawFillRoundRect(ctx, x + 1.5, y + 1.5, Math.max(2, (w - 3) * Math.min(ratio, 1)), h - 3, h / 2, fill);
    }
  }

  function drawBadge(x, y, text, bg = '#D95B38', fg = '#FFFFFF') {
    const r = Math.max(9, tileSize * 0.17);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFF8EE';
    ctx.stroke();

    ctx.fillStyle = fg;
    ctx.font = `700 ${Math.round(r * 1.15)}px "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(text), x, y + 0.5);
  }

  function drawIngredientGraphic(cx, cy, size, id, state) {
    ctx.save();
    ctx.translate(cx, cy);

    if (state === 'burnt') {
      // Charred lump with subtle smoke dots
      ctx.fillStyle = '#2F2725';
      ctx.beginPath();
      ctx.ellipse(0, 0, size * 0.44, size * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4A3E39';
      ctx.beginPath();
      ctx.arc(-size * 0.14, -size * 0.08, size * 0.14, 0, Math.PI * 2);
      ctx.arc(size * 0.15, size * 0.05, size * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    switch (id) {
      case 'tomato': {
        if (state === 'raw') {
          ctx.fillStyle = '#E04B3E';
          ctx.beginPath();
          ctx.arc(0, size * 0.04, size * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F28B7E';
          ctx.beginPath();
          ctx.arc(-size * 0.11, -size * 0.09, size * 0.1, 0, Math.PI * 2);
          ctx.fill();
          // Green stem
          ctx.fillStyle = '#3B9A62';
          ctx.beginPath();
          ctx.ellipse(0, -size * 0.3, size * 0.14, size * 0.07, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (state === 'chopped') {
          for (let i = -1; i <= 1; i += 1) {
            ctx.fillStyle = '#E04B3E';
            ctx.beginPath();
            ctx.arc(i * size * 0.14, Math.abs(i) * size * 0.06, size * 0.21, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F6B1A8';
            ctx.beginPath();
            ctx.arc(i * size * 0.14, Math.abs(i) * size * 0.06, size * 0.13, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (state === 'puree') {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#D94336';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#F29A8E';
          ctx.lineWidth = Math.max(1.5, size * 0.05);
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.16, 0.3, Math.PI * 1.35);
          ctx.stroke();
        } else if (state === 'soup') {
          ctx.fillStyle = '#FFF9F0';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#D4BFA8';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#E25536';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.31, 0, Math.PI * 2);
          ctx.fill();
          // Cream swirl & basil leaf
          ctx.strokeStyle = '#FFF2DA';
          ctx.lineWidth = Math.max(1.5, size * 0.06);
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.14, 0, Math.PI * 1.4);
          ctx.stroke();
          ctx.fillStyle = '#4CA95F';
          ctx.beginPath();
          ctx.ellipse(size * 0.1, -size * 0.08, size * 0.09, size * 0.05, -0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'lettuce': {
        if (state === 'raw') {
          ctx.fillStyle = '#4CA95F';
          for (let i = 0; i < 5; i += 1) {
            const ang = (i * Math.PI * 2) / 5;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * size * 0.16, Math.sin(ang) * size * 0.16, size * 0.22, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#8AD979';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.24, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#58BC68';
          ctx.beginPath();
          ctx.ellipse(-size * 0.12, -size * 0.05, size * 0.24, size * 0.1, 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7ED96E';
          ctx.beginPath();
          ctx.ellipse(size * 0.1, size * 0.06, size * 0.26, size * 0.1, -0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3B9A62';
          ctx.beginPath();
          ctx.ellipse(0, -size * 0.12, size * 0.22, size * 0.08, -0.1, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'meat': {
        if (state === 'raw') {
          ctx.fillStyle = '#C94B53';
          drawFillRoundRect(ctx, -size * 0.36, -size * 0.26, size * 0.72, size * 0.52, size * 0.16, '#C94B53');
          ctx.strokeStyle = '#F2C1C4';
          ctx.lineWidth = Math.max(1.5, size * 0.06);
          ctx.beginPath();
          ctx.moveTo(-size * 0.18, -size * 0.12);
          ctx.quadraticCurveTo(0, 0, size * 0.18, -size * 0.08);
          ctx.stroke();
        } else if (state === 'chopped') {
          ctx.fillStyle = '#D66B6B';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F0A4A4';
          ctx.beginPath();
          ctx.arc(-size * 0.1, -size * 0.08, size * 0.08, 0, Math.PI * 2);
          ctx.arc(size * 0.12, size * 0.08, size * 0.07, 0, Math.PI * 2);
          ctx.fill();
        } else if (state === 'cooked') {
          ctx.fillStyle = '#6D3E2B';
          ctx.beginPath();
          ctx.ellipse(0, size * 0.04, size * 0.36, size * 0.29, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#874D36';
          ctx.beginPath();
          ctx.ellipse(0, -size * 0.02, size * 0.34, size * 0.25, 0, 0, Math.PI * 2);
          ctx.fill();
          // Grill sear lines
          ctx.strokeStyle = '#472518';
          ctx.lineWidth = Math.max(1.5, size * 0.055);
          ctx.beginPath();
          ctx.moveTo(-size * 0.22, -size * 0.06);
          ctx.lineTo(size * 0.18, -size * 0.06);
          ctx.moveTo(-size * 0.18, size * 0.08);
          ctx.lineTo(size * 0.22, size * 0.08);
          ctx.stroke();
        }
        break;
      }

      case 'bun': {
        ctx.fillStyle = '#D49246';
        ctx.beginPath();
        ctx.arc(0, size * 0.04, size * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EEB86C';
        ctx.beginPath();
        ctx.arc(0, -size * 0.03, size * 0.32, 0, Math.PI * 2);
        ctx.fill();
        // Sesame seeds
        ctx.fillStyle = '#FFF3D4';
        const seeds = [[-0.12, -0.14], [0.06, -0.17], [0.16, -0.02], [-0.04, 0.04], [-0.17, 0.04]];
        for (const [sx, sy] of seeds) {
          ctx.beginPath();
          ctx.ellipse(sx * size, sy * size, size * 0.045, size * 0.025, 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'berry': {
        if (state === 'raw') {
          ctx.fillStyle = '#DE3E6B';
          ctx.beginPath();
          ctx.moveTo(0, size * 0.36);
          ctx.bezierCurveTo(-size * 0.42, size * 0.1, -size * 0.35, -size * 0.32, 0, -size * 0.24);
          ctx.bezierCurveTo(size * 0.35, -size * 0.32, size * 0.42, size * 0.1, 0, size * 0.36);
          ctx.fill();
          // Seeds
          ctx.fillStyle = '#FFE3A8';
          ctx.beginPath();
          ctx.arc(-size * 0.1, -size * 0.02, size * 0.035, 0, Math.PI * 2);
          ctx.arc(size * 0.1, -size * 0.04, size * 0.035, 0, Math.PI * 2);
          ctx.arc(0, size * 0.12, size * 0.035, 0, Math.PI * 2);
          ctx.fill();
          // Leaf crown
          ctx.fillStyle = '#3B9A62';
          ctx.beginPath();
          ctx.ellipse(-size * 0.08, -size * 0.27, size * 0.12, size * 0.06, -0.35, 0, Math.PI * 2);
          ctx.ellipse(size * 0.08, -size * 0.27, size * 0.12, size * 0.06, 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Blended berry smoothie cup/jar
          ctx.fillStyle = '#FFF5F8';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#E04675';
          ctx.beginPath();
          ctx.arc(0, 0, size * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#F7A4BE';
          ctx.beginPath();
          ctx.arc(-size * 0.08, -size * 0.08, size * 0.1, 0, Math.PI * 2);
          ctx.fill();
          // Straw
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(2, size * 0.07);
          ctx.beginPath();
          ctx.moveTo(size * 0.05, -size * 0.05);
          ctx.lineTo(size * 0.22, -size * 0.36);
          ctx.stroke();
        }
        break;
      }

      default:
        break;
    }

    ctx.restore();
  }

  function drawPlateGraphic(cx, cy, size, plate) {
    // Ceramic plate shadow
    ctx.beginPath();
    ctx.arc(cx, cy + 2, size * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46, 33, 27, 0.22)';
    ctx.fill();

    // Outer ceramic rim
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = plate.dirty ? '#CEC4B8' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = plate.dirty ? '#8F8273' : '#DCD2C5';
    ctx.stroke();

    // Inner dish
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.33, 0, Math.PI * 2);
    ctx.fillStyle = plate.dirty ? '#B7ABA0' : '#F6EFE6';
    ctx.fill();

    if (plate.dirty) {
      // Smudges
      ctx.fillStyle = 'rgba(138, 72, 42, 0.55)';
      ctx.beginPath();
      ctx.ellipse(cx - size * 0.12, cy + size * 0.05, size * 0.15, size * 0.09, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(92, 128, 60, 0.5)';
      ctx.beginPath();
      ctx.arc(cx + size * 0.14, cy - size * 0.09, size * 0.09, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const contents = plate.contents || [];
    if (contents.length === 0) return;

    const matched = matchPlateToRecipe(contents);
    if (matched && (matched.id === 'classic_burger' || matched.id === 'deluxe_burger')) {
      // Crisp layered burger icon
      const s = size * 0.65;
      drawFillRoundRect(ctx, cx - s * 0.48, cy + s * 0.08, s * 0.96, s * 0.22, s * 0.1, '#D49246');
      drawFillRoundRect(ctx, cx - s * 0.5, cy - s * 0.03, s, s * 0.15, s * 0.06, '#6D3E2B');
      if (matched.id === 'deluxe_burger') {
        drawFillRoundRect(ctx, cx - s * 0.46, cy - s * 0.13, s * 0.92, s * 0.12, s * 0.05, '#E04B3E');
      }
      drawFillRoundRect(ctx, cx - s * 0.52, cy - s * 0.22, s * 1.04, s * 0.12, s * 0.06, '#58BC68');
      ctx.fillStyle = '#EEB86C';
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.18, s * 0.44, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFF3D4';
      ctx.beginPath();
      ctx.arc(cx - s * 0.14, cy - s * 0.34, s * 0.05, 0, Math.PI * 2);
      ctx.arc(cx + s * 0.12, cy - s * 0.36, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (matched && matched.id === 'berry_bun') {
      drawIngredientGraphic(cx, cy + size * 0.03, size * 0.78, 'bun', 'raw');
      ctx.fillStyle = '#DF4472';
      ctx.beginPath();
      ctx.ellipse(cx, cy - size * 0.04, size * 0.22, size * 0.15, -0.2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Arrange contents cleanly inside the plate
    const count = contents.length;
    if (count === 1) {
      drawIngredientGraphic(cx, cy, size * 0.78, contents[0].id, contents[0].state);
    } else {
      const r = size * 0.16;
      for (let i = 0; i < count; i += 1) {
        const ang = (Math.PI * 2 * i) / count - Math.PI / 2;
        drawIngredientGraphic(
          cx + Math.cos(ang) * r,
          cy + Math.sin(ang) * r,
          size * 0.56,
          contents[i].id,
          contents[i].state,
        );
      }
    }
  }

  function drawExtinguisherGraphic(cx, cy, size) {
    const w = size * 0.38;
    const h = size * 0.54;
    // Cylinder body
    drawFillRoundRect(ctx, cx - w / 2, cy - h * 0.42, w, h, w * 0.35, '#D92B2B');
    // Caution stripe
    ctx.fillStyle = '#FFE066';
    ctx.fillRect(cx - w / 2, cy - h * 0.08, w, h * 0.16);
    // Top valve & handle
    drawFillRoundRect(ctx, cx - w * 0.24, cy - h * 0.62, w * 0.48, h * 0.22, 2, '#2B292C');
    // Nozzle pointing right-down
    ctx.strokeStyle = '#2B292C';
    ctx.lineWidth = Math.max(2, size * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.14, cy - h * 0.52);
    ctx.lineTo(cx + w * 0.72, cy - h * 0.36);
    ctx.stroke();
    // Subtle highlight
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(cx - w * 0.32, cy - h * 0.3, w * 0.16, h * 0.62);
  }

  function drawItem(cx, cy, size, item) {
    if (!item) return;
    if (item.kind === 'extinguisher') {
      drawExtinguisherGraphic(cx, cy, size);
      return;
    }
    if (item.kind === 'plate') {
      drawPlateGraphic(cx, cy, size, item);
    } else {
      drawIngredientGraphic(cx, cy, size, item.id, item.state);
    }
  }

  function drawStationBase(x, y, s, topColor, frontColor, rimColor) {
    const lip = Math.max(4, Math.round(s * 0.12));
    // Drop shadow
    ctx.fillStyle = 'rgba(55, 34, 20, 0.18)';
    ctx.fillRect(x + 2, y + 3, s - 2, s - 1);
    // Side front face (2.5D depth)
    drawFillRoundRect(ctx, x + 1, y + lip, s - 2, s - lip - 1, 6, frontColor);
    // Top face
    drawFillRoundRect(ctx, x + 1, y + 1, s - 2, s - lip - 1, 6, topColor);
    if (rimColor) {
      drawStrokeRoundRect(ctx, x + 1.5, y + 1.5, s - 3, s - lip - 2, 6, rimColor, 1.5);
    }
  }

  function drawStation(st, state, player) {
    const s = tileSize;
    const x = originX + st.col * s;
    const y = originY + st.row * s;
    const cx = x + s * 0.5;
    const cy = y + s * 0.44;
    const isTargeted = player?.targetStationKey === st.key && state.phase === 'playing';
    const isWorking = player?.workingStationKey === st.key && player?.workPulse > 0.1;

    switch (st.type) {
      case 'counter': {
        drawStationBase(x, y, s, '#D8B185', '#A57C52', '#BA9166');
        // Wood grain lines
        ctx.strokeStyle = 'rgba(130, 88, 48, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + s * 0.16, y + s * 0.3);
        ctx.lineTo(x + s * 0.84, y + s * 0.3);
        ctx.moveTo(x + s * 0.22, y + s * 0.56);
        ctx.lineTo(x + s * 0.78, y + s * 0.56);
        ctx.stroke();
        break;
      }

      case 'crate': {
        const meta = INGREDIENTS[st.ingredientId];
        drawStationBase(x, y, s, '#C6925C', '#8F6033', '#A87443');
        // Inner dark recess
        drawFillRoundRect(ctx, x + s * 0.13, y + s * 0.12, s * 0.74, s * 0.62, 5, '#5E3D1E');
        drawIngredientGraphic(cx, cy - s * 0.02, s * 0.72, st.ingredientId, 'raw');
        // Tiny label tag (only shown when overhead label pills are hidden)
        if (meta && s >= 40 && state.settings?.showLabels === false) {
          drawFillRoundRect(ctx, x + s * 0.14, y + s * 0.72, s * 0.72, s * 0.22, 4, 'rgba(46,33,27,0.82)');
          ctx.fillStyle = '#FFF8EE';
          ctx.font = `700 ${Math.max(8, Math.round(s * 0.16))}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(meta.name, cx, y + s * 0.835);
        }
        break;
      }

      case 'chopping': {
        drawStationBase(x, y, s, '#E2BE92', '#AD8355', '#C89F70');
        // Maple chopping board
        drawFillRoundRect(ctx, x + s * 0.14, y + s * 0.13, s * 0.72, s * 0.6, 5, '#F6E7CE');
        drawStrokeRoundRect(ctx, x + s * 0.14, y + s * 0.13, s * 0.72, s * 0.6, 5, '#C4A173', 1.5);
        if (!st.item) {
          // Resting chef knife
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-0.45);
          drawFillRoundRect(ctx, -s * 0.26, -s * 0.05, s * 0.34, s * 0.11, 2, '#D5DCE2');
          drawFillRoundRect(ctx, s * 0.08, -s * 0.045, s * 0.18, s * 0.09, 2, '#4A362C');
          ctx.restore();
        }
        break;
      }

      case 'mixer': {
        drawStationBase(x, y, s, '#D2D8DC', '#98A3AB', '#B7C1C8');
        // Mixer motor base
        ctx.beginPath();
        ctx.arc(cx, cy + s * 0.02, s * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = '#53626C';
        ctx.fill();
        // Glass jar rim
        ctx.beginPath();
        ctx.arc(cx, cy + s * 0.02, s * 0.26, 0, Math.PI * 2);
        ctx.fillStyle = '#EAF6FB';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#9BC2D4';
        ctx.stroke();
        // Spinning blade
        ctx.save();
        ctx.translate(cx, cy + s * 0.02);
        ctx.rotate(isWorking ? animTime * 18 : 0.4);
        ctx.strokeStyle = '#6D7E8A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-s * 0.14, 0);
        ctx.lineTo(s * 0.14, 0);
        ctx.moveTo(0, -s * 0.14);
        ctx.lineTo(0, s * 0.14);
        ctx.stroke();
        ctx.restore();
        if (s >= 42 && state.settings?.showLabels === false) {
          ctx.fillStyle = '#38464F';
          ctx.font = `700 ${Math.round(s * 0.15)}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('믹서', cx, y + s * 0.87);
        }
        break;
      }

      case 'stove': {
        drawStationBase(x, y, s, '#5C5452', '#383230', '#4D4543');
        const heating = st.item && getCookResult(st.item);
        const burning = st.item && isCookedOnStove(st.item);
        const glowPulse = 0.72 + Math.sin(animTime * (burning || st.onFire ? 14 : 6)) * 0.28;
        // Burner ring
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.31, 0, Math.PI * 2);
        ctx.fillStyle = '#2B2524';
        ctx.fill();
        ctx.lineWidth = Math.max(2, s * 0.06);
        ctx.strokeStyle = st.onFire
          ? `rgba(255, 77, 31, ${glowPulse})`
          : heating || burning
            ? `rgba(245, ${burning ? 72 : 128}, 36, ${glowPulse})`
            : '#6E635E';
        ctx.stroke();
        // Inner skillet when occupied
        if (st.item) {
          ctx.beginPath();
          ctx.arc(cx, cy, s * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = '#3A3433';
          ctx.fill();
        }
        // Handle hint
        ctx.strokeStyle = '#3A3433';
        ctx.lineWidth = Math.max(3, s * 0.08);
        ctx.beginPath();
        ctx.moveTo(cx + s * 0.26, cy + s * 0.16);
        ctx.lineTo(cx + s * 0.4, cy + s * 0.28);
        ctx.stroke();
        if (st.onFire) {
          const fl = Math.sin(animTime * 16 + st.col) * s * 0.04;
          // Outer red flame
          ctx.fillStyle = '#FF5A1F';
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.28, cy + s * 0.1);
          ctx.quadraticCurveTo(cx - s * 0.22, cy - s * 0.32 + fl, cx, cy - s * 0.38 - fl);
          ctx.quadraticCurveTo(cx + s * 0.22, cy - s * 0.32 - fl, cx + s * 0.28, cy + s * 0.1);
          ctx.closePath();
          ctx.fill();
          // Mid orange flame
          ctx.fillStyle = '#FF9224';
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.18, cy + s * 0.1);
          ctx.quadraticCurveTo(cx - s * 0.12, cy - s * 0.22 - fl, cx + fl * 0.5, cy - s * 0.28 + fl);
          ctx.quadraticCurveTo(cx + s * 0.14, cy - s * 0.22 + fl, cx + s * 0.18, cy + s * 0.1);
          ctx.closePath();
          ctx.fill();
          // Inner yellow core
          ctx.fillStyle = '#FFE066';
          ctx.beginPath();
          ctx.moveTo(cx - s * 0.09, cy + s * 0.1);
          ctx.quadraticCurveTo(cx, cy - s * 0.16 + fl, cx + s * 0.09, cy + s * 0.1);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'serving': {
        drawStationBase(x, y, s, '#F5D57A', '#C4922B', '#E3B445');
        // Striped bistro awning accent
        drawFillRoundRect(ctx, x + s * 0.08, y + s * 0.1, s * 0.84, s * 0.2, 4, '#D95B38');
        ctx.fillStyle = '#FFF8EE';
        for (let i = 0; i < 4; i += 1) {
          ctx.fillRect(x + s * (0.14 + i * 0.2), y + s * 0.1, s * 0.09, s * 0.2);
        }
        // Should the bell pulse gold?
        const canServeNow = player?.heldItem?.kind === 'plate'
          && !player.heldItem.dirty
          && (() => {
            const m = matchPlateToRecipe(player.heldItem.contents);
            return m && state.orders.some((o) => o.recipeId === m.id);
          })();
        const pulse = canServeNow ? 1 + Math.sin(animTime * 10) * 0.14 : 1;
        ctx.save();
        ctx.translate(cx, cy + s * 0.1);
        ctx.scale(pulse, pulse);
        // Service bell dome
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.24, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = canServeNow ? '#FFE066' : '#E8B838';
        ctx.fill();
        ctx.strokeStyle = '#996D12';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // Bell base & button
        drawFillRoundRect(ctx, -s * 0.28, -2, s * 0.56, s * 0.1, 3, '#6D4B16');
        drawFillRoundRect(ctx, -s * 0.06, -s * 0.3, s * 0.12, s * 0.08, 2, '#FFF3B0');
        ctx.restore();
        break;
      }

      case 'return': {
        drawStationBase(x, y, s, '#C8B8A7', '#8F7E6C', '#B0A08E');
        drawFillRoundRect(ctx, x + s * 0.13, y + s * 0.14, s * 0.74, s * 0.58, 5, '#A99684');
        if (st.dirtyCount > 0) {
          const count = Math.min(st.dirtyCount, 3);
          for (let i = 0; i < count; i += 1) {
            drawPlateGraphic(cx, cy - i * 4, s * 0.68, { dirty: true, contents: [] });
          }
          drawBadge(x + s * 0.8, y + s * 0.2, st.dirtyCount, '#C83E37');
        } else if (s >= 42 && state.settings?.showLabels === false) {
          ctx.fillStyle = '#5D4F41';
          ctx.font = `700 ${Math.round(s * 0.15)}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('반납', cx, cy + s * 0.08);
        }
        break;
      }

      case 'sink': {
        drawStationBase(x, y, s, '#BFD4DF', '#7C9CAD', '#A4C0CE');
        // Stainless basin
        drawFillRoundRect(ctx, x + s * 0.14, y + s * 0.16, s * 0.72, s * 0.56, 7, '#75B4CE');
        drawStrokeRoundRect(ctx, x + s * 0.14, y + s * 0.16, s * 0.72, s * 0.56, 7, '#E6F4FA', 2);
        // Faucet
        drawFillRoundRect(ctx, cx - s * 0.06, y + s * 0.04, s * 0.12, s * 0.2, 3, '#DCE6EC');
        if (st.dirtyCount > 0) {
          drawPlateGraphic(cx, cy + s * 0.05, s * 0.62, { dirty: true, contents: [] });
          if (isWorking) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.beginPath();
            ctx.arc(cx - s * 0.12, cy - s * 0.04, s * 0.09, 0, Math.PI * 2);
            ctx.arc(cx + s * 0.14, cy + s * 0.04, s * 0.07, 0, Math.PI * 2);
            ctx.fill();
          }
          drawBadge(x + s * 0.8, y + s * 0.2, st.dirtyCount, '#2A87C4');
        } else if (s >= 42 && state.settings?.showLabels === false) {
          ctx.fillStyle = '#E8F7FC';
          ctx.font = `700 ${Math.round(s * 0.14)}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('싱크대', cx, cy + s * 0.09);
        }
        break;
      }

      case 'plates': {
        drawStationBase(x, y, s, '#D8B185', '#A57C52', '#BA9166');
        if (st.plateCount > 0) {
          const stack = Math.min(st.plateCount, 4);
          for (let i = 0; i < stack; i += 1) {
            drawPlateGraphic(cx, cy + 4 - i * 4, s * 0.72, { dirty: false, contents: [] });
          }
          drawBadge(x + s * 0.8, y + s * 0.2, st.plateCount, '#3B9A62');
        } else {
          ctx.strokeStyle = 'rgba(130, 88, 48, 0.45)';
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(cx, cy, s * 0.26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }

      case 'trash': {
        drawStationBase(x, y, s, '#5B595B', '#3A383A', '#4B494B');
        drawFillRoundRect(ctx, x + s * 0.18, y + s * 0.14, s * 0.64, s * 0.58, 8, '#2C2A2C');
        // Lid bar accent
        drawFillRoundRect(ctx, x + s * 0.34, y + s * 0.38, s * 0.32, s * 0.1, 3, '#C84E43');
        if (s >= 42 && state.settings?.showLabels === false) {
          ctx.fillStyle = '#DED9D5';
          ctx.font = `700 ${Math.round(s * 0.14)}px "Noto Sans KR", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('버리기', cx, y + s * 0.87);
        }
        break;
      }

      case 'extinguisher_rack': {
        drawStationBase(x, y, s, '#DDE4E9', '#9AA4AD', '#C83E37');
        drawFillRoundRect(ctx, x + s * 0.2, y + s * 0.18, s * 0.6, s * 0.5, 6, 'rgba(200, 62, 55, 0.18)');
        if (st.hasExtinguisher) {
          drawExtinguisherGraphic(cx, cy - s * 0.04, s * 0.78);
        } else {
          ctx.strokeStyle = 'rgba(200, 62, 55, 0.58)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(cx, cy - s * 0.02, s * 0.22, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }

      default:
        break;
    }

    // Draw item resting on station (counter, chopping, mixer, stove)
    if (st.item) {
      let iy = cy;
      if (isWorking && st.type === 'chopping') {
        iy += Math.sin(animTime * 28) * 2.5;
      }
      drawItem(cx, iy, s * 0.82, st.item);

      // Animated chopping knife when actively cutting
      if (isWorking && st.type === 'chopping') {
        const lift = Math.abs(Math.sin(animTime * 24)) * s * 0.16;
        ctx.save();
        ctx.translate(cx + s * 0.08, cy - s * 0.08 - lift);
        ctx.rotate(-0.35);
        drawFillRoundRect(ctx, -s * 0.26, -s * 0.05, s * 0.34, s * 0.11, 2, '#E6EDF2');
        drawFillRoundRect(ctx, s * 0.08, -s * 0.04, s * 0.16, s * 0.08, 2, '#3E2B22');
        ctx.restore();
      }
    }

    // Re-draw animated flames & extinguisher foam above burnt item on fire
    if (st.type === 'stove' && st.onFire) {
      const fl = Math.sin(animTime * 16 + st.col) * s * 0.035;
      ctx.fillStyle = 'rgba(255, 90, 31, 0.88)';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.24, cy + s * 0.08);
      ctx.quadraticCurveTo(cx - s * 0.2, cy - s * 0.28 + fl, cx, cy - s * 0.36 - fl);
      ctx.quadraticCurveTo(cx + s * 0.2, cy - s * 0.28 - fl, cx + s * 0.24, cy + s * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 102, 0.92)';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.09, cy + s * 0.06);
      ctx.quadraticCurveTo(cx, cy - s * 0.16 + fl, cx + s * 0.09, cy + s * 0.06);
      ctx.closePath();
      ctx.fill();

      const spraying = Object.values(state.players || {}).some(
        (p) => p?.heldItem?.kind === 'extinguisher' && p.workingStationKey === st.key && (p.holdingInteract || p.workPulse > 0.1),
      );
      if (spraying) {
        const puffR = s * (0.14 + Math.sin(animTime * 22) * 0.03);
        ctx.fillStyle = 'rgba(237, 249, 255, 0.88)';
        ctx.beginPath();
        ctx.arc(cx - s * 0.16, cy - s * 0.04, puffR * 0.9, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.16, cy - s * 0.08, puffR * 0.85, 0, Math.PI * 2);
        ctx.arc(cx, cy - s * 0.18, puffR, 0, Math.PI * 2);
        ctx.fill();
      }
      drawBadge(x + s * 0.8, y + s * 0.18, '🔥', '#FF4D1F', '#FFFFFF');
    }

    // Progress bars
    if (st.type === 'chopping' && st.progress > 0) {
      drawProgressBar(x + s * 0.12, y - 6, s * 0.76, 8, st.progress, '#4CA95F');
    } else if (st.type === 'mixer' && st.progress > 0) {
      drawProgressBar(x + s * 0.12, y - 6, s * 0.76, 8, st.progress, '#DE4B74');
    } else if (st.type === 'sink' && st.washProgress > 0) {
      drawProgressBar(x + s * 0.12, y - 6, s * 0.76, 8, st.washProgress, '#3A97D4');
    } else if (st.type === 'stove' && st.onFire) {
      if ((st.extinguishProgress || 0) > 0) {
        drawProgressBar(x + s * 0.1, y - 7, s * 0.8, 9, st.extinguishProgress, '#3A97D4');
      }
    } else if (st.type === 'stove' && st.item) {
      if (getCookResult(st.item)) {
        drawProgressBar(x + s * 0.1, y - 7, s * 0.8, 9, st.cookProgress, st.cookProgress > 0.72 ? '#F2A93B' : '#58BC68');
      } else if (isCookedOnStove(st.item)) {
        const urgent = st.burnProgress > 0.55;
        const barCol = urgent ? (Math.sin(animTime * 18) > 0 ? '#E63B32' : '#FF9642') : '#F2A93B';
        drawProgressBar(x + s * 0.1, y - 7, s * 0.8, 9, st.burnProgress, barCol);
        if (urgent) {
          drawBadge(cx, y - 19, '!', '#C83E37', '#FFFFFF');
        }
      }
    }

    // Crisp overhead label tag on every functional station (ingredient crates + appliances)
    if (state.settings?.showLabels !== false && st.type !== 'counter' && st.shortLabel && s >= 34) {
      const labelText = st.shortLabel;
      ctx.font = `800 ${Math.max(9, Math.min(12, Math.round(s * 0.17)))}px "Noto Sans KR", sans-serif`;
      const tw = ctx.measureText(labelText).width;
      const bw = Math.min(s + 14, tw + 10);
      const bh = Math.max(15, Math.round(s * 0.25));
      const bx = cx - bw / 2;
      const by = y + s - bh * 0.72;
      drawFillRoundRect(ctx, bx, by, bw, bh, 6, isTargeted ? 'rgba(217, 118, 22, 0.94)' : 'rgba(42, 29, 22, 0.82)');
      ctx.fillStyle = '#FFF9EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, cx, by + bh / 2 + 0.5);
    }

    // Target selection corner reticle
    if (isTargeted) {
      const pad = 2;
      const len = Math.max(8, s * 0.22);
      ctx.strokeStyle = '#FFD152';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      // Top-left
      ctx.moveTo(x + pad, y + pad + len);
      ctx.lineTo(x + pad, y + pad);
      ctx.lineTo(x + pad + len, y + pad);
      // Top-right
      ctx.moveTo(x + s - pad - len, y + pad);
      ctx.lineTo(x + s - pad, y + pad);
      ctx.lineTo(x + s - pad, y + pad + len);
      // Bottom-left
      ctx.moveTo(x + pad, y + s - pad - len);
      ctx.lineTo(x + pad, y + s - pad);
      ctx.lineTo(x + pad + len, y + s - pad);
      // Bottom-right
      ctx.moveTo(x + s - pad - len, y + s - pad);
      ctx.lineTo(x + s - pad, y + s - pad);
      ctx.lineTo(x + s - pad, y + s - pad - len);
      ctx.stroke();
    }
  }

  function drawWallTile(col, row) {
    const s = tileSize;
    const x = originX + col * s;
    const y = originY + row * s;
    drawFillRoundRect(ctx, x, y, s + 0.5, s + 0.5, 4, '#6E503B');
    drawFillRoundRect(ctx, x + 2, y + 2, s - 4, s - Math.max(8, s * 0.18), 4, '#8A674D');
  }

  function drawPlayer(player, showName = false, isLocal = false) {
    const s = tileSize;
    const chefColor = player.color || '#D95B38';
    const px = originX + player.x * s;
    const py = originY + player.y * s;
    const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * s * 0.08 : Math.sin(animTime * 2.5) * 1.2;
    const ang = Math.atan2(player.facingY, player.facingX);

    // Ground shadow
    ctx.beginPath();
    ctx.ellipse(px, py + s * 0.22, s * 0.3, s * 0.14, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46, 33, 27, 0.24)';
    ctx.fill();

    // Multiplayer per-chef ground ring (highlights local player cleanly)
    if (showName) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py + s * 0.04, s * (isLocal ? 0.39 : 0.34), 0, Math.PI * 2);
      if (isLocal) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = chefColor;
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = chefColor;
      ctx.lineWidth = isLocal ? 3.2 : 2.2;
      ctx.stroke();
      ctx.restore();
    }

    // Dash motion afterimage trail
    if (player.dashTimer > 0) {
      ctx.save();
      for (let i = 1; i <= 2; i += 1) {
        const tx = px - player.dashDirX * s * 0.28 * i;
        const ty = py - player.dashDirY * s * 0.28 * i;
        ctx.fillStyle = `rgba(94, 212, 248, ${0.38 - i * 0.12})`;
        ctx.beginPath();
        ctx.arc(tx, ty, s * (0.28 - i * 0.04), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Speed buff pulsing aura ring beneath feet
    if (player.speedBuffTimer > 0) {
      const pulse = 0.85 + Math.sin(animTime * 14) * 0.16;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py + s * 0.04, s * 0.42 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(45, 168, 224, 0.85)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py + s * 0.04, s * 0.36 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 214, 88, 0.78)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    const isStunned = (player.stunTimer || 0) > 0;

    ctx.save();
    ctx.translate(px, py - bob);
    if (isStunned) {
      ctx.rotate(Math.sin(animTime * 24) * 0.18);
    }

    // Subtle facing arrow ring beneath body
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(255, 209, 82, 0.9)';
    ctx.beginPath();
    ctx.moveTo(s * 0.42, 0);
    ctx.lineTo(s * 0.27, -s * 0.12);
    ctx.lineTo(s * 0.27, s * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Chef shoulders / apron torso
    ctx.beginPath();
    ctx.arc(0, s * 0.02, s * 0.29, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = chefColor;
    ctx.stroke();

    // Warm neckerchief accent
    ctx.beginPath();
    ctx.arc(0, s * 0.02, s * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = chefColor;
    ctx.fill();

    // Head
    ctx.beginPath();
    ctx.arc(0, -s * 0.02, s * 0.19, 0, Math.PI * 2);
    ctx.fillStyle = '#F6CBA5';
    ctx.fill();

    // Eyes looking in facing direction
    const ex = Math.cos(ang) * s * 0.08;
    const ey = Math.sin(ang) * s * 0.08;
    const perpX = -Math.sin(ang) * s * 0.065;
    const perpY = Math.cos(ang) * s * 0.065;
    ctx.fillStyle = '#2E211B';
    ctx.beginPath();
    ctx.arc(ex + perpX, ey + perpY - s * 0.02, Math.max(1.8, s * 0.032), 0, Math.PI * 2);
    ctx.arc(ex - perpX, ey - perpY - s * 0.02, Math.max(1.8, s * 0.032), 0, Math.PI * 2);
    ctx.fill();

    // White pleated chef hat (toque)
    const hx = -Math.cos(ang) * s * 0.04;
    const hy = -s * 0.18;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#DDD2C5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx - s * 0.11, hy, s * 0.13, 0, Math.PI * 2);
    ctx.arc(hx + s * 0.11, hy, s * 0.13, 0, Math.PI * 2);
    ctx.arc(hx, hy - s * 0.06, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Colored chef hat band for quick top-down team identification
    drawFillRoundRect(ctx, hx - s * 0.16, hy + s * 0.04, s * 0.32, s * 0.075, s * 0.035, chefColor);

    ctx.restore();

    // Orbiting dizzy stars + emoji above stunned chef
    if (isStunned) {
      const cy = py - bob - s * 0.34;
      const rx = s * 0.28;
      const ry = s * 0.095;
      for (let i = 0; i < 3; i += 1) {
        const orbit = animTime * 7.5 + (Math.PI * 2 * i) / 3;
        const sx = px + Math.cos(orbit) * rx;
        const sy = cy + Math.sin(orbit) * ry;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3, s * 0.068), 0, Math.PI * 2);
        ctx.fillStyle = '#FFD54A';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#B56E0C';
        ctx.stroke();
      }
      ctx.font = `${Math.max(14, Math.round(s * 0.3))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💫', px, py - bob - (showName ? s * 0.72 : s * 0.52));
    }

    // Held item floating cleanly in front of chef
    if (player.heldItem) {
      const ix = px + Math.cos(ang) * s * 0.42;
      const iy = py - bob + Math.sin(ang) * s * 0.34 - s * 0.06;
      drawItem(ix, iy, s * 0.66, player.heldItem);
    }

    // Nickname badge in cooperative multiplayer mode
    if (showName && player.name) {
      const label = isLocal ? `★ ${player.name}` : player.name;
      const ny = py - bob - s * 0.48;
      ctx.font = `700 ${Math.max(10, Math.round(s * 0.2))}px "Noto Sans KR", sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 16;
      const bh = Math.max(16, s * 0.28);
      drawFillRoundRect(ctx, px - bw / 2, ny - bh / 2, bw, bh, bh / 2, 'rgba(46, 33, 27, 0.86)');
      drawStrokeRoundRect(ctx, px - bw / 2, ny - bh / 2, bw, bh, bh / 2, chefColor, isLocal ? 2.2 : 1.4);
      ctx.fillStyle = chefColor;
      ctx.beginPath();
      ctx.arc(px - bw / 2 + 7, ny, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF8EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + 3, ny + 0.5);
    }
  }

  function updateEffects(state, dt) {
    // Ambient steam/smoke rising from active stoves & speed-buff trail
    steamTimer -= dt;
    if (steamTimer <= 0 && state.phase === 'playing') {
      steamTimer = 0.22;
      for (const st of Object.values(state.stations)) {
        if (st.type !== 'stove' || !st.item) continue;
        const burning = isCookedOnStove(st.item) && st.burnProgress > 0.35;
        const burnt = st.item.state === 'burnt';
        if (getCookResult(st.item) || burning || burnt) {
          spawnParticle(
            st.col + 0.5 + (Math.random() - 0.5) * 0.25,
            st.row + 0.3,
            (Math.random() - 0.5) * 0.25,
            -0.65 - Math.random() * 0.4,
            burnt ? 0.11 : burning ? 0.095 : 0.075,
            burnt ? '#3E3632' : burning ? '#75665F' : 'rgba(255,255,255,0.85)',
            0.55,
            -0.25,
          );
        }
      }
      for (const pl of Object.values(state.players)) {
        if (pl.speedBuffTimer > 0 && pl.moving) {
          spawnParticle(
            pl.x + (Math.random() - 0.5) * 0.28,
            pl.y + 0.12 + (Math.random() - 0.5) * 0.18,
            -pl.facingX * 0.45,
            -pl.facingY * 0.45 - 0.2,
            0.06,
            Math.random() > 0.5 ? '#54C5F8' : '#FFD65A',
            0.34,
            0,
          );
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = shockwaves.length - 1; i >= 0; i -= 1) {
      shockwaves[i].life -= dt;
      if (shockwaves[i].life <= 0) {
        shockwaves.splice(i, 1);
      }
    }

    for (let i = popups.length - 1; i >= 0; i -= 1) {
      const pop = popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        popups.splice(i, 1);
        continue;
      }
      pop.y -= dt * (pop.comic ? 0.42 : 0.68);
    }
  }

  function drawEffects() {
    // Expanding shockwave rings (drawn behind particles)
    for (const sw of shockwaves) {
      const prog = 1 - Math.max(0, sw.life / sw.maxLife);
      const radius = tileSize * (0.28 + prog * 1.15);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 0.9 * (1 - prog));
      ctx.strokeStyle = '#FFD152';
      ctx.lineWidth = Math.max(2, (1 - prog) * 7);
      ctx.beginPath();
      ctx.arc(originX + sw.x * tileSize, originY + sw.y * tileSize, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(originX + p.x * tileSize, originY + p.y * tileSize, p.size * tileSize, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.max(13, Math.round(tileSize * 0.26));
    const comicFontSize = Math.max(18, Math.round(tileSize * 0.38));
    for (const pop of popups) {
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      const px = originX + pop.x * tileSize;
      const py = originY + pop.y * tileSize;
      ctx.globalAlpha = alpha;
      if (pop.comic) {
        const age = pop.maxLife - pop.life;
        const bounce = age < 0.14 ? 0.72 + (age / 0.14) * 0.52 : Math.max(1.0, 1.24 - (age - 0.14) * 1.2);
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(bounce, bounce);
        ctx.font = `700 ${comicFontSize}px "Jua", "Noto Sans KR", sans-serif`;
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#8F1E0A';
        ctx.strokeText(pop.text, 0, 2.5);
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = '#FFF5B8';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      } else {
        ctx.font = `700 ${fontSize}px "Jua", "Noto Sans KR", sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#FFF9F0';
        ctx.strokeText(pop.text, px, py);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, px, py);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWaitingCustomers(state) {
    if (state.phase !== 'playing' || !Array.isArray(state.orders) || state.orders.length === 0) return;
    const s = tileSize;
    const slots = [3.1, 4.4, 5.7];
    const maxSlots = Math.min(state.orders.length, slots.length);
    for (let i = 0; i < maxSlots; i += 1) {
      const ord = state.orders[i];
      const stage = ord.impatienceStage || 0;
      const speed = stage === 2 ? 18 : stage === 1 ? 10 : 3.2;
      const hop = Math.abs(Math.sin(animTime * speed + i * 1.4)) * s * (stage === 2 ? 0.14 : stage === 1 ? 0.07 : 0.02);
      const shake = stage === 2 ? Math.sin(animTime * 34 + i) * s * 0.05 : 0;
      const cx = Math.min(viewW - s * 0.45, originX + (state.width + 0.55) * s) + shake;
      const cy = originY + slots[i] * s - hop;

      // Shadow
      ctx.beginPath();
      ctx.ellipse(cx, originY + slots[i] * s + s * 0.22, s * 0.24, s * 0.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(46, 33, 27, 0.22)';
      ctx.fill();

      // Shirt body
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.05, s * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = ord.customer?.shirtColor || '#4E82C4';
      ctx.fill();

      // Head
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.1, s * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#F6CBA5';
      ctx.fill();

      // Mood bubble
      const mood = stage === 2 ? '😡💢' : stage === 1 ? '😟💦' : '😊';
      const bw = Math.max(26, s * 0.62);
      const bh = Math.max(18, s * 0.34);
      const bx = cx - bw / 2;
      const by = cy - s * 0.58;
      drawFillRoundRect(
        ctx,
        bx,
        by,
        bw,
        bh,
        bh / 2,
        stage === 2 ? '#FCE4E2' : stage === 1 ? '#FFF4D8' : '#FFFFFF',
      );
      drawStrokeRoundRect(
        ctx,
        bx,
        by,
        bw,
        bh,
        bh / 2,
        stage === 2 ? '#C83E37' : stage === 1 ? '#D6851C' : 'rgba(94,65,45,0.28)',
        1.5,
      );
      ctx.font = `${Math.max(10, Math.round(s * 0.21))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mood, cx, by + bh / 2 + 1);
    }
  }

  function render(state, dt = 0.016) {
    if (state.phase !== lastRenderPhase) {
      if (state.phase === 'title' || (lastRenderPhase !== 'playing' && state.phase === 'playing')) {
        clearTransientEffects();
      }
      lastRenderPhase = state.phase;
    }
    animTime += dt;
    updateEffects(state, dt);

    for (let i = visualThrows.length - 1; i >= 0; i -= 1) {
      visualThrows[i].elapsed += dt;
      if (visualThrows[i].elapsed >= visualThrows[i].duration) {
        visualThrows.splice(i, 1);
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 1. Cached static floor & backdrop
    ctx.drawImage(bgCanvas, 0, 0, viewW, viewH);

    // 2. Walls
    for (let row = 0; row < state.height; row += 1) {
      for (let col = 0; col < state.width; col += 1) {
        if (state.grid[row][col].type === 'wall') {
          drawWallTile(col, row);
        }
      }
    }

    // 3. Stations in row order for clean 2.5D overlap
    const primaryPlayer = state.players[state.localPlayerId] || state.players.p1 || Object.values(state.players)[0];
    const stationList = Object.values(state.stations).sort((a, b) => a.row - b.row || a.col - b.col);
    for (const st of stationList) {
      drawStation(st, state, primaryPlayer);
    }

    // 3.25. Floor-landed thrown items
    if (Array.isArray(state.floorItems) && state.floorItems.length > 0) {
      for (let i = 0; i < state.floorItems.length; i += 1) {
        const fi = state.floorItems[i];
        if (!fi?.item) continue;
        const px = originX + fi.x * tileSize;
        const py = originY + fi.y * tileSize;
        const bob = Math.sin(animTime * 4 + i) * 2.5;
        ctx.fillStyle = 'rgba(46, 196, 182, 0.22)';
        ctx.beginPath();
        ctx.arc(px, py + 2, tileSize * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(43, 29, 20, 0.28)';
        ctx.beginPath();
        ctx.ellipse(px, py + 5, tileSize * 0.2, tileSize * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        drawItem(px, py - bob, tileSize * 0.64, fi.item);
      }
    }

    // 3.5. Waiting customers outside the serving window
    drawWaitingCustomers(state);

    // 4. Chefs sorted by vertical position
    const players = Object.values(state.players).sort((a, b) => a.y - b.y);
    const showNames = players.length > 1;
    for (const pl of players) {
      drawPlayer(pl, showNames, pl.id === state.localPlayerId);
    }

    // 4.5. In-flight thrown items along parabolic arc
    const activeThrows = Array.isArray(state.thrownItems) && state.thrownItems.length > 0
      ? state.thrownItems
      : visualThrows;
    for (let i = 0; i < activeThrows.length; i += 1) {
      const th = activeThrows[i];
      if (!th?.item) continue;
      const t = Math.min(1, Math.max(0, (th.elapsed || 0) / Math.max(0.05, th.duration || 0.3)));
      const lx = th.fromX + (th.toX - th.fromX) * t;
      const ly = th.fromY + (th.toY - th.fromY) * t;
      const arc = Math.sin(Math.PI * t);
      const sx = originX + lx * tileSize;
      const sy = originY + ly * tileSize;
      const lift = arc * (th.arcHeight || 0.85) * tileSize * 0.85;
      ctx.fillStyle = 'rgba(43, 29, 20, 0.26)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 4, tileSize * (0.22 - arc * 0.06), tileSize * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      drawItem(sx, sy - lift, tileSize * 0.72, th.item);
    }

    // 5. Particles & floating popups
    drawEffects();

    // 6. Subtle warm rush-time edge vignette
    if (state.isRushTime && state.phase === 'playing') {
      const pulse = 0.22 + Math.sin(animTime * 6) * 0.09;
      ctx.strokeStyle = `rgba(217, 72, 43, ${pulse})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, viewW - 14, viewH - 14);
    }
  }

  function destroy() {
    particles.length = 0;
    popups.length = 0;
    shockwaves.length = 0;
    visualThrows.length = 0;
  }

  resize();

  return {
    resize,
    pushEffect,
    render,
    destroy,
  };
}
