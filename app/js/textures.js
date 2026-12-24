// Zero-Asset Procedural Offscreen Canvas Texture, Portrait, Bloom, and Vignette Generator
// Generates all visual assets once at startup (ZERO external PNG/image files)

import { CANVAS_H, CANVAS_W, TILE_SIZE } from './config.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// 4 Deep Obsidian Floor Tile Variants (#0B0F1A / #111827) with micro-carbon weave, bevel seams, corner pins
function generateFloorVariants() {
  const variants = [];
  for (let v = 0; v < 4; v++) {
    const c = makeCanvas(TILE_SIZE, TILE_SIZE);
    const ctx = c.getContext('2d');

    // Deep obsidian gradient base
    const grad = ctx.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
    grad.addColorStop(0, v % 2 === 0 ? '#0B0F1A' : '#0D1322');
    grad.addColorStop(1, '#111827');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

    // Micro-carbon diagonal weave
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    for (let i = -TILE_SIZE; i < TILE_SIZE * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + TILE_SIZE, TILE_SIZE);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    for (let i = -TILE_SIZE; i < TILE_SIZE * 2; i += 12) {
      ctx.beginPath();
      ctx.moveTo(i + TILE_SIZE, 0);
      ctx.lineTo(i, TILE_SIZE);
      ctx.stroke();
    }

    // Variant-specific architectural micro-details
    if (v === 1) {
      // Micro ventilation slats
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      for (let y = 16; y <= 30; y += 5) {
        ctx.fillRect(14, y, 20, 2);
      }
      ctx.fillStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.fillRect(14, 15, 20, 1);
    } else if (v === 2) {
      // Recessed access panel seam
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.7)';
      ctx.strokeRect(10.5, 10.5, 27, 27);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.fillRect(12, 12, 5, 2);
    } else if (v === 3) {
      // Subtle geometric deck accent
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(16, 16);
      ctx.lineTo(32, 16);
      ctx.lineTo(40, 24);
      ctx.stroke();
    }

    // Recessed bevel outer seam
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, TILE_SIZE - 1.5, TILE_SIZE - 1.5);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1.5, TILE_SIZE - 1.5);
    ctx.lineTo(1.5, 1.5);
    ctx.lineTo(TILE_SIZE - 1.5, 1.5);
    ctx.stroke();

    // 4 Corner metallic pins
    const pins = [
      [5, 5],
      [TILE_SIZE - 5, 5],
      [5, TILE_SIZE - 5],
      [TILE_SIZE - 5, TILE_SIZE - 5],
    ];
    for (const [px, py] of pins) {
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(px, py, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(px - 0.6, py - 0.6, 1, 1);
    }

    variants.push(c);
  }
  return variants;
}

// 2.5D Brushed Titanium Wall Tiles (#1E293B top + brushed lines + rivets + #0F172A south facade + #38BDF8 cyan edge)
function generateWallTile(hasSouthFloor) {
  const c = makeCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = c.getContext('2d');
  const topH = hasSouthFloor ? 34 : TILE_SIZE;

  // Brushed titanium top plate
  const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
  topGrad.addColorStop(0, '#243247');
  topGrad.addColorStop(0.5, '#1E293B');
  topGrad.addColorStop(1, '#172030');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, TILE_SIZE, topH);

  // Brushed horizontal metal micro-lines
  for (let y = 2; y < topH - 2; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(2, 6, 23, 0.14)';
    ctx.fillRect(2, y, TILE_SIZE - 4, 1);
  }

  // Chamfer border on top plate
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(1.5, 1.5, TILE_SIZE - 3, topH - 3);

  // Corner titanium rivets
  const rivets = [
    [6, 6],
    [TILE_SIZE - 6, 6],
    [6, topH - 6],
    [TILE_SIZE - 6, topH - 6],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(rx, ry, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.arc(rx - 0.5, ry - 0.5, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  if (hasSouthFloor) {
    // Darker 2.5D south facade (#0F172A)
    const faceGrad = ctx.createLinearGradient(0, topH, 0, TILE_SIZE);
    faceGrad.addColorStop(0, '#0F172A');
    faceGrad.addColorStop(1, '#070B14');
    ctx.fillStyle = faceGrad;
    ctx.fillRect(0, topH, TILE_SIZE, TILE_SIZE - topH);

    // Subtle vertical titanium armor ribs on south facade
    ctx.fillStyle = 'rgba(51, 65, 85, 0.25)';
    for (let x = 8; x < TILE_SIZE; x += 10) {
      ctx.fillRect(x, topH + 3, 2, TILE_SIZE - topH - 5);
    }

    // Glowing #38BDF8 cyan edge trim separating top lip from south face
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, topH - 1, TILE_SIZE, 2);
    const glow = ctx.createLinearGradient(0, topH, 0, topH + 7);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, topH + 1, TILE_SIZE, 6);
  }

  return c;
}

