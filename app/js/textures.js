// Zero-Asset Procedural Offscreen Canvas Texture, Luminous Floor Baker, Portrait, Bloom & Vignette Generator
// Pre-bakes glowing Cyber-Sapphire floors, zone spotlights, and 2.5D cyan-trimmed titanium walls for 1-blit 60 FPS!

import { ARENA_H, ARENA_W, CANVAS_H, CANVAS_W, GRID_COLS, GRID_ROWS, TILE_SIZE } from './config.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// 4 Luminous Midnight-Sapphire Obsidian Floor Tile Variants
function generateFloorVariants() {
  const variants = [];
  for (let v = 0; v < 4; v++) {
    const c = makeCanvas(TILE_SIZE, TILE_SIZE);
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
    grad.addColorStop(0, v % 2 === 0 ? '#131E36' : '#16223C');
    grad.addColorStop(1, '#1A2846');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

    // Glowing micro-carbon diagonal weave
    ctx.strokeStyle = 'rgba(148, 196, 255, 0.065)';
    ctx.lineWidth = 1;
    for (let i = -TILE_SIZE; i < TILE_SIZE * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + TILE_SIZE, TILE_SIZE);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(10, 18, 36, 0.30)';
    for (let i = -TILE_SIZE; i < TILE_SIZE * 2; i += 12) {
      ctx.beginPath();
      ctx.moveTo(i + TILE_SIZE, 0);
      ctx.lineTo(i, TILE_SIZE);
      ctx.stroke();
    }

    if (v === 1) {
      ctx.fillStyle = 'rgba(9, 15, 30, 0.62)';
      for (let y = 16; y <= 30; y += 5) ctx.fillRect(14, y, 20, 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.fillRect(14, 15, 20, 1);
    } else if (v === 2) {
      ctx.strokeStyle = 'rgba(52, 78, 122, 0.72)';
      ctx.strokeRect(10.5, 10.5, 27, 27);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(12, 12, 6, 2);
    } else if (v === 3) {
      ctx.strokeStyle = 'rgba(66, 98, 150, 0.45)';
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.lineTo(16, 16);
      ctx.lineTo(32, 16);
      ctx.lineTo(40, 24);
      ctx.stroke();
    }

    // Crisp luminous bevel seams
    ctx.strokeStyle = 'rgba(8, 14, 28, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, TILE_SIZE - 1.5, TILE_SIZE - 1.5);

    ctx.strokeStyle = 'rgba(120, 178, 255, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1.5, TILE_SIZE - 1.5);
    ctx.lineTo(1.5, 1.5);
    ctx.lineTo(TILE_SIZE - 1.5, 1.5);
    ctx.stroke();

    // 4 Corner steel pins
    for (const [px, py] of [[5, 5], [TILE_SIZE - 5, 5], [5, TILE_SIZE - 5], [TILE_SIZE - 5, TILE_SIZE - 5]]) {
      ctx.fillStyle = '#2B3E5E';
      ctx.beginPath();
      ctx.arc(px, py, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(165, 212, 255, 0.52)';
      ctx.fillRect(px - 0.6, py - 0.6, 1.1, 1.1);
    }

    variants.push(c);
  }
  return variants;
}

// High-Contrast Luminous 2.5D Brushed Titanium Wall Tiles
function generateWallTile(hasSouthFloor) {
  const c = makeCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = c.getContext('2d');
  const topH = hasSouthFloor ? 34 : TILE_SIZE;

  const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
  topGrad.addColorStop(0, '#364A6B');
  topGrad.addColorStop(0.5, '#2A3C58');
  topGrad.addColorStop(1, '#202E47');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, TILE_SIZE, topH);

  for (let y = 2; y < topH - 2; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255, 255, 255, 0.055)' : 'rgba(6, 12, 26, 0.16)';
    ctx.fillRect(2, y, TILE_SIZE - 4, 1);
  }

  ctx.strokeStyle = 'rgba(148, 192, 240, 0.26)';
  ctx.lineWidth = 1;
  ctx.strokeRect(1.5, 1.5, TILE_SIZE - 3, topH - 3);

  for (const [rx, ry] of [[6, 6], [TILE_SIZE - 6, 6], [6, topH - 6], [TILE_SIZE - 6, topH - 6]]) {
    ctx.fillStyle = '#132036';
    ctx.beginPath();
    ctx.arc(rx, ry, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94B8E0';
    ctx.beginPath();
    ctx.arc(rx - 0.5, ry - 0.5, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  if (hasSouthFloor) {
    const faceGrad = ctx.createLinearGradient(0, topH, 0, TILE_SIZE);
    faceGrad.addColorStop(0, '#162440');
    faceGrad.addColorStop(1, '#0C1528');
    ctx.fillStyle = faceGrad;
    ctx.fillRect(0, topH, TILE_SIZE, TILE_SIZE - topH);

    ctx.fillStyle = 'rgba(72, 108, 158, 0.32)';
    for (let x = 8; x < TILE_SIZE; x += 10) {
      ctx.fillRect(x, topH + 3, 2, TILE_SIZE - topH - 5);
    }

    // Bright Electric Cyan neon rim + soft underglow
    ctx.fillStyle = '#40E0FF';
    ctx.fillRect(0, topH - 1, TILE_SIZE, 2);
    const glow = ctx.createLinearGradient(0, topH, 0, topH + 9);
    glow.addColorStop(0, 'rgba(64, 224, 255, 0.48)');
    glow.addColorStop(1, 'rgba(64, 224, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, topH + 1, TILE_SIZE, 8);
  }

  return c;
}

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

// Luminous Cyber-Indigo Backdrop Glow (1280x720) — 1 blit/frame!
function generateBackdropGlow() {
  const c = makeCanvas(CANVAS_W, CANVAS_H);
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, '#0B1429');
  bg.addColorStop(0.5, '#111E3C');
  bg.addColorStop(1, '#0B1429');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pools = [
    ['rgba(0, 210, 255, 0.14)', 180, 180, 320],
    ['rgba(124, 92, 255, 0.13)', 640, 360, 420],
    ['rgba(16, 210, 150, 0.12)', 1120, 180, 280],
    ['rgba(255, 198, 92, 0.11)', 1080, 560, 290],
  ];
  for (const [col, x, y, r] of pools) {
    const g = ctx.createRadialGradient(x, y, 8, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  return c;
}

// Lighter Cinematic Vignette so arena glows clearly
function generateVignette() {
  const c = makeCanvas(CANVAS_W, CANVAS_H);
  const ctx = c.getContext('2d');
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const g = ctx.createRadialGradient(cx, cy, CANVAS_H * 0.46, cx, cy, CANVAS_W * 0.68);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.75, 'rgba(5, 10, 24, 0.16)');
  g.addColorStop(1, 'rgba(4, 8, 18, 0.45)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  return c;
}

function generatePortrait(character) {
  const size = 84;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');

  const palettes = {
    VEX: { primary: '#F97316', secondary: '#FACC15', bgA: '#27170E', bgB: '#0E172A', visor: '#FFEDD5' },
    MIRA: { primary: '#EC4899', secondary: '#38BDF8', bgA: '#26142A', bgB: '#0E172A', visor: '#38BDF8' },
    CHRONO: { primary: '#00F5FF', secondary: '#A855F7', bgA: '#0B2436', bgB: '#0E172A', visor: '#00F5FF' },
  };
  const pal = palettes[character] || palettes.CHRONO;

  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, pal.bgA);
  bg.addColorStop(1, pal.bgB);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = pal.primary + '28';
  ctx.lineWidth = 1;
  for (let y = 10; y < size; y += 14) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
  }
  for (let x = 14; x < size; x += 18) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
  }

  const aura = ctx.createRadialGradient(42, 36, 4, 42, 36, 36);
  aura.addColorStop(0, pal.primary + '66');
  aura.addColorStop(1, pal.primary + '00');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#13203A';
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(10, 84); ctx.lineTo(18, 60); ctx.lineTo(32, 54);
  ctx.lineTo(52, 54); ctx.lineTo(66, 60); ctx.lineTo(74, 84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#223352';
  ctx.beginPath();
  ctx.moveTo(24, 57); ctx.lineTo(42, 71); ctx.lineTo(60, 57); ctx.lineTo(52, 53); ctx.lineTo(32, 53);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#223352';
  ctx.fillRect(36, 47, 12, 11);

  if (character === 'VEX') {
    ctx.fillStyle = '#30221C';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(27, 24); ctx.lineTo(57, 24); ctx.lineTo(55, 42); ctx.lineTo(42, 52); ctx.lineTo(29, 42);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(25, 29); ctx.lineTo(29, 14); ctx.lineTo(51, 13); ctx.lineTo(60, 22); ctx.lineTo(56, 27); ctx.lineTo(35, 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = pal.primary; ctx.fillRect(42, 29, 16, 7);
    ctx.fillStyle = pal.visor; ctx.fillRect(45, 31, 10, 2.5);
    ctx.fillStyle = pal.secondary; ctx.fillRect(32, 31, 6, 2.5);
    ctx.strokeStyle = pal.secondary; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(37, 44); ctx.quadraticCurveTo(44, 45, 49, 41.5); ctx.stroke();
  } else if (character === 'MIRA') {
    ctx.fillStyle = '#2A1E2E';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(28, 23); ctx.lineTo(56, 23); ctx.lineTo(54, 42); ctx.lineTo(42, 51); ctx.lineTo(30, 42);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#111B33';
    ctx.beginPath();
    ctx.moveTo(24, 44); ctx.lineTo(25, 19); ctx.lineTo(42, 13); ctx.lineTo(59, 19); ctx.lineTo(60, 44);
    ctx.lineTo(54, 40); ctx.lineTo(53, 24); ctx.lineTo(31, 24); ctx.lineTo(30, 40);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = pal.secondary; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(57, 34, 4, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(55, 37); ctx.lineTo(46, 44); ctx.stroke();
    ctx.fillStyle = pal.secondary; ctx.fillRect(32, 31, 7, 2.5); ctx.fillRect(45, 31, 7, 2.5);
    ctx.strokeStyle = pal.secondary; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(36, 73); ctx.lineTo(42, 68); ctx.lineTo(48, 73); ctx.stroke();
  } else {
    ctx.fillStyle = '#152038';
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(26, 26); ctx.quadraticCurveTo(42, 11, 58, 26); ctx.lineTo(56, 45); ctx.lineTo(42, 53); ctx.lineTo(28, 45);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#00F5FF';
    ctx.beginPath();
    ctx.moveTo(27, 30); ctx.lineTo(42, 34); ctx.lineTo(57, 30); ctx.lineTo(55, 37); ctx.lineTo(42, 40); ctx.lineTo(29, 37);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(32, 32, 8, 1.8); ctx.fillRect(46, 32, 6, 1.8);
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  for (let y = 0; y < size; y += 3) ctx.fillRect(0, y, size, 1);

  ctx.strokeStyle = pal.primary + '99';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 2.5;
  const b = 10;
  ctx.beginPath(); ctx.moveTo(2, b); ctx.lineTo(2, 2); ctx.lineTo(b, 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(size - b, 2); ctx.lineTo(size - 2, 2); ctx.lineTo(size - 2, b); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, size - b); ctx.lineTo(2, size - 2); ctx.lineTo(b, size - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(size - b, size - 2); ctx.lineTo(size - 2, size - 2); ctx.lineTo(size - 2, size - b); ctx.stroke();

  return c;
}

export function createTextureAtlas() {
  const floors = generateFloorVariants();
  const wallPlain = generateWallTile(false);
  const wallSouth = generateWallTile(true);
  let bakedFloorId = -1;
  let bakedFloorCanvas = null;

  function getBakedFloor(floor) {
    if (bakedFloorCanvas && bakedFloorId === floor.id) return bakedFloorCanvas;

    const c = makeCanvas(ARENA_W, ARENA_H);
    const ctx = c.getContext('2d');

    // 1. Floor tiles
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (floor.walls[r][col] === 0) {
          const variant = (col * 7 + r * 13 + floor.id * 3) & 3;
          ctx.drawImage(floors[variant], col * TILE_SIZE, r * TILE_SIZE);
        }
      }
    }

    // 2. Soft ambient room-zone lighting (Spawn Cyan, Center Indigo, Vault Gold, Extraction Mint)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const zones = [
      ['rgba(0, 210, 255, 0.16)', floor.spawn.x + 12, floor.spawn.y + 72, 165],
      ['rgba(99, 130, 255, 0.14)', ARENA_W * 0.48, ARENA_H * 0.5, 250],
      ['rgba(255, 206, 96, 0.18)', floor.vaultCore.x, floor.vaultCore.y, 165],
      ['rgba(16, 225, 155, 0.17)', floor.extraction.x, floor.extraction.y, 150],
    ];
    for (const [col, zx, zy, rad] of zones) {
      const g = ctx.createRadialGradient(zx, zy, 8, zx, zy, rad);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(zx - rad, zy - rad, rad * 2, rad * 2);
    }
    ctx.restore();

    // 3. Subtle diegetic zone floor stencils so every room's purpose is immediately obvious
    ctx.save();
    ctx.font = '800 11px "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'center';
    const stencils = [
      ['SPAWN BAY', 'rgba(86, 205, 255, 0.48)', floor.spawn.x + 22, 66],
      ['SECURITY ATRIUM', 'rgba(148, 178, 255, 0.42)', ARENA_W * 0.48, 66],
      ['VAULT ZONE', 'rgba(255, 214, 118, 0.52)', floor.vaultCore.x, floor.vaultCore.y + 46],
      ['EXTRACTION', 'rgba(82, 232, 178, 0.52)', floor.extraction.x, floor.extraction.y + 44],
    ];
    for (const [text, col, lx, ly] of stencils) {
      ctx.fillStyle = col;
      ctx.fillText(text, lx, ly);
    }
    ctx.restore();

    // 4. 2.5D Brushed Titanium Walls + downward cyan floor bounce glow
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let col = 0; col < GRID_COLS; col++) {
        if (floor.walls[r][col] === 1) {
          const px = col * TILE_SIZE;
          const py = r * TILE_SIZE;
          const southIsFloor = r + 1 < GRID_ROWS && floor.walls[r + 1][col] === 0;
          ctx.drawImage(southIsFloor ? wallSouth : wallPlain, px, py);
          if (southIsFloor) {
            const spill = ctx.createLinearGradient(0, py + TILE_SIZE, 0, py + TILE_SIZE + 12);
            spill.addColorStop(0, 'rgba(64, 215, 255, 0.16)');
            spill.addColorStop(1, 'rgba(64, 215, 255, 0)');
            ctx.fillStyle = spill;
            ctx.fillRect(px, py + TILE_SIZE, TILE_SIZE, 12);
          }
        }
      }
    }

    bakedFloorId = floor.id;
    bakedFloorCanvas = c;
    return c;
  }

  return {
    floors,
    wallPlain,
    wallSouth,
    backdropGlow: generateBackdropGlow(),
    vignette: generateVignette(),
    getBakedFloor,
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