// Pre-rendered Radial Additive Neon Bloom Sprites
function generateBloom(hexColor, size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 1, r, r, r);
  g.addColorStop(0, hexColor);
  g.addColorStop(0.28, hexColor + 'AA');
  g.addColorStop(0.62, hexColor + '33');
  g.addColorStop(1, hexColor + '00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

// Soft Vignette Overlay (1280x720)
function generateVignette() {
  const c = makeCanvas(CANVAS_W, CANVAS_H);
  const ctx = c.getContext('2d');
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const g = ctx.createRadialGradient(cx, cy, CANVAS_H * 0.38, cx, cy, CANVAS_W * 0.65);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.72, 'rgba(4, 7, 15, 0.25)');
  g.addColorStop(1, 'rgba(2, 4, 10, 0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  return c;
}

// 84x84 Procedural Holographic Character Portraits (VEX, MIRA, CHRONO)
function generatePortrait(character) {
  const size = 84;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');

  const palettes = {
    VEX: { primary: '#F97316', secondary: '#FACC15', bgA: '#1F130B', bgB: '#0B0F1A', visor: '#FFEDD5' },
    MIRA: { primary: '#EC4899', secondary: '#38BDF8', bgA: '#1D0F1E', bgB: '#0B0F1A', visor: '#38BDF8' },
    CHRONO: { primary: '#00F5FF', secondary: '#A855F7', bgA: '#081B26', bgB: '#0B0F1A', visor: '#00F5FF' },
  };
  const pal = palettes[character] || palettes.CHRONO;

  // Holographic base gradient
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, pal.bgA);
  bg.addColorStop(1, pal.bgB);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle hex grid lines behind portrait
  ctx.strokeStyle = pal.primary + '22';
  ctx.lineWidth = 1;
  for (let y = 10; y < size; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let x = 14; x < size; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  // Rim aura behind silhouette
  const aura = ctx.createRadialGradient(42, 36, 4, 42, 36, 36);
  aura.addColorStop(0, pal.primary + '55');
  aura.addColorStop(1, pal.primary + '00');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, size, size);

  // Shoulders & cyber collar
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(10, 84);
  ctx.lineTo(18, 60);
  ctx.lineTo(32, 54);
  ctx.lineTo(52, 54);
  ctx.lineTo(66, 60);
  ctx.lineTo(74, 84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // High collar lapel detail
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(24, 57);
  ctx.lineTo(42, 71);
  ctx.lineTo(60, 57);
  ctx.lineTo(52, 53);
  ctx.lineTo(32, 53);
  ctx.closePath();
  ctx.fill();

  // Neck
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(36, 47, 12, 11);

  if (character === 'VEX') {
    // Slick cyber-broker silhouette: angular jaw, swept hair, asymmetric amber data monocle-visor, smirk
    ctx.fillStyle = '#2A1D18';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(27, 24);
    ctx.lineTo(57, 24);
    ctx.lineTo(55, 42);
    ctx.lineTo(42, 52);
    ctx.lineTo(29, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Swept hair silhouette
    ctx.fillStyle = '#0B0F1A';
    ctx.beginPath();
    ctx.moveTo(25, 29);
    ctx.lineTo(29, 14);
    ctx.lineTo(51, 13);
    ctx.lineTo(60, 22);
    ctx.lineTo(56, 27);
    ctx.lineTo(35, 22);
    ctx.closePath();
    ctx.fill();

    // Asymmetric amber data lens over left eye
    ctx.fillStyle = pal.primary;
    ctx.fillRect(42, 29, 16, 7);
    ctx.fillStyle = pal.visor;
    ctx.fillRect(45, 31, 10, 2.5);
    // Right sharp eye
    ctx.fillStyle = pal.secondary;
    ctx.fillRect(32, 31, 6, 2.5);
    // Confident smirk
    ctx.strokeStyle = pal.secondary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(37, 44);
    ctx.quadraticCurveTo(44, 45, 49, 41.5);
    ctx.stroke();
  } else if (character === 'MIRA') {
    // Inside security officer: sharp bob haircut, tactical comms headset, focused dual cyan optics, security chevron
    ctx.fillStyle = '#231926';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(28, 23);
    ctx.lineTo(56, 23);
    ctx.lineTo(54, 42);
    ctx.lineTo(42, 51);
    ctx.lineTo(30, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sleek bob hair framing jaw
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(24, 44);
    ctx.lineTo(25, 19);
    ctx.lineTo(42, 13);
    ctx.lineTo(59, 19);
    ctx.lineTo(60, 44);
    ctx.lineTo(54, 40);
    ctx.lineTo(53, 24);
    ctx.lineTo(31, 24);
    ctx.lineTo(30, 40);
    ctx.closePath();
    ctx.fill();

    // Tactical headset boom & earpiece
    ctx.strokeStyle = pal.secondary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(57, 34, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(55, 37);
    ctx.lineTo(46, 44);
    ctx.stroke();

    // Stern focused eyes
    ctx.fillStyle = pal.secondary;
    ctx.fillRect(32, 31, 7, 2.5);
    ctx.fillRect(45, 31, 7, 2.5);

    // Security chevron badge on collar
    ctx.strokeStyle = pal.secondary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 73);
    ctx.lineTo(42, 68);
    ctx.lineTo(48, 73);
    ctx.stroke();
  } else {
    // CHRONO: sleek tactical cyber-noir operative helmet with electric cyan wraparound visor
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(26, 26);
    ctx.quadraticCurveTo(42, 11, 58, 26);
    ctx.lineTo(56, 45);
    ctx.lineTo(42, 53);
    ctx.lineTo(28, 45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing electric cyan wraparound visor
    ctx.fillStyle = '#00F5FF';
    ctx.beginPath();
    ctx.moveTo(27, 30);
    ctx.lineTo(42, 34);
    ctx.lineTo(57, 30);
    ctx.lineTo(55, 37);
    ctx.lineTo(42, 40);
    ctx.lineTo(29, 37);
    ctx.closePath();
    ctx.fill();

    // Specular visor highlight
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(32, 32, 8, 1.8);
    ctx.fillRect(46, 32, 6, 1.8);
  }

  // Holographic horizontal scanlines across portrait
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }

  // Outer glowing targeting frame & corner brackets
  ctx.strokeStyle = pal.primary + '88';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 2.5;
  const b = 10;
  // TL
  ctx.beginPath(); ctx.moveTo(2, b); ctx.lineTo(2, 2); ctx.lineTo(b, 2); ctx.stroke();
  // TR
  ctx.beginPath(); ctx.moveTo(size - b, 2); ctx.lineTo(size - 2, 2); ctx.lineTo(size - 2, b); ctx.stroke();
  // BL
  ctx.beginPath(); ctx.moveTo(2, size - b); ctx.lineTo(2, size - 2); ctx.lineTo(b, size - 2); ctx.stroke();
  // BR
  ctx.beginPath(); ctx.moveTo(size - b, size - 2); ctx.lineTo(size - 2, size - 2); ctx.lineTo(size - 2, size - b); ctx.stroke();

  return c;
}

export function createTextureAtlas() {
  return {
    floors: generateFloorVariants(),
    wallPlain: generateWallTile(false),
    wallSouth: generateWallTile(true),
    vignette: generateVignette(),
    portraits: {
      VEX: generatePortrait('VEX'),
      MIRA: generatePortrait('MIRA'),
      CHRONO: generatePortrait('CHRONO'),
    },
    blooms: {
      cyan: generateBloom('#00F5FF', 128),
      violet: generateBloom('#A855F7', 128),
      magenta: generateBloom('#EC4899', 128),
      amber: generateBloom('#F97316', 128),
      emerald: generateBloom('#22C55E', 128),
      gold: generateBloom('#FFD166', 128),
      crimson: generateBloom('#FF2E63', 128),
      mint: generateBloom('#10B981', 128),
      rose: generateBloom('#F472B6', 128),
      blue: generateBloom('#38BDF8', 128),
    },
  };
}
