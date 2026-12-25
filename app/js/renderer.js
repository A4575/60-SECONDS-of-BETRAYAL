// Production Cyber-Noir 1280x720 Canvas Renderer
// Renders arena, procedural sprites, additive neon blooms, diegetic wires, vision cones,
// Ghost Clones (#1-#4), frosted glass HUD, dialogues, pause/settings, VHS rewind, & 60s Timeline Sync

import {
  ARENA_H,
  ARENA_W,
  CANVAS_H,
  CANVAS_W,
  CLONE_STYLES,
  COLORS,
  DEJA_VU_GLANCE_THRESHOLD,
  DEJA_VU_IGNORE_DECOY_THRESHOLD,
  ENDINGS,
  GRID_COLS,
  GRID_ROWS,
  GRID_X,
  GRID_Y,
  LOOP_TICKS,
  MAX_LOOPS,
  STATES,
  TILE_SIZE,
  TRIPWIRE_DISARM_RANGE,
  VOLUME_STEPS,
} from './config.js';
import { getFloorSummaries } from './levels.js';

const FONT_DISPLAY = '"Segoe UI", "Orbitron", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"Cascadia Code", "Consolas", "SFMono-Regular", ui-monospace, monospace';

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export class GameRenderer {
  constructor(canvas, textures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.tex = textures;
    this.buttons = []; // Interactive virtual-coord hitboxes rebuilt each frame
    this.hoverId = null;
    this.portraitMode = false;
    this.viewW = CANVAS_W;
    this.viewH = CANVAS_H;
    this.camX = 0;
    this.camY = 0;
    this._btnXform = { sx: 1, sy: 1, tx: 0, ty: 0 };
  }

  setViewport(portraitMode, w, h) {
    this.portraitMode = Boolean(portraitMode);
    this.viewW = w;
    this.viewH = h;
  }

  setHoverPoint(vx, vy) {
    this.hoverId = null;
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) {
        this.hoverId = b.id;
        return b;
      }
    }
    return null;
  }

  hitTest(vx, vy) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  _registerBtn(id, x, y, w, h, data = {}) {
    const xf = this._btnXform;
    this.buttons.push({
      id,
      x: x * xf.sx + xf.tx,
      y: y * xf.sy + xf.ty,
      w: w * xf.sx,
      h: h * xf.sy,
      data,
    });
    return this.hoverId === id;
  }

  _drawBloom(bloomKey, x, y, radius, alpha = 0.65) {
    const img = this.tex.blooms[bloomKey];
    if (!img) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // =========================================================================
  // MAIN RENDER DISPATCH
  // =========================================================================
  render(engine, touchActive) {
    const ctx = this.ctx;
    this.buttons = [];
    this._btnXform = { sx: 1, sy: 1, tx: 0, ty: 0 };

    if (this.portraitMode) {
      this._renderPortrait(engine, touchActive);
      return;
    }

    // Luminous Cyber-Indigo glow backdrop (1 blit/frame)
    ctx.drawImage(this.tex.backdropGlow, 0, 0);

    if (engine.state === STATES.TITLE) {
      this._renderTitleScreen(engine);
      ctx.drawImage(this.tex.vignette, 0, 0);
      return;
    }

    if (engine.state === STATES.FLOOR_SELECT) {
      this._renderFloorSelect(engine);
      ctx.drawImage(this.tex.vignette, 0, 0);
      return;
    }

    // All other states render the live arena backdrop + HUD
    ctx.save();
    if (engine.screenShake > 0 && !engine.save.data.settings.reducedMotion) {
      const sx = (Math.random() - 0.5) * engine.screenShake;
      const sy = (Math.random() - 0.5) * engine.screenShake;
      ctx.translate(sx, sy);
    }

    this._renderArena(engine);
    this._renderTopHud(engine);
    this._renderBottomStrip(engine, touchActive);
    this._renderBanner(engine);

    ctx.restore();

    // Cinematic vignette
    ctx.drawImage(this.tex.vignette, 0, 0);

    // State overlays
    if (engine.state === STATES.REWINDING) {
      this._renderVhsRewindOverlay(engine);
    } else if (engine.state === STATES.BRIEFING || engine.state === STATES.DIALOGUE) {
      this._renderDialogueModal(engine);
    } else if (engine.state === STATES.PAUSED) {
      this._renderPauseOverlay(engine);
    } else if (engine.state === STATES.VICTORY) {
      this._renderVictoryScreen(engine);
    } else if (engine.state === STATES.FAILED) {
      this._renderFailedScreen(engine);
    }

    // Subtle glitch flash on betrayal / shatter
    if (engine.glitchFlash > 0 && engine.state === STATES.PLAYING && !engine.save.data.settings.reducedMotion) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 46, 99, ${(engine.glitchFlash / 28) * 0.2})`;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = 'rgba(0, 245, 255, 0.14)';
      const barY = (engine.uiTick * 47) % CANVAS_H;
      ctx.fillRect(0, barY, CANVAS_W, 8);
      ctx.restore();
    }
  }

  // =========================================================================
  // ARENA RENDERING (GRID_X, GRID_Y, 1152x576)
  // =========================================================================
  _renderArena(engine) {
    const floor = engine.floor;
    if (!floor) return;
    const ctx = this.ctx;

    // Outer subtle cyber bezel around arena
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(GRID_X - 2, GRID_Y - 2, ARENA_W + 4, ARENA_H + 4);

    ctx.translate(GRID_X, GRID_Y);
    this._renderArenaWorld(engine);
    ctx.restore();
  }

  _renderArenaWorld(engine) {
    const floor = engine.floor;
    if (!floor) return;
    const ctx = this.ctx;

    // 1. Pre-baked luminous floor tiles, ambient zone spotlights, stencils & 2.5D walls (1 blit/frame!)
    ctx.drawImage(this.tex.getBakedFloor(floor), 0, 0);

    // 2. Diegetic Floor Circuit Wires (crimson locked -> #34D399 emerald active with flowing pulse)
    this._renderCircuitWires(engine);

    // 3. Extraction Pad (#10B981 glowing double-chevron pad)
    this._renderExtractionPad(engine);

    // 4. Pressure Plates & Comms Booths
    this._renderPlates(engine);
    this._renderCommsBooths(engine);

    // 5. Security Terminals
    this._renderTerminals(engine);

    // 6. Blast Doors & Laser Barriers
    this._renderDoors(engine);
    this._renderLasers(engine);

    // 7. Adaptive Deja Vu Chrono-Tripwires
    this._renderTripwires(engine);

    // 8. Sound / Ping Ripples
    for (const r of engine.ripples) {
      const alpha = (r.life / r.maxLife) * 0.75;
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Guard Raycast Wall-Clipped Vision Cones (rendered under characters)
    this._renderGuardVisionCones(engine);

    // 10. Collectibles: Vault Core & Bonus Shards
    this._renderCollectibles(engine);

    // 10b. Live Step-by-Step Objective Waypoint Beacon (instantly easy to understand!)
    if (engine.state === STATES.PLAYING) {
      this._renderObjectiveGuide(engine);
    }

    // 11. Ghost Clones (#1..#4) with dotted future-path preview, scanlines, sync arc, & Colorblind symbols
    this._renderGhostClones(engine);

    // 12. Present Player (#00F5FF Electric Cyan operative + radial additive bloom)
    this._renderPlayer(engine);

    // 13. Guards + Detection Gauges + Speech Barks
    this._renderGuards(engine);

    // 14. Particles & Floating World Callouts
    for (const p of engine.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.font = `700 11px ${FONT_MONO}`;
    for (const ft of engine.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.fillStyle = 'rgba(7, 10, 18, 0.78)';
      const tw = ctx.measureText(ft.text).width + 12;
      roundRectPath(ctx, ft.x - tw / 2, ft.y - 10, tw, 17, 4);
      ctx.fill();
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y + 2);
      ctx.restore();
    }
  }

  _renderCircuitWires(engine) {
    const ctx = this.ctx;
    const t = engine.uiTick * 0.08;

    for (const wire of engine.floor.wires) {
      if (wire.points.length < 2) continue;
      const active = wire.active;
      const strokeCol = active ? COLORS.WIRE_ACTIVE : COLORS.WIRE_LOCKED;

      ctx.save();
      // Recessed conduit track
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      wire.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();

      // Glowing core wire
      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = active ? 0.9 : 0.45;
      ctx.lineWidth = active ? 2.8 : 2;
      ctx.stroke();

      // Flowing energy pulse dashes when active
      if (active) {
        ctx.strokeStyle = '#D1FAE5';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([10, 18]);
        ctx.lineDashOffset = -t * 18;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  _renderExtractionPad(engine) {
    const ex = engine.floor.extraction;
    const ctx = this.ctx;
    const ready = engine.player.hasVaultCore;
    const pulse = 0.5 + 0.5 * Math.sin(engine.uiTick * 0.1);

    this._drawBloom('mint', ex.x, ex.y, ready ? 46 + pulse * 10 : 30, ready ? 0.55 : 0.22);

    ctx.save();
    ctx.translate(ex.x, ex.y);

    // Pad border
    ctx.fillStyle = ready ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.08)';
    ctx.strokeStyle = ready ? COLORS.EXTRACTION : 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = ready ? 2.4 : 1.5;
    roundRectPath(ctx, -20, -20, 40, 40, 6);
    ctx.fill();
    ctx.stroke();

    // Glowing double-chevron up arrows
    ctx.strokeStyle = ready ? '#6EE7B7' : '#10B981';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const shift = ready ? Math.sin(engine.uiTick * 0.14) * 2.5 : 0;
    for (const dy of [-5, 5]) {
      ctx.beginPath();
      ctx.moveTo(-10, dy + 4 + shift);
      ctx.lineTo(0, dy - 4 + shift);
      ctx.lineTo(10, dy + 4 + shift);
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = ready ? '#A7F3D0' : 'rgba(167, 243, 208, 0.65)';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(ready ? 'EXTRACT!' : 'EXIT PAD', 0, 29);
    ctx.restore();
  }

  _renderPlates(engine) {
    const ctx = this.ctx;
    for (const p of engine.floor.plates) {
      const active = p.pressed;
      if (active) this._drawBloom('emerald', p.x, p.y, 34, 0.45);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = active ? 'rgba(52, 211, 153, 0.28)' : 'rgba(255, 46, 99, 0.14)';
      ctx.strokeStyle = active ? COLORS.WIRE_ACTIVE : COLORS.WIRE_LOCKED;
      ctx.lineWidth = 2;
      roundRectPath(ctx, -18, -18, 36, 36, 5);
      ctx.fill();
      ctx.stroke();

      // Inner pressure bezel
      ctx.strokeStyle = active ? '#A7F3D0' : 'rgba(255, 46, 99, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-11, -11, 22, 22);

      ctx.fillStyle = active ? '#ECFDF5' : '#FFC8D4';
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${engine.formatStepKey(p.stepKey)}->${p.controls[0]}`, 0, 4);
      ctx.restore();
    }
  }

  _renderCommsBooths(engine) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(engine.uiTick * 0.09);

    for (const c of engine.floor.comms) {
      const col = c.npc === 'VEX' ? '#F97316' : c.npc === 'MIRA' ? '#EC4899' : '#00F5FF';
      const bloomKey = c.npc === 'VEX' ? 'amber' : c.npc === 'MIRA' ? 'magenta' : 'cyan';
      this._drawBloom(bloomKey, c.x, c.y, 26 + pulse * 6, 0.38);

      ctx.save();
      ctx.translate(c.x, c.y);

      // Console chassis
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      roundRectPath(ctx, -16, -14, 32, 28, 5);
      ctx.fill();
      ctx.stroke();

      // Signal waves icon
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 2, 4, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2, 8.5, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(0, 4, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `700 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      const commsName = c.npc === 'STANDOFF' ? 'COMMS' : c.npc;
      ctx.fillText(`${engine.formatStepKey(c.stepKey)}: ${commsName}`, 0, -18);
      ctx.restore();
    }
  }

  _renderTerminals(engine) {
    const ctx = this.ctx;
    for (const t of engine.floor.terminals) {
      const col = t.hacked ? COLORS.WIRE_ACTIVE : '#38BDF8';
      this._drawBloom(t.hacked ? 'emerald' : 'blue', t.x, t.y, t.hacked ? 30 : 24, t.hacked ? 0.45 : 0.3);

      ctx.save();
      ctx.translate(t.x, t.y);

      // Terminal kiosk body
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      roundRectPath(ctx, -15, -15, 30, 30, 4);
      ctx.fill();
      ctx.stroke();

      // Glowing terminal screen lines
      ctx.fillStyle = t.hacked ? 'rgba(52, 211, 153, 0.35)' : 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(-10, -10, 20, 12);
      ctx.fillStyle = col;
      ctx.fillRect(-7, -7, 10, 2);
      ctx.fillRect(-7, -3, 14, 2);

      // Circular hack progress arc
      if (!t.hacked && t.progress > 0) {
        ctx.strokeStyle = '#00F5FF';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t.progress);
        ctx.stroke();
      }

      ctx.font = `800 9.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = t.hacked ? '#6EE7B7' : '#BAE6FD';
      const tKey = engine.formatStepKey(t.stepKey);
      ctx.fillText(t.hacked ? `${tKey} OK` : `${tKey}->${t.controls[0]}`, 0, 12);
      ctx.restore();
    }
  }

  _renderDoors(engine) {
    const ctx = this.ctx;
    for (const d of engine.floor.doors) {
      const col = d.open ? COLORS.WIRE_ACTIVE : COLORS.WIRE_LOCKED;
      ctx.save();
      ctx.translate(d.x, d.y);

      // Frame tracks
      ctx.fillStyle = '#1E293B';
      if (d.orientation === 'V') {
        ctx.fillRect(-8, -24, 16, 4);
        ctx.fillRect(-8, 20, 16, 4);
      } else {
        ctx.fillRect(-24, -8, 4, 16);
        ctx.fillRect(20, -8, 4, 16);
      }

      // Sliding armored blast leaf
      const closedFrac = 1 - d.openAnim;
      if (closedFrac > 0.04) {
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        if (d.orientation === 'V') {
          const leafH = 20 * closedFrac;
          ctx.fillRect(-6, -20, 12, leafH);
          ctx.strokeRect(-6, -20, 12, leafH);
          ctx.fillRect(-6, 20 - leafH, 12, leafH);
          ctx.strokeRect(-6, 20 - leafH, 12, leafH);
        } else {
          const leafW = 20 * closedFrac;
          ctx.fillRect(-20, -6, leafW, 12);
          ctx.strokeRect(-20, -6, leafW, 12);
          ctx.fillRect(20 - leafW, -6, leafW, 12);
          ctx.strokeRect(20 - leafW, -6, leafW, 12);
        }
      }

      // Door badge (and dual-lock counter e.g. D3 1/2)
      ctx.font = `800 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      const badge =
        d.requires.length > 1 && !d.overridden
          ? `${d.label} ${d.satisfiedCount}/${d.requires.length}`
          : d.overridden
            ? `${d.label} OVR`
            : d.label;
      ctx.fillText(badge, 0, -26);
      ctx.restore();
    }
  }

  _renderLasers(engine) {
    const ctx = this.ctx;
    const flicker = 0.78 + 0.22 * Math.sin(engine.uiTick * 0.45);

    for (const l of engine.floor.lasers) {
      ctx.save();
      ctx.translate(l.x, l.y);

      // Emitters
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = l.active ? '#FF2E63' : '#34D399';
      ctx.lineWidth = 1.5;
      if (l.orientation === 'V') {
        ctx.fillRect(-6, -24, 12, 6);
        ctx.strokeRect(-6, -24, 12, 6);
        ctx.fillRect(-6, 18, 12, 6);
        ctx.strokeRect(-6, 18, 12, 6);
      } else {
        ctx.fillRect(-24, -6, 6, 12);
        ctx.strokeRect(-24, -6, 6, 12);
        ctx.fillRect(18, -6, 6, 12);
        ctx.strokeRect(18, -6, 6, 12);
      }

      if (l.active) {
        this._drawBloom('crimson', l.x, l.y, 26, 0.35 * flicker);
        ctx.strokeStyle = '#FF2E63';
        ctx.lineWidth = 5;
        ctx.globalAlpha = 0.55 * flicker;
        ctx.beginPath();
        if (l.orientation === 'V') {
          ctx.moveTo(0, -18); ctx.lineTo(0, 18);
        } else {
          ctx.moveTo(-18, 0); ctx.lineTo(18, 0);
        }
        ctx.stroke();

        ctx.strokeStyle = '#FFF1F2';
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = 0.95;
        ctx.stroke();
      } else {
        // Subtle emerald "offline" dashed indicator
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (l.orientation === 'V') {
          ctx.moveTo(0, -18); ctx.lineTo(0, 18);
        } else {
          ctx.moveTo(-18, 0); ctx.lineTo(18, 0);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.globalAlpha = 1;
      ctx.font = `800 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = l.active ? '#FF2E63' : '#34D399';
      ctx.fillText(l.miraOverride && !l.active ? `${l.label} MIRA` : l.label, 0, l.orientation === 'V' ? -27 : -11);
      ctx.restore();
    }
  }

  _renderTripwires(engine) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(engine.uiTick * 0.22);

    for (const tw of engine.floor.tripwires) {
      ctx.save();
      ctx.translate(tw.x, tw.y);

      if (tw.armed) {
        this._drawBloom('crimson', tw.x, tw.y, 26 + pulse * 6, 0.45);

        // Subtle disarm zone hint ring
        ctx.strokeStyle = 'rgba(255, 46, 99, 0.24)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, TRIPWIRE_DISARM_RANGE * 0.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Pulsing red-diamond Chrono-Tripwire
        ctx.fillStyle = '#FF2E63';
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = 1.8;
        const r = 10 + pulse * 2;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crosshair laser spokes
        ctx.strokeStyle = 'rgba(255, 46, 99, 0.75)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-16, 0); ctx.lineTo(16, 0);
        ctx.moveTo(0, -16); ctx.lineTo(0, 16);
        ctx.stroke();

        if (tw.disarmProgress > 0) {
          ctx.strokeStyle = '#34D399';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tw.disarmProgress);
          ctx.stroke();
        }

        ctx.font = `800 8px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDA4AF';
        ctx.fillText(`[${engine.formatStepKey('D')}] TRAP`, 0, -16);
      } else {
        // Safely disarmed emitter
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _renderCollectibles(engine) {
    const ctx = this.ctx;
    const bob = Math.sin(engine.uiTick * 0.1) * 3;
    const spin = engine.uiTick * 0.04;

    // Vault Core: #FFD166 shimmering golden diamond
    const vc = engine.floor.vaultCore;
    if (!vc.collected) {
      this._drawBloom('gold', vc.x, vc.y, 44 + Math.sin(engine.uiTick * 0.12) * 6, 0.65);

      ctx.save();
      ctx.translate(vc.x, vc.y + bob);

      // Rotating outer holo-ring
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, spin, spin + Math.PI * 1.4);
      ctx.stroke();

      // Golden diamond core
      const g = ctx.createLinearGradient(-12, -15, 12, 15);
      g.addColorStop(0, '#FEF08A');
      g.addColorStop(0.5, COLORS.VAULT_CORE);
      g.addColorStop(1, '#D97706');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(12, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = `800 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(vc.label, 0, -20);
      ctx.restore();
    }

    // Bonus Shards + MIRA's Personal Shard
    for (const s of engine.floor.shards) {
      if (s.collected) continue;
      const col = s.isMiraShard ? COLORS.SHARD_MIRA : s.color === 'amber' ? COLORS.SHARD_AMBER : COLORS.SHARD_CYAN;
      const bloomKey = s.isMiraShard ? 'rose' : s.color === 'amber' ? 'amber' : 'blue';
      this._drawBloom(bloomKey, s.x, s.y, s.isMiraShard ? 32 : 24, 0.48);

      ctx.save();
      ctx.translate(s.x, s.y + bob * 0.8);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7, -2);
      ctx.lineTo(4, 9);
      ctx.lineTo(-4, 9);
      ctx.lineTo(-7, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (s.isMiraShard) {
        ctx.font = `800 9px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FBCFE8';
        ctx.fillText("MIRA'S SHARD", 0, -15);
      }
      ctx.restore();
    }
  }

  _renderGuardVisionCones(engine) {
    const ctx = this.ctx;
    for (const g of engine.floor.guards) {
      if (!g.visionPoly || g.visionPoly.length < 3) continue;

      let fillCol = COLORS.CONE_PATROL;
      let strokeCol = 'rgba(226, 232, 240, 0.25)';
      if (g.state === 'ALERT' || g.detection >= 0.85) {
        fillCol = COLORS.CONE_ALERT;
        strokeCol = 'rgba(255, 46, 99, 0.65)';
      } else if (g.state === 'SUSPICIOUS' || g.state === 'INVESTIGATE' || g.detection >= 0.2) {
        fillCol = COLORS.CONE_SUSPICION;
        strokeCol = 'rgba(250, 204, 21, 0.55)';
      }

      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      g.visionPoly.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _renderGhostClones(engine) {
    const ctx = this.ctx;
    const colorblind = engine.save.data.settings.colorblind;
    const bloomNames = ['violet', 'magenta', 'amber', 'emerald'];

    for (let i = 0; i < engine.activeClones.length; i++) {
      const c = engine.activeClones[i];
      if (!c.active || c.shattered) continue;
      const style = c.style;

      // 1. Dotted Future-Path Preview (next 4 seconds sampled every 15 ticks)
      ctx.save();
      ctx.strokeStyle = style.color;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      const limit = Math.min(c.frames.length, engine.tick + 240);
      for (let t = engine.tick + 12; t < limit; t += 15) {
        ctx.lineTo(c.frames[t][0] / 10, c.frames[t][1] / 10);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Additive neon bloom
      this._drawBloom(bloomNames[i] || 'violet', c.x, c.y, 32, 0.45);

      // 3. Remaining sync-time circular arc
      const remFrac = Math.max(0, (c.frames.length - engine.tick) / Math.max(1, c.frames.length));
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.strokeStyle = style.color;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remFrac);
      ctx.stroke();

      // 4. Translucent holographic operative body + scanlines
      ctx.save();
      ctx.rotate(c.facing);
      ctx.globalAlpha = 0.68;
      ctx.fillStyle = `rgba(${style.rgb}, 0.32)`;
      ctx.strokeStyle = style.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Directional visor
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(4, -5, 7, 10);

      // Holographic scanline slice
      const scanY = ((engine.uiTick * 1.4 + i * 7) % 24) - 12;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(-11, scanY, 22, 1.8);
      ctx.restore();

      // 5. "#1".."#4" badge + optional Colorblind Symbol (^ S D *)
      const badge = colorblind ? `#${c.id} ${style.symbol}` : `#${c.id}`;
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(7, 10, 18, 0.85)';
      const bw = ctx.measureText(badge).width + 8;
      roundRectPath(ctx, -bw / 2, -33, bw, 14, 3);
      ctx.fill();
      ctx.fillStyle = style.color;
      ctx.fillText(badge, 0, -23);
      ctx.restore();
    }
  }

  _renderPlayer(engine) {
    const p = engine.player;
    const ctx = this.ctx;

    // Smooth radial additive bloom ('lighter')
    this._drawBloom('cyan', p.x, p.y, p.sprinting ? 46 : 38, p.sprinting ? 0.72 : 0.56);

    ctx.save();
    ctx.translate(p.x, p.y);

    // Sprint pulse halo
    if (p.sprinting) {
      ctx.strokeStyle = 'rgba(0, 245, 255, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 18 + (engine.uiTick % 8), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(p.facing);

    // Realistic animated tactical boots & shoulder sway
    const sn = p.speedNorm || 0;
    const stride = p.stride || 0;
    const legReach = Math.sin(stride) * (p.sprinting ? 7.2 : 5.2) * sn;
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(legReach, -5.5, 3, 0, Math.PI * 2);
    ctx.arc(-legReach, 5.5, 3, 0, Math.PI * 2);
    ctx.fill();

    // Subtle torso sway
    ctx.save();
    ctx.rotate(Math.sin(stride) * 0.14 * sn);
    // Shoulders silhouette
    ctx.fillStyle = '#0B1626';
    ctx.strokeStyle = COLORS.PLAYER;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 11, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Operative helmet core
    ctx.fillStyle = '#0F2940';
    ctx.beginPath();
    ctx.arc(1, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Electric Cyan directional visor
    ctx.fillStyle = COLORS.PLAYER;
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(11, -3.5);
    ctx.lineTo(11, 3.5);
    ctx.lineTo(4, 6);
    ctx.closePath();
    ctx.fill();

    // Visor specular
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(6, -3, 3, 2);

    ctx.restore();

    // Floating Vault Core indicator ring if carrying core
    if (p.hasVaultCore) {
      ctx.save();
      ctx.strokeStyle = COLORS.VAULT_CORE;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, engine.uiTick * 0.05, engine.uiTick * 0.05 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Contextual interactable prompt right above target
    // On Mobile: "PRESS [A]".."[D]"; on Laptop/PC: "PRESS [1]".."[4]"!
    if (p.interactTarget && engine.state === STATES.PLAYING) {
      const it = p.interactTarget;
      const dispKey = engine.formatStepKey(it.stepKey);
      const prompt =
        it.type === 'PLATE' && it.ref.pressed
          ? `[${dispKey}] OPEN!`
          : `PRESS [${dispKey}]`;
      ctx.save();
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      const w = ctx.measureText(prompt).width + 18;
      const bx = it.ref.x;
      const by = it.ref.y - 34;
      ctx.fillStyle = 'rgba(7, 12, 26, 0.94)';
      ctx.strokeStyle = '#00F5FF';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, bx - w / 2, by - 12, w, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#67E8F9';
      ctx.fillText(prompt, bx, by + 3);
      ctx.restore();
    }
  }

  _renderGuards(engine) {
    const ctx = this.ctx;
    for (const g of engine.floor.guards) {
      const isAlert = g.state === 'ALERT';
      const isSusp = g.state === 'SUSPICIOUS' || g.state === 'INVESTIGATE' || g.detection > 0.15;
      const isStalled = g.state === 'STALLED';
      const col = isStalled ? '#38BDF8' : isAlert ? COLORS.ALERT : isSusp ? COLORS.SUSPICION : '#CBD5E1';

      if (isAlert) this._drawBloom('crimson', g.x, g.y, 34, 0.55);

      ctx.save();
      ctx.translate(g.x, g.y);

      // Guard tactical body
      ctx.save();
      ctx.rotate(g.facing);
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Visor / optic bar
      ctx.fillStyle = col;
      ctx.fillRect(5, -6, 6, 12);
      ctx.restore();

      // Circular detection gauge
      if (g.detection > 0.02 && !isStalled) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = g.detection >= 0.8 ? COLORS.ALERT : COLORS.SUSPICION;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g.detection);
        ctx.stroke();
      }

      // Guard ID / status badge
      ctx.font = `800 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = col;
      ctx.fillText(isStalled ? `${g.id} JAMMED` : g.id, 0, 25);

      // Speech bark bubble
      if (g.barkTicks > 0 && g.barkText) {
        ctx.font = `700 10px ${FONT_MONO}`;
        const bw = ctx.measureText(g.barkText).width + 14;
        ctx.fillStyle = 'rgba(9, 14, 26, 0.92)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.3;
        roundRectPath(ctx, -bw / 2, -40, bw, 18, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(g.barkText, 0, -28);
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // FROSTED DARK GLASS TOP HUD & BOTTOM STATUS STRIP
  // =========================================================================
  _renderTopHud(engine) {
    const ctx = this.ctx;
    const x = GRID_X;
    const y = 10;
    const w = ARENA_W;
    const h = 66;

    // Frosted dark glass container
    ctx.save();
    ctx.fillStyle = COLORS.HUD_BG;
    ctx.strokeStyle = COLORS.HUD_BORDER;
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // --- TOP-LEFT: 5 Chrono-Loop Orbs ---
    ctx.textAlign = 'left';
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillStyle = COLORS.TEXT_MUTED;
    ctx.fillText(`CHRONO LOOPS (${engine.loopNumber}/${MAX_LOOPS})`, x + 18, y + 20);

    const remainingOrbs = MAX_LOOPS - engine.loopNumber + 1;
    for (let i = 0; i < MAX_LOOPS; i++) {
      const ox = x + 28 + i * 32;
      const oy = y + 43;
      const isLive = i < remainingOrbs;
      const isCurrent = i === remainingOrbs - 1;
      const col = isCurrent
        ? remainingOrbs === 1
          ? '#FF2E63'
          : '#00F5FF'
        : isLive
          ? '#A855F7'
          : '#1E293B';

      if (isLive) {
        this._drawBloom(remainingOrbs === 1 && isCurrent ? 'crimson' : isCurrent ? 'cyan' : 'violet', ox, oy, 16, 0.45);
      }

      ctx.beginPath();
      ctx.arc(ox, oy, 9, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? col : '#0F172A';
      ctx.fill();
      ctx.strokeStyle = isLive ? '#FFFFFF' : '#334155';
      ctx.lineWidth = isCurrent ? 2 : 1.2;
      ctx.stroke();
    }

    // --- TOP-CENTER: Digital 60.00 Countdown + Current Objective ---
    const remSec = engine.getRemainingSeconds();
    const timerStr = remSec.toFixed(2).padStart(5, '0');
    const urgent = remSec <= 10;
    ctx.textAlign = 'center';
    ctx.font = `900 30px ${FONT_MONO}`;
    ctx.fillStyle = urgent ? COLORS.ALERT : '#00F5FF';
    ctx.fillText(timerStr, CANVAS_W / 2, y + 36);

    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(engine.getCurrentObjective(), CANVAS_W / 2, y + 55);

    // --- TOP-RIGHT: AI Deja Vu Bar + Trust Status Pill + Pause (||) Button ---
    const pauseW = 46;
    const pauseH = 42;
    const pauseX = x + w - pauseW - 14;
    const pauseY = y + 12;
    const pauseHover = this._registerBtn('HUD_PAUSE', pauseX, pauseY, pauseW, pauseH);

    ctx.fillStyle = pauseHover ? 'rgba(56, 189, 248, 0.25)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = pauseHover ? '#00F5FF' : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pauseX, pauseY, pauseW, pauseH, 8);
    ctx.fill();
    ctx.stroke();

    // Pause icon ||
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(pauseX + 16, pauseY + 13, 5, 16);
    ctx.fillRect(pauseX + 25, pauseY + 13, 5, 16);

    // AI Deja Vu Bar
    const barW = 164;
    const barX = pauseX - barW - 16;
    const barY = y + 14;
    const dv = Math.round(engine.dejaVu);
    const dvColor =
      dv >= DEJA_VU_IGNORE_DECOY_THRESHOLD
        ? COLORS.ALERT
        : dv >= DEJA_VU_GLANCE_THRESHOLD
          ? COLORS.SUSPICION
          : '#A855F7';

    ctx.textAlign = 'left';
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillStyle = dvColor;
    ctx.fillText(`AI DEJA VU ${dv}%`, barX, barY + 9);

    ctx.fillStyle = '#0F172A';
    roundRectPath(ctx, barX, barY + 14, barW, 10, 4);
    ctx.fill();
    ctx.fillStyle = dvColor;
    if (dv > 0) {
      roundRectPath(ctx, barX, barY + 14, Math.max(6, (barW * dv) / 100), 10, 4);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, barX, barY + 14, barW, 10, 4);
    ctx.stroke();

    // Trust Status Pill directly beneath Deja Vu bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = engine.trustPillColor;
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, barX, barY + 29, barW, 17, 4);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `800 9.5px ${FONT_MONO}`;
    ctx.fillStyle = engine.trustPillColor;
    ctx.fillText(engine.trustPillLabel, barX + barW / 2, barY + 41);

    ctx.restore();
  }

  _renderBottomStrip(engine, touchActive) {
    const ctx = this.ctx;
    const x = GRID_X;
    const y = GRID_Y + ARENA_H + 8; // 670
    const w = ARENA_W;
    const h = 40;

    ctx.save();
    ctx.fillStyle = COLORS.HUD_BG;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Left: Floor code & Active Clone pills
    ctx.textAlign = 'left';
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    const floorTag = `${engine.floor.code} // ${engine.floor.name}`;
    ctx.fillText(floorTag, x + 16, y + 24);

    // Clone badges
    let cx = x + 266;
    for (let i = 0; i < MAX_LOOPS - 1; i++) {
      const st = CLONE_STYLES[i];
      const clone = engine.activeClones[i];
      const exists = Boolean(clone);
      const alive = exists && clone.active && !clone.shattered;
      ctx.fillStyle = alive ? `rgba(${st.rgb}, 0.22)` : 'rgba(15, 23, 42, 0.7)';
      ctx.strokeStyle = alive ? st.color : '#334155';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, cx, y + 9, 68, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.fillStyle = alive ? st.color : '#64748B';
      const label = !exists
        ? `SLOT #${i + 1}`
        : clone.shattered
          ? `#${i + 1} LOST`
          : clone.syncEnded
            ? `#${i + 1} END`
            : `#${i + 1} SYNC`;
      ctx.fillText(label, cx + 34, y + 24);
      cx += 74;
    }

    // Right: Controls hint or Decoy cooldown
    ctx.textAlign = 'right';
    ctx.font = `700 10.5px ${FONT_MONO}`;
    const cd = engine.player.decoyCooldown > 0 ? `${(engine.player.decoyCooldown / 60).toFixed(1)}s` : 'OK';
    ctx.fillStyle = COLORS.TEXT_MUTED;
    const hint = touchActive
      ? `DECOY: ${cd}  |  USE TOUCH DECK BELOW  |  TAP || FOR SETTINGS`
      : `[WASD] MOVE  [1-4/E] STEP  [SHIFT] SPRINT  [Q] DECOY:${cd}  [R] REWIND  [P] PAUSE`;
    ctx.fillText(hint, x + w - 16, y + 24);
    ctx.restore();
  }

  _renderBanner(engine) {
    if (engine.bannerTicks <= 0 || !engine.bannerText) return;
    const ctx = this.ctx;
    const alpha = Math.min(1, engine.bannerTicks / 24);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 13px ${FONT_MONO}`;
    const w = Math.min(ARENA_W - 40, ctx.measureText(engine.bannerText).width + 36);
    const bx = CANVAS_W / 2 - w / 2;
    const by = GRID_Y + 12;

    ctx.fillStyle = 'rgba(7, 10, 18, 0.92)';
    ctx.strokeStyle = engine.bannerColor;
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, bx, by, w, 32, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = engine.bannerColor;
    ctx.fillText(engine.bannerText, CANVAS_W / 2, by + 20);
    ctx.restore();
  }

  // =========================================================================
  // VHS CHRONO-REWIND GLITCH TRANSITION
  // =========================================================================
  _renderVhsRewindOverlay(engine) {
    const ctx = this.ctx;
    const reduced = engine.save.data.settings.reducedMotion;
    const prog = 1 - engine.rewindTicks / 42;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 22, 0.72)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (!reduced) {
      // VHS tracking tears & chromatic scan bars
      for (let i = 0; i < 14; i++) {
        const y = ((engine.uiTick * 29 + i * 57) % CANVAS_H);
        const h = 4 + (i % 5) * 4;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 245, 255, 0.16)' : 'rgba(236, 72, 153, 0.16)';
        ctx.fillRect(0, y, CANVAS_W, h);
      }
      // Subtle scanlines
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      for (let y = 0; y < CANVAS_H; y += 4) {
        ctx.fillRect(0, y, CANVAS_W, 1);
      }
    }

    // Center VHS Rewind Deck Banner
    const bx = CANVAS_W / 2 - 300;
    const by = CANVAS_H / 2 - 74;
    ctx.fillStyle = 'rgba(9, 14, 26, 0.94)';
    ctx.strokeStyle = '#A855F7';
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, bx, by, 600, 148, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    const offset = reduced ? 0 : Math.sin(engine.uiTick * 1.3) * 3;
    ctx.font = `900 32px ${FONT_MONO}`;
    if (!reduced) {
      ctx.fillStyle = 'rgba(0, 245, 255, 0.65)';
      ctx.fillText('<< CHRONO-REWIND <<', CANVAS_W / 2 - offset, by + 56);
      ctx.fillStyle = 'rgba(236, 72, 153, 0.65)';
      ctx.fillText('<< CHRONO-REWIND <<', CANVAS_W / 2 + offset, by + 56);
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('<< CHRONO-REWIND <<', CANVAS_W / 2, by + 56);

    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.fillStyle = '#FACC15';
    ctx.fillText(engine.rewindReason, CANVAS_W / 2, by + 88);

    ctx.fillStyle = '#C084FC';
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillText(
      `LOCKING HOLOGRAPHIC GHOST CLONE #${engine.cloneRecordings.length}  •  LOOP ${engine.loopNumber + 1}/${MAX_LOOPS}`,
      CANVAS_W / 2,
      by + 114
    );

    // Rewind progress bar
    ctx.fillStyle = '#1E293B';
    roundRectPath(ctx, bx + 40, by + 126, 520, 8, 4);
    ctx.fill();
    ctx.fillStyle = '#00F5FF';
    roundRectPath(ctx, bx + 40, by + 126, 520 * prog, 8, 4);
    ctx.fill();
    ctx.restore();
  }

  // =========================================================================
  // TITLE SCREEN
  // =========================================================================
  _renderTitleScreen(engine) {
    const ctx = this.ctx;
    const t = engine.uiTick * 0.02;

    // Stylized cyber-noir background grid with subtle animated cyan pulses
    ctx.save();
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 27; c++) {
        ctx.drawImage(this.tex.floors[(c + r) & 3], c * TILE_SIZE, r * TILE_SIZE);
      }
    }
    ctx.fillStyle = 'rgba(11, 20, 41, 0.56)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(this.tex.backdropGlow, 0, 0);
    ctx.restore();

    // Decorative glowing circuit horizon lines
    ctx.strokeStyle = 'rgba(0, 245, 255, 0.14)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const y = 90 + i * 110;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }

    // Center hero glow
    this._drawBloom('cyan', CANVAS_W / 2, 185, 220, 0.28);
    this._drawBloom('violet', CANVAS_W / 2 - 220, 220, 150, 0.22);
    this._drawBloom('magenta', CANVAS_W / 2 + 220, 220, 150, 0.22);

    // Top badge
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('CYBER-NOIR TIME-LOOP STEALTH HEIST  //  60Hz DETERMINISTIC ENGINE', CANVAS_W / 2, 92);

    // Title Typography
    ctx.font = `900 66px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#00F5FF';
    ctx.fillText('60 SECONDS', CANVAS_W / 2, 174);
    ctx.font = `900 54px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('TO BETRAYAL', CANVAS_W / 2, 232);

    // Subtitle pill
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(
      'REWIND TIME • SYNC UP TO 4 GHOST CLONES • OUTPLAY ADAPTIVE AI • READ PSYCHOLOGICAL TELLS',
      CANVAS_W / 2,
      274
    );

    // Holographic Trio Preview Cards (VEX, CHRONO, MIRA)
    const trio = [
      { key: 'VEX', name: 'VEX', role: 'BROKER', col: '#F97316', x: CANVAS_W / 2 - 260 },
      { key: 'CHRONO', name: 'CHRONO', role: 'OPERATIVE', col: '#00F5FF', x: CANVAS_W / 2 },
      { key: 'MIRA', name: 'MIRA', role: 'INSIDER', col: '#EC4899', x: CANVAS_W / 2 + 260 },
    ];
    for (const item of trio) {
      const floatY = Math.sin(t * 2 + item.x * 0.01) * 3;
      ctx.drawImage(this.tex.portraits[item.key], item.x - 42, 300 + floatY);
      ctx.font = `800 11px ${FONT_MONO}`;
      ctx.fillStyle = item.col;
      ctx.fillText(`${item.name} // ${item.role}`, item.x, 404 + floatY);
    }

    // Main Action Buttons
    const btnW = 300;
    const btnH = 54;
    const startX = CANVAS_W / 2 - btnW - 14;
    const btnY = 446;

    const hStart = this._registerBtn('TITLE_START', startX, btnY, btnW, btnH);
    this._drawCyberButton(startX, btnY, btnW, btnH, 'START HEIST (FLOOR 01)', '#00F5FF', hStart, true);

    const floorX = CANVAS_W / 2 + 14;
    const hFloor = this._registerBtn('TITLE_FLOORS', floorX, btnY, btnW, btnH);
    this._drawCyberButton(floorX, btnY, btnW, btnH, 'SELECT FLOOR (01 - 03)', '#A855F7', hFloor, false);

    // Secondary row: Settings button & Endings progress badge
    const setW = 240;
    const setH = 42;
    const setX = CANVAS_W / 2 - setW / 2;
    const setY = 518;
    const hSet = this._registerBtn('TITLE_SETTINGS', setX, setY, setW, setH);
    this._drawCyberButton(setX, setY, setW, setH, 'AUDIO & TOUCH SETTINGS', '#38BDF8', hSet, false);

    // Progress & Endings Strip
    const prog = engine.save.data.progress;
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      `ENDINGS UNLOCKED: ${prog.endingsUnlocked.length}/4   •   HEISTS CLEARED: ${prog.totalHeistsWon}   •   CHRONO REWINDS: ${prog.totalRewinds}`,
      CANVAS_W / 2,
      600
    );

    ctx.font = `700 11.5px ${FONT_MONO}`;
    ctx.fillStyle = '#7DD3FC';
    const k1 = engine.formatStepKey('A');
    const k2 = engine.formatStepKey('B');
    const k3 = engine.formatStepKey('C');
    ctx.fillText(
      `HOW TO PLAY:  1. WALK TO [${k1}] & PRESS ${k1} -> OPENS DOOR   •   2. CLONES AUTO-ACTIVATE BLOCKS   •   3. PRESS [${k2}]/[${k3}] & GRAB GOLD CORE!`,
      CANVAS_W / 2,
      628
    );
    ctx.font = `600 10.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(
      'PC: WASD MOVE • SHIFT SPRINT • E/SPACE HACK/COMMS • Q DECOY • R REWIND • P PAUSE   |   MOBILE: AUTO TOUCH DECK',
      CANVAS_W / 2,
      650
    );
    ctx.restore();
  }

  _renderObjectiveGuide(engine) {
    const floor = engine.floor;
    const p = engine.player;
    const ctx = this.ctx;
    let target = null;
    let label = '';
    let col = '#00F5FF';

    const d1 = floor.doors.find((d) => d.id === 'D1');
    const p1 = floor.plates.find((pl) => pl.id === 'P1');
    const l1 = floor.lasers.find((l) => l.id === 'L1');
    const t1 = floor.terminals.find((t) => t.id === 'T1');
    const vc = floor.vaultCore;
    const ex = floor.extraction;

    if (p.hasVaultCore) {
      const d2 = floor.doors.find((d) => d.id === 'D2');
      if (engine.floorIndex === 1 && d2 && !d2.open && t1 && !t1.hacked) {
        const tk = engine.formatStepKey(t1.stepKey);
        target = { x: t1.x, y: t1.y };
        label = `GO TO [${tk}] & PRESS ${tk}`;
        col = '#38BDF8';
      } else {
        target = { x: ex.x, y: ex.y };
        label = 'EXTRACT HERE!';
        col = '#10B981';
      }
    } else if (d1 && !d1.open && p.x < d1.x && p1) {
      const pk = engine.formatStepKey(p1.stepKey);
      target = { x: p1.x, y: p1.y };
      label = `STEP [${pk}]: PRESS ${pk}`;
      col = '#00F5FF';
    } else if (d1 && d1.open && p.x < d1.x) {
      target = { x: d1.x + 28, y: d1.y };
      label = 'GO THROUGH OPEN D1!';
      col = '#10B981';
    } else if (l1 && l1.active) {
      if (engine.floorIndex === 2) {
        const p2 = floor.plates.find((pl) => pl.id === 'P2');
        const l2 = floor.lasers.find((l) => l.id === 'L2');
        if (l2 && l2.active && p2) {
          const pk2 = engine.formatStepKey(p2.stepKey);
          target = { x: p2.x, y: p2.y };
          label = `STEP [${pk2}]: PRESS ${pk2}`;
          col = '#00F5FF';
        } else if (t1 && !t1.hacked) {
          const tk = engine.formatStepKey(t1.stepKey);
          target = { x: t1.x, y: t1.y };
          label = `STEP [${tk}]: PRESS ${tk}`;
          col = '#38BDF8';
        }
      } else {
        const tLaser = floor.terminals.find((t) => t.controls.includes('L1') && !t.hacked);
        if (tLaser) {
          const tk = engine.formatStepKey(tLaser.stepKey);
          target = { x: tLaser.x, y: tLaser.y };
          label = `STEP [${tk}]: PRESS ${tk}`;
          col = '#38BDF8';
        }
      }
    } else if (!vc.collected) {
      target = { x: vc.x, y: vc.y };
      label = 'GRAB VAULT CORE!';
      col = '#FFD166';
    }

    if (!target) return;

    const pulse = (engine.uiTick % 48) / 48;
    const rad = 18 + pulse * 18;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.globalAlpha = 1 - pulse * 0.7;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Floating crisp guide badge above target
    const bob = Math.sin(engine.uiTick * 0.14) * 3;
    ctx.globalAlpha = 1;
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 14;
    const bx = target.x - w / 2;
    const by = target.y - 42 + bob;
    ctx.fillStyle = 'rgba(8, 15, 30, 0.92)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, bx, by, w, 18, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillText(label, target.x, by + 13);

    // Directional chevron orbiting player toward active objective
    if (Math.hypot(target.x - p.x, target.y - p.y) > 76) {
      const ang = Math.atan2(target.y - p.y, target.x - p.x);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(21, -5);
      ctx.lineTo(21, 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // =========================================================================
  // FLOOR SELECT SCREEN
  // =========================================================================
  _renderFloorSelect(engine) {
    const ctx = this.ctx;
    const floors = getFloorSummaries();
    const prog = engine.save.data.progress;

    ctx.save();
    ctx.fillStyle = '#070A12';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('CHRONO TARGET SELECTION // 3 HANDCRAFTED HEISTS', CANVAS_W / 2, 70);
    ctx.font = `900 40px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('SELECT HEIST FLOOR', CANVAS_W / 2, 118);

    const cardW = 356;
    const cardH = 380;
    const gap = 32;
    const startX = (CANVAS_W - (cardW * 3 + gap * 2)) / 2;
    const cardY = 160;
    const accents = ['#F97316', '#EC4899', '#00F5FF'];
    const portraits = ['VEX', 'MIRA', 'CHRONO'];
    const descriptions = [
      'Plate P1 -> Door D1. Terminal T1 drops Laser L1. Guard G1 patrols center. Outplay VEX\'s Fast-Bypass trap.',
      'Plate P1 -> D1, T1 -> Exit D2, T2 -> Laser L1. 2 Guards. Honor MIRA\'s 50/50 pact or steal her personal shard.',
      'Dual-lock Exit D3 (P1 + T1), Plate P2 drops L2 + D2, 3 Guards. Execute the live VEX vs MIRA Comms Standoff.',
    ];

    floors.forEach((f, idx) => {
      const cx = startX + idx * (cardW + gap);
      const accent = accents[idx];
      const hover = this._registerBtn(`FLOOR_${idx}`, cx, cardY, cardW, cardH, { floorIndex: idx });

      ctx.fillStyle = hover ? 'rgba(18, 28, 48, 0.96)' : 'rgba(11, 16, 30, 0.92)';
      ctx.strokeStyle = hover ? '#00F5FF' : accent;
      ctx.lineWidth = hover ? 2.6 : 1.8;
      roundRectPath(ctx, cx, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      // Portrait & header
      ctx.drawImage(this.tex.portraits[portraits[idx]], cx + 22, cardY + 24);
      ctx.textAlign = 'left';
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.fillStyle = accent;
      ctx.fillText(f.code, cx + 122, cardY + 46);
      ctx.font = `900 18px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#F8FAFC';
      const titleLines = wrapText(ctx, f.name, cardW - 140);
      titleLines.forEach((line, li) => ctx.fillText(line, cx + 122, cardY + 72 + li * 22));

      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(`${f.guardsCount} GUARD${f.guardsCount > 1 ? 'S' : ''}  •  PAR ${f.parTime}s`, cx + 122, cardY + 114);

      // Description
      ctx.font = `500 13.5px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#CBD5E1';
      const descLines = wrapText(ctx, descriptions[idx], cardW - 44);
      descLines.forEach((line, li) => ctx.fillText(line, cx + 22, cardY + 150 + li * 21));

      // Best stats
      const bestScore = prog.bestScores[idx] || 0;
      const bestTime = prog.bestTimes[idx] || 0;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      roundRectPath(ctx, cx + 20, cardY + 246, cardW - 40, 56, 8);
      ctx.fill();
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = '#64748B';
      ctx.fillText('BEST SCORE', cx + 34, cardY + 268);
      ctx.fillText('BEST TIME', cx + 190, cardY + 268);
      ctx.font = `800 15px ${FONT_MONO}`;
      ctx.fillStyle = bestScore > 0 ? '#FFD166' : '#475569';
      ctx.fillText(bestScore > 0 ? String(bestScore) : '---', cx + 34, cardY + 290);
      ctx.fillStyle = bestTime > 0 ? '#10B981' : '#475569';
      ctx.fillText(bestTime > 0 ? `${bestTime.toFixed(2)}s` : '---', cx + 190, cardY + 290);

      // Launch pill
      ctx.fillStyle = hover ? '#00F5FF' : accent + '26';
      ctx.strokeStyle = hover ? '#00F5FF' : accent;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, cx + 20, cardY + 318, cardW - 40, 42, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 14px ${FONT_MONO}`;
      ctx.fillStyle = hover ? '#070A12' : '#F8FAFC';
      ctx.fillText(`LAUNCH ${f.code}`, cx + cardW / 2, cardY + 344);
    });

    // Endings unlocked strip + Back button
    const backHover = this._registerBtn('FLOOR_BACK', CANVAS_W / 2 - 120, 586, 240, 44);
    this._drawCyberButton(CANVAS_W / 2 - 120, 586, 240, 44, 'BACK TO TITLE', '#94A3B8', backHover, false);

    ctx.textAlign = 'center';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = '#64748B';
    const unlockedNames = prog.endingsUnlocked.map((id) => ENDINGS[id]?.title).filter(Boolean);
    ctx.fillText(
      unlockedNames.length > 0 ? `UNLOCKED ENDINGS: ${unlockedNames.join('  •  ')}` : 'UNLOCK ALL 4 ENDINGS VIA MINDSET & BETRAYAL CHOICES',
      CANVAS_W / 2,
      662
    );
    ctx.restore();
  }

  // =========================================================================
  // BRIEFING & LIVE COMMS DIALOGUE MODAL (WITH 84x84 PORTRAIT & MINDSET CUE)
  // =========================================================================
  _renderDialogueModal(engine) {
    const dlg = engine.activeDialogue;
    if (!dlg) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 15, 0.78)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const mw = 860;
    const mh = 510;
    const mx = (CANVAS_W - mw) / 2;
    const my = (CANVAS_H - mh) / 2;

    // Frosted cyber-noir glass modal
    ctx.fillStyle = 'rgba(10, 15, 28, 0.96)';
    ctx.strokeStyle = dlg.accent;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    // Top bar accent
    ctx.fillStyle = dlg.accent + '22';
    roundRectPath(ctx, mx + 2, my + 2, mw - 4, 42, 12);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = dlg.accent;
    ctx.fillText(dlg.header, mx + 24, my + 28);

    ctx.textAlign = 'right';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('PRESS [1] [2] [3] OR TAP CHOICE', mx + mw - 24, my + 27);

    // 84x84 Holographic Portrait
    const portrait = this.tex.portraits[dlg.speaker] || this.tex.portraits.CHRONO;
    ctx.drawImage(portrait, mx + 26, my + 62);

    // Speaker title + dialogue body
    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = dlg.accent;
    ctx.fillText(dlg.speakerTitle, mx + 128, my + 78);

    ctx.font = `500 16px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F1F5F9';
    const bodyLines = wrapText(ctx, dlg.body, mw - 156);
    bodyLines.forEach((line, idx) => ctx.fillText(line, mx + 128, my + 104 + idx * 23));

    // Psychological MINDSET CUE Callout Box
    const cueY = my + 178;
    ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, mx + 26, cueY, mw - 52, 62, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 12.5px ${FONT_MONO}`;
    ctx.fillStyle = '#FDE047';
    const cueLines = wrapText(ctx, dlg.mindsetCue, mw - 84);
    cueLines.forEach((line, idx) => ctx.fillText(line, mx + 42, cueY + 25 + idx * 20));

    // Choice Cards (1 / 2 / 3)
    const choiceStartY = my + 260;
    const choiceH = 68;
    const choiceGap = 12;

    dlg.choices.forEach((ch, idx) => {
      const cy = choiceStartY + idx * (choiceH + choiceGap);
      const hover = this._registerBtn(`DLG_CHOICE_${idx}`, mx + 26, cy, mw - 52, choiceH, { choiceIndex: idx });

      ctx.fillStyle = hover ? 'rgba(30, 41, 59, 0.96)' : 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = hover ? '#00F5FF' : ch.tagColor + '88';
      ctx.lineWidth = hover ? 2.4 : 1.5;
      roundRectPath(ctx, mx + 26, cy, mw - 52, choiceH, 9);
      ctx.fill();
      ctx.stroke();

      // Key badge [1]
      ctx.fillStyle = hover ? '#00F5FF' : ch.tagColor + '33';
      roundRectPath(ctx, mx + 40, cy + 16, 36, 36, 7);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = `900 18px ${FONT_MONO}`;
      ctx.fillStyle = hover ? '#070A12' : '#F8FAFC';
      ctx.fillText(ch.key, mx + 58, cy + 40);

      // Choice label + subtext
      ctx.textAlign = 'left';
      ctx.font = `800 16px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(ch.label, mx + 92, cy + 31);
      ctx.font = `500 12.5px ${FONT_MONO}`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(ch.sub, mx + 92, cy + 52);

      // Right tag pill
      ctx.fillStyle = ch.tagColor + '26';
      ctx.strokeStyle = ch.tagColor;
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, mx + mw - 166, cy + 20, 122, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 11px ${FONT_MONO}`;
      ctx.fillStyle = ch.tagColor;
      ctx.fillText(ch.tag, mx + mw - 105, cy + 38);
    });

    ctx.restore();
  }

  // =========================================================================
  // PAUSE & SETTINGS OVERLAY (AUDIO, TOUCH PAD, COLORBLIND, REDUCED MOTION)
  // =========================================================================
  _renderPauseOverlay(engine) {
    const ctx = this.ctx;
    const s = engine.save.data.settings;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 15, 0.8)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const mw = 640;
    const mh = 540;
    const mx = (CANVAS_W - mw) / 2;
    const my = (CANVAS_H - mh) / 2;

    ctx.fillStyle = 'rgba(10, 15, 28, 0.97)';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `900 28px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#00F5FF';
    ctx.fillText(engine.prevStateBeforePause === STATES.TITLE ? 'SYSTEM SETTINGS' : 'HEIST PAUSED', CANVAS_W / 2, my + 48);

    const rowX = mx + 36;
    const rowW = mw - 72;

    // 1. Audio Mute Toggle
    this._renderSettingToggleRow(
      'SET_MUTE',
      rowX,
      my + 76,
      rowW,
      'CYBER-SYNTH AUDIO',
      s.muted ? 'MUTED' : 'ACTIVE',
      s.muted ? '#FF2E63' : '#10B981'
    );

    // 2. Volume Steps (25% / 50% / 75% / 100%)
    const volY = my + 132;
    ctx.textAlign = 'left';
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('MASTER VOLUME', rowX + 14, volY + 27);
    VOLUME_STEPS.forEach((vol, idx) => {
      const bx = rowX + 240 + idx * 80;
      const bw = 72;
      const bh = 36;
      const active = s.volume === vol && !s.muted;
      const hover = this._registerBtn(`SET_VOL_${idx}`, bx, volY + 4, bw, bh, { volume: vol });
      ctx.fillStyle = active ? '#00F5FF' : hover ? 'rgba(56, 189, 248, 0.24)' : 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = active || hover ? '#00F5FF' : '#334155';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, bx, volY + 4, bw, bh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.fillStyle = active ? '#070A12' : '#E2E8F0';
      ctx.fillText(`${Math.round(vol * 100)}%`, bx + bw / 2, volY + 27);
    });

    // 3. On-Screen Touch Pad (AUTO / ON / OFF)
    const touchLabel =
      s.touchControls === 'on' ? 'ENABLED (ON)' : s.touchControls === 'off' ? 'DISABLED (OFF)' : 'AUTO (TOUCH DEVICES)';
    const touchCol = s.touchControls === 'on' ? '#10B981' : s.touchControls === 'off' ? '#94A3B8' : '#38BDF8';
    this._renderSettingToggleRow('SET_TOUCH', rowX, my + 188, rowW, 'ON-SCREEN TOUCH PAD', touchLabel, touchCol);

    // 4. Colorblind Symbols (^ S D *)
    this._renderSettingToggleRow(
      'SET_COLORBLIND',
      rowX,
      my + 244,
      rowW,
      'COLORBLIND SYMBOLS (^ S D *)',
      s.colorblind ? 'ON' : 'OFF',
      s.colorblind ? '#10B981' : '#94A3B8'
    );

    // 5. Reduced Motion
    this._renderSettingToggleRow(
      'SET_REDUCED',
      rowX,
      my + 300,
      rowW,
      'REDUCED MOTION / GLITCH',
      s.reducedMotion ? 'ON' : 'OFF',
      s.reducedMotion ? '#10B981' : '#94A3B8'
    );

    // Action Buttons
    const btnY = my + 378;
    const isFromTitle = engine.prevStateBeforePause === STATES.TITLE;

    const hResume = this._registerBtn('PAUSE_RESUME', rowX, btnY, rowW, 48);
    this._drawCyberButton(
      rowX,
      btnY,
      rowW,
      48,
      isFromTitle ? 'CLOSE SETTINGS' : 'RESUME HEIST [P / ESC]',
      '#00F5FF',
      hResume,
      true
    );

    if (!isFromTitle) {
      const halfW = (rowW - 16) / 2;
      const hRestart = this._registerBtn('PAUSE_RESTART', rowX, btnY + 62, halfW, 44);
      this._drawCyberButton(rowX, btnY + 62, halfW, 44, 'RESTART FLOOR', '#F97316', hRestart, false);

      const hTitle = this._registerBtn('PAUSE_TITLE', rowX + halfW + 16, btnY + 62, halfW, 44);
      this._drawCyberButton(rowX + halfW + 16, btnY + 62, halfW, 44, 'TITLE SCREEN', '#94A3B8', hTitle, false);
    }

    ctx.restore();
  }

  _renderSettingToggleRow(btnId, x, y, w, label, valueText, valueColor) {
    const ctx = this.ctx;
    const h = 44;
    const hover = this._registerBtn(btnId, x, y, w, h);

    ctx.fillStyle = hover ? 'rgba(30, 41, 59, 0.92)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = hover ? '#00F5FF' : 'rgba(51, 65, 85, 0.8)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(label, x + 14, y + 27);

    // Value badge
    const pillW = 190;
    ctx.fillStyle = valueColor + '22';
    ctx.strokeStyle = valueColor;
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, x + w - pillW - 10, y + 7, pillW, 30, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 11.5px ${FONT_MONO}`;
    ctx.fillStyle = valueColor;
    ctx.fillText(valueText, x + w - pillW / 2 - 10, y + 26);
  }

  // =========================================================================
  // VICTORY SCREEN: ENDING + MINDSET PROFILE + 60-SECOND TIMELINE SYNC
  // =========================================================================
  _renderVictoryScreen(engine) {
    const sum = engine.victorySummary;
    if (!sum) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 15, 0.86)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const mx = 74;
    const my = 32;
    const mw = CANVAS_W - 148;
    const mh = CANVAS_H - 64;

    ctx.fillStyle = 'rgba(10, 15, 28, 0.97)';
    ctx.strokeStyle = sum.ending.color;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#10B981';
    ctx.fillText(`HEIST EXTRACTED  //  ${sum.floorCode}: ${sum.floorName}`, CANVAS_W / 2, my + 34);

    ctx.font = `900 34px ${FONT_DISPLAY}`;
    ctx.fillStyle = sum.ending.color;
    ctx.fillText(`ENDING: ${sum.ending.title}`, CANVAS_W / 2, my + 74);

    ctx.font = `600 14px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(sum.ending.summary, CANVAS_W / 2, my + 100);

    // Top Stats Row
    const stats = [
      { k: 'FINAL SCORE', v: String(sum.score), col: '#FFD166' },
      { k: 'EXTRACT TIME', v: `${sum.elapsedSec.toFixed(2)}s`, col: '#00F5FF' },
      { k: 'LOOPS USED', v: `${sum.loopsUsed}/${MAX_LOOPS}`, col: '#A855F7' },
      { k: 'AI DEJA VU', v: `${sum.dejaVu}%`, col: '#FACC15' },
      { k: 'BONUS SHARDS', v: `${sum.shardsCollected}/${sum.totalShards}`, col: '#38BDF8' },
    ];
    const statW = (mw - 80) / stats.length;
    stats.forEach((st, idx) => {
      const sx = mx + 30 + idx * (statW + 5);
      const sy = my + 120;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.7)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, sx, sy, statW - 5, 58, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(st.k, sx + (statW - 5) / 2, sy + 20);
      ctx.font = `900 20px ${FONT_MONO}`;
      ctx.fillStyle = st.col;
      ctx.fillText(st.v, sx + (statW - 5) / 2, sy + 46);
    });

    // Two Columns: Left = Mindset Profile, Right = 60-Second Timeline Sync Breakdown
    const colY = my + 196;
    const leftW = 420;
    const rightX = mx + 30 + leftW + 22;
    const rightW = mw - 82 - leftW;
    const boxH = 340;

    // LEFT: Mindset Profile
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, mx + 30, colY, leftW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('PSYCHOLOGICAL MINDSET PROFILE', mx + 48, colY + 28);

    sum.mindsetBars.forEach((bar, idx) => {
      const by = colY + 52 + idx * 52;
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.fillText(bar.label, mx + 48, by + 10);
      ctx.textAlign = 'right';
      ctx.fillStyle = bar.color;
      ctx.fillText(`${bar.pct}%`, mx + 30 + leftW - 18, by + 10);

      const bw = leftW - 36;
      ctx.fillStyle = '#070A12';
      roundRectPath(ctx, mx + 48, by + 18, bw, 14, 5);
      ctx.fill();
      ctx.fillStyle = bar.color;
      roundRectPath(ctx, mx + 48, by + 18, (bw * bar.pct) / 100, 14, 5);
      ctx.fill();
    });

    // Real-world mindset takeaway
    ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
    roundRectPath(ctx, mx + 46, colY + 262, leftW - 32, 62, 7);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = '#FDE047';
    const noteLines = wrapText(ctx, `MINDSET INSIGHT: ${sum.ending.mindsetNote}`, leftW - 52);
    noteLines.forEach((l, i) => ctx.fillText(l, mx + 56, colY + 284 + i * 18));

    // RIGHT: 60-Second Timeline Sync Breakdown
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.4)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, rightX, colY, rightW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#C084FC';
    ctx.fillText('60-SECOND TIMELINE SYNC BREAKDOWN', rightX + 18, colY + 28);

    const chartX = rightX + 108;
    const chartW = rightW - 130;
    const chartTop = colY + 52;
    const chartBottom = colY + boxH - 42;

    // 0s..60s vertical grid ticks
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    for (let sec = 0; sec <= 60; sec += 15) {
      const gx = chartX + (sec / 60) * chartW;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, chartTop);
      ctx.lineTo(gx, chartBottom);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.fillText(`${sec}s`, gx, chartBottom + 16);
    }

    // Tracks for each recorded clone + final live run
    const tracks = sum.timelines.slice(0, MAX_LOOPS);
    const rowStep = Math.min(46, Math.floor((chartBottom - chartTop - 10) / Math.max(1, tracks.length)));
    tracks.forEach((tr, idx) => {
      const ty = chartTop + 14 + idx * rowStep;
      ctx.textAlign = 'right';
      ctx.font = `800 10.5px ${FONT_MONO}`;
      ctx.fillStyle = tr.color;
      ctx.fillText(tr.label, chartX - 10, ty + 11);

      // Track backdrop
      ctx.fillStyle = '#070A12';
      roundRectPath(ctx, chartX, ty, chartW, 18, 4);
      ctx.fill();

      // Active sync duration bar
      const barPx = Math.max(6, (tr.endTick / LOOP_TICKS) * chartW);
      ctx.fillStyle = tr.color + '55';
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, chartX, ty, barPx, 18, 4);
      ctx.fill();
      ctx.stroke();

      // Event diamonds along timeline
      for (const ev of tr.events) {
        const ex = chartX + Math.min(1, ev.tick / LOOP_TICKS) * chartW;
        const evCol =
          ev.type === 'EXTRACT'
            ? '#10B981'
            : ev.type === 'LOOT'
              ? '#FFD166'
              : ev.type === 'BETRAYAL' || ev.type === 'CAUGHT'
                ? '#FF2E63'
                : ev.type === 'HACK'
                  ? '#38BDF8'
                  : '#E2E8F0';
        ctx.fillStyle = evCol;
        ctx.beginPath();
        ctx.moveTo(ex, ty + 2);
        ctx.lineTo(ex + 6, ty + 9);
        ctx.lineTo(ex, ty + 16);
        ctx.lineTo(ex - 6, ty + 9);
        ctx.closePath();
        ctx.fill();
      }
    });

    // Event Legend
    ctx.textAlign = 'left';
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('MARKERS:  CYAN=HACK   GOLD=CORE   RED=BETRAYAL/CAUGHT   GREEN=EXTRACT', rightX + 18, colY + boxH - 12);

    // Bottom action buttons
    const btnY = my + mh - 66;
    const btnW = 240;
    const btnH = 46;
    if (sum.hasNextFloor) {
      const x1 = CANVAS_W / 2 - btnW * 1.5 - 16;
      const x2 = CANVAS_W / 2 - btnW * 0.5;
      const x3 = CANVAS_W / 2 + btnW * 0.5 + 16;
      this._drawCyberButton(x1, btnY, btnW, btnH, 'NEXT FLOOR >>', '#10B981', this._registerBtn('VIC_NEXT', x1, btnY, btnW, btnH), true);
      this._drawCyberButton(x2, btnY, btnW, btnH, 'REPLAY FLOOR', '#38BDF8', this._registerBtn('VIC_REPLAY', x2, btnY, btnW, btnH), false);
      this._drawCyberButton(x3, btnY, btnW, btnH, 'FLOOR SELECT', '#A855F7', this._registerBtn('VIC_FLOORS', x3, btnY, btnW, btnH), false);
    } else {
      const x1 = CANVAS_W / 2 - btnW - 12;
      const x2 = CANVAS_W / 2 + 12;
      this._drawCyberButton(x1, btnY, btnW, btnH, 'REPLAY APEX FLOOR', '#00F5FF', this._registerBtn('VIC_REPLAY', x1, btnY, btnW, btnH), true);
      this._drawCyberButton(x2, btnY, btnW, btnH, 'FLOOR SELECT', '#A855F7', this._registerBtn('VIC_FLOORS', x2, btnY, btnW, btnH), false);
    }

    ctx.restore();
  }

  // =========================================================================
  // FAILED SCREEN
  // =========================================================================
  _renderFailedScreen(engine) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(12, 4, 10, 0.84)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const mw = 620;
    const mh = 310;
    const mx = (CANVAS_W - mw) / 2;
    const my = (CANVAS_H - mh) / 2;

    ctx.fillStyle = 'rgba(15, 10, 20, 0.96)';
    ctx.strokeStyle = COLORS.ALERT;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `900 36px ${FONT_DISPLAY}`;
    ctx.fillStyle = COLORS.ALERT;
    ctx.fillText('CHRONO-LINK SEVERED', CANVAS_W / 2, my + 74);

    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.fillStyle = '#FDE68A';
    ctx.fillText(engine.failReason || 'ALL 5 CHRONO-LOOP CHARGES EXHAUSTED', CANVAS_W / 2, my + 114);

    ctx.font = `600 13px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(
      'Tip: Rewind early after holding plates so your Ghost Clones sync cleanly ahead of patrol sweeps.',
      CANVAS_W / 2,
      my + 154
    );

    const bw = 240;
    const bh = 48;
    const by = my + 216;
    const hRetry = this._registerBtn('FAIL_RETRY', CANVAS_W / 2 - bw - 12, by, bw, bh);
    this._drawCyberButton(CANVAS_W / 2 - bw - 12, by, bw, bh, 'RETRY FLOOR', '#00F5FF', hRetry, true);

    const hFloors = this._registerBtn('FAIL_FLOORS', CANVAS_W / 2 + 12, by, bw, bh);
    this._drawCyberButton(CANVAS_W / 2 + 12, by, bw, bh, 'FLOOR SELECT', '#A855F7', hFloors, false);
    ctx.restore();
  }

  // =========================================================================
  // MOBILE PORTRAIT LAYOUT (680 x VH — BIG, CRISP, ZERO-DISTORTION VIEW)
  // =========================================================================
  _renderPortrait(engine, touchActive) {
    const ctx = this.ctx;
    const vw = this.viewW;
    const vh = this.viewH;

    // Luminous backdrop filling portrait stage cleanly
    ctx.drawImage(this.tex.backdropGlow, 0, 0, vw, vh);

    if (engine.state === STATES.TITLE) {
      this._renderPortraitTitle(engine, vw, vh);
      ctx.drawImage(this.tex.vignette, 0, 0, vw, vh);
      return;
    }

    if (engine.state === STATES.FLOOR_SELECT) {
      this._renderPortraitFloorSelect(engine, vw, vh);
      ctx.drawImage(this.tex.vignette, 0, 0, vw, vh);
      return;
    }

    // Live Zoomed Arena + Portrait Top HUD + Bottom Strip
    ctx.save();
    if (engine.screenShake > 0 && !engine.save.data.settings.reducedMotion) {
      ctx.translate((Math.random() - 0.5) * engine.screenShake, (Math.random() - 0.5) * engine.screenShake);
    }
    this._renderPortraitArena(engine, vw, vh);
    this._renderPortraitTopHud(engine, vw);
    this._renderPortraitBottomStrip(engine, vw, vh);
    this._renderPortraitBanner(engine, vw);
    ctx.restore();

    ctx.drawImage(this.tex.vignette, 0, 0, vw, vh);

    // Modals tailored to full readable portrait width
    if (engine.state === STATES.BRIEFING || engine.state === STATES.DIALOGUE) {
      this._renderPortraitDialogue(engine, vw, vh);
    } else if (engine.state === STATES.PAUSED) {
      this._renderScaledOverlay(vw, vh, 640, 540, () => this._renderPauseOverlay(engine));
    } else if (engine.state === STATES.FAILED) {
      this._renderScaledOverlay(vw, vh, 620, 310, () => this._renderFailedScreen(engine));
    } else if (engine.state === STATES.REWINDING) {
      this._renderScaledOverlay(vw, vh, 600, 180, () => this._renderVhsRewindOverlay(engine));
    } else if (engine.state === STATES.VICTORY) {
      this._renderPortraitVictory(engine, vw, vh);
    }
  }

  _renderScaledOverlay(vw, vh, boxW, boxH, drawFn) {
    const ctx = this.ctx;
    const s = Math.min((vw - 24) / boxW, (vh - 24) / boxH);
    const tx = vw / 2 - (CANVAS_W / 2) * s;
    const ty = vh / 2 - (CANVAS_H / 2) * s;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 15, 0.72)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.translate(tx, ty);
    ctx.scale(s, s);
    this._btnXform = { sx: s, sy: s, tx, ty };
    drawFn();
    this._btnXform = { sx: 1, sy: 1, tx: 0, ty: 0 };
    ctx.restore();
  }

  _renderPortraitArena(engine, vw, vh) {
    const floor = engine.floor;
    if (!floor) return;
    const ctx = this.ctx;

    const ax = 8;
    const ay = 98;
    const aw = vw - 16;
    const ah = Math.max(260, vh - ay - 44);

    // Zoom so the FULL 12-row vault height fills the tall portrait arena cleanly (~1.2x-1.5x larger!)
    const zoom = Math.max(1.02, Math.min(1.52, ah / ARENA_H));
    const visWorldW = aw / zoom;
    const visWorldH = ah / zoom;

    const maxCamX = Math.max(0, ARENA_W - visWorldW);
    const maxCamY = Math.max(0, ARENA_H - visWorldH);
    const targetX = Math.max(0, Math.min(maxCamX, engine.player.x - visWorldW * 0.5));
    const targetY = maxCamY > 0 ? Math.max(0, Math.min(maxCamY, engine.player.y - visWorldH * 0.5)) : -(visWorldH - ARENA_H) * 0.5;

    if (engine.tick <= 2) {
      this.camX = targetX;
      this.camY = targetY;
    } else {
      this.camX += (targetX - this.camX) * 0.16;
      this.camY += (targetY - this.camY) * 0.16;
    }

    ctx.save();
    ctx.fillStyle = '#091224';
    ctx.fillRect(ax, ay, aw, ah);
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();

    ctx.translate(ax, ay);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.camX, -this.camY);
    this._renderArenaWorld(engine);
    ctx.restore();

    // Crisp glowing arena bezel
    ctx.save();
    ctx.strokeStyle = 'rgba(64, 224, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ax, ay, aw, ah);
    ctx.restore();
  }

  _renderPortraitTopHud(engine, vw) {
    const ctx = this.ctx;
    const x = 8;
    const y = 8;
    const w = vw - 16;
    const h = 84;

    ctx.save();
    ctx.fillStyle = COLORS.HUD_BG;
    ctx.strokeStyle = COLORS.HUD_BORDER;
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Row 1 Left: 5 Chrono Loop Orbs
    ctx.textAlign = 'left';
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.fillStyle = COLORS.TEXT_MUTED;
    ctx.fillText(`LOOP ${engine.loopNumber}/${MAX_LOOPS}`, x + 14, y + 18);

    const remOrbs = MAX_LOOPS - engine.loopNumber + 1;
    for (let i = 0; i < MAX_LOOPS; i++) {
      const ox = x + 22 + i * 26;
      const oy = y + 36;
      const isLive = i < remOrbs;
      const isCur = i === remOrbs - 1;
      const col = isCur ? (remOrbs === 1 ? '#FF2E63' : '#00F5FF') : isLive ? '#A855F7' : '#1E293B';
      ctx.beginPath();
      ctx.arc(ox, oy, 8, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? col : '#0F172A';
      ctx.fill();
      ctx.strokeStyle = isLive ? '#FFFFFF' : '#334155';
      ctx.lineWidth = isCur ? 2 : 1.1;
      ctx.stroke();
    }

    // Row 1 Center: BIG 60.00 Timer
    const remSec = engine.getRemainingSeconds();
    ctx.textAlign = 'center';
    ctx.font = `900 34px ${FONT_MONO}`;
    ctx.fillStyle = remSec <= 10 ? COLORS.ALERT : '#00F5FF';
    ctx.fillText(remSec.toFixed(2).padStart(5, '0'), vw / 2, y + 38);

    // Row 1 Right: Trust Pill + Pause Button
    const pauseW = 46;
    const pauseH = 40;
    const pauseX = x + w - pauseW - 10;
    const pauseY = y + 8;
    const pHov = this._registerBtn('HUD_PAUSE', pauseX, pauseY, pauseW, pauseH);
    ctx.fillStyle = pHov ? 'rgba(56, 189, 248, 0.28)' : 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = pHov ? '#00F5FF' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pauseX, pauseY, pauseW, pauseH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(pauseX + 16, pauseY + 12, 5, 16);
    ctx.fillRect(pauseX + 25, pauseY + 12, 5, 16);

    // Compact Deja Vu bar left of Pause
    const dv = Math.round(engine.dejaVu);
    const dvCol = dv >= DEJA_VU_IGNORE_DECOY_THRESHOLD ? COLORS.ALERT : dv >= DEJA_VU_GLANCE_THRESHOLD ? COLORS.SUSPICION : '#A855F7';
    const dvW = 136;
    const dvX = pauseX - dvW - 12;
    ctx.textAlign = 'left';
    ctx.font = `800 10.5px ${FONT_MONO}`;
    ctx.fillStyle = dvCol;
    ctx.fillText(`DEJA VU ${dv}%`, dvX, y + 20);
    ctx.fillStyle = '#0F172A';
    roundRectPath(ctx, dvX, y + 26, dvW, 10, 4);
    ctx.fill();
    if (dv > 0) {
      ctx.fillStyle = dvCol;
      roundRectPath(ctx, dvX, y + 26, Math.max(6, (dvW * dv) / 100), 10, 4);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, dvX, y + 26, dvW, 10, 4);
    ctx.stroke();

    // Row 2: Objective + Trust Pill
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = engine.trustPillColor;
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, x + w - 166, y + 54, 156, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `800 10.5px ${FONT_MONO}`;
    ctx.fillStyle = engine.trustPillColor;
    ctx.fillText(engine.trustPillLabel, x + w - 88, y + 69);

    ctx.textAlign = 'left';
    ctx.font = `800 12px ${FONT_MONO}`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(engine.getCurrentObjective(), x + 14, y + 69);
    ctx.restore();
  }

  _renderPortraitBottomStrip(engine, vw, vh) {
    const ctx = this.ctx;
    const x = 8;
    const y = vh - 38;
    const w = vw - 16;
    const h = 32;

    ctx.save();
    ctx.fillStyle = COLORS.HUD_BG;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `800 11.5px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(`${engine.floor.code} // ${engine.floor.name}`, x + 12, y + 20);

    let cx = x + w - 306;
    for (let i = 0; i < MAX_LOOPS - 1; i++) {
      const st = CLONE_STYLES[i];
      const clone = engine.activeClones[i];
      const alive = Boolean(clone && clone.active && !clone.shattered);
      ctx.fillStyle = alive ? `rgba(${st.rgb}, 0.22)` : 'rgba(15, 23, 42, 0.75)';
      ctx.strokeStyle = alive ? st.color : '#334155';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, cx, y + 5, 68, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.fillStyle = alive ? st.color : '#64748B';
      const lbl = !clone ? `SLOT #${i + 1}` : clone.shattered ? `#${i + 1} LOST` : clone.syncEnded ? `#${i + 1} END` : `#${i + 1} SYNC`;
      ctx.fillText(lbl, cx + 34, y + 20);
      cx += 74;
    }
    ctx.restore();
  }

  _renderPortraitBanner(engine, vw) {
    if (engine.bannerTicks <= 0 || !engine.bannerText) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.min(1, engine.bannerTicks / 24);
    ctx.font = `800 12px ${FONT_MONO}`;
    const w = Math.min(vw - 32, ctx.measureText(engine.bannerText).width + 28);
    const bx = vw / 2 - w / 2;
    const by = 106;
    ctx.fillStyle = 'rgba(7, 12, 24, 0.94)';
    ctx.strokeStyle = engine.bannerColor;
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, bx, by, w, 30, 6);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = engine.bannerColor;
    ctx.fillText(engine.bannerText, vw / 2, by + 19);
    ctx.restore();
  }

  _renderPortraitTitle(engine, vw, vh) {
    const ctx = this.ctx;
    const t = engine.uiTick * 0.02;
    ctx.save();
    for (let r = 0; r < Math.ceil(vh / TILE_SIZE); r++) {
      for (let c = 0; c < Math.ceil(vw / TILE_SIZE); c++) {
        ctx.drawImage(this.tex.floors[(c + r) & 3], c * TILE_SIZE, r * TILE_SIZE);
      }
    }
    ctx.fillStyle = 'rgba(11, 20, 41, 0.54)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(this.tex.backdropGlow, 0, 0, vw, vh);
    ctx.restore();

    this._drawBloom('cyan', vw / 2, 165, 190, 0.30);

    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('CYBER-NOIR TIME-LOOP STEALTH HEIST', vw / 2, 62);

    ctx.font = `900 66px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#00F5FF';
    ctx.fillText('60 SECONDS', vw / 2, 146);
    ctx.font = `900 52px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('TO BETRAYAL', vw / 2, 204);

    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText('REWIND TIME • SYNC 4 GHOST CLONES • OUTPLAY AI', vw / 2, 244);

    // 3 Holographic Portraits
    const trio = [
      { key: 'VEX', label: 'VEX // BROKER', col: '#F97316', x: vw / 2 - 190 },
      { key: 'CHRONO', label: 'CHRONO', col: '#00F5FF', x: vw / 2 },
      { key: 'MIRA', label: 'MIRA // INSIDER', col: '#EC4899', x: vw / 2 + 190 },
    ];
    for (const item of trio) {
      const fy = Math.sin(t * 2 + item.x * 0.01) * 3;
      ctx.drawImage(this.tex.portraits[item.key], item.x - 42, 276 + fy);
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.fillStyle = item.col;
      ctx.fillText(item.label, item.x, 382 + fy);
    }

    // Large Thumb-Friendly Full-Width Buttons
    const bw = vw - 88;
    const bx = 44;
    const by0 = Math.min(vh - 300, 424);
    this._drawCyberButton(bx, by0, bw, 62, 'START HEIST (FLOOR 01)', '#00F5FF', this._registerBtn('TITLE_START', bx, by0, bw, 62), true);
    this._drawCyberButton(bx, by0 + 78, bw, 56, 'SELECT FLOOR (01 - 03)', '#A855F7', this._registerBtn('TITLE_FLOORS', bx, by0 + 78, bw, 56), false);
    this._drawCyberButton(bx, by0 + 148, bw, 50, 'AUDIO & TOUCH SETTINGS', '#38BDF8', this._registerBtn('TITLE_SETTINGS', bx, by0 + 148, bw, 50), false);

    const prog = engine.save.data.progress;
    ctx.font = `700 12.5px ${FONT_MONO}`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(`ENDINGS: ${prog.endingsUnlocked.length}/4  •  CLEARED: ${prog.totalHeistsWon}  •  REWINDS: ${prog.totalRewinds}`, vw / 2, by0 + 230);

    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillStyle = '#7DD3FC';
    ctx.fillText('WALK TO [A] -> PRESS A -> CLONES AUTO-OPEN -> EXTRACT!', vw / 2, by0 + 258);
    ctx.restore();
  }

  _renderPortraitFloorSelect(engine, vw, vh) {
    const ctx = this.ctx;
    const floors = getFloorSummaries();
    const prog = engine.save.data.progress;
    const accents = ['#F97316', '#EC4899', '#00F5FF'];
    const portraits = ['VEX', 'MIRA', 'CHRONO'];
    const subs = [
      'Plate P1 -> D1. Hack T1 -> Laser L1. Outplay VEX.',
      'T1 -> Exit D2, T2 -> L1. Honor or betray MIRA.',
      'Dual-lock Exit D3, 3 Guards & live Comms Standoff.',
    ];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('3 HANDCRAFTED HEIST FLOORS', vw / 2, 42);
    ctx.font = `900 36px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText('SELECT HEIST FLOOR', vw / 2, 84);

    const cw = vw - 48;
    const cx = 24;
    const availH = vh - 190;
    const ch = Math.min(182, Math.floor((availH - 28) / 3));
    const startY = 108;

    floors.forEach((f, idx) => {
      const cy = startY + idx * (ch + 14);
      const acc = accents[idx];
      const hov = this._registerBtn(`FLOOR_${idx}`, cx, cy, cw, ch, { floorIndex: idx });

      ctx.fillStyle = hov ? 'rgba(22, 34, 62, 0.96)' : 'rgba(13, 21, 40, 0.94)';
      ctx.strokeStyle = hov ? '#00F5FF' : acc;
      ctx.lineWidth = hov ? 2.6 : 2;
      roundRectPath(ctx, cx, cy, cw, ch, 12);
      ctx.fill();
      ctx.stroke();

      ctx.drawImage(this.tex.portraits[portraits[idx]], cx + 18, cy + (ch - 84) / 2);
      ctx.textAlign = 'left';
      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = acc;
      ctx.fillText(`${f.code}  •  ${f.guardsCount} GUARD${f.guardsCount > 1 ? 'S' : ''}  •  PAR ${f.parTime}s`, cx + 118, cy + 34);
      ctx.font = `900 22px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(f.name, cx + 118, cy + 64);
      ctx.font = `600 14px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(subs[idx], cx + 118, cy + 92);

      const bs = prog.bestScores[idx] || 0;
      const bt = prog.bestTimes[idx] || 0;
      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = bs > 0 ? '#FFD166' : '#64748B';
      ctx.fillText(`BEST: ${bs > 0 ? bs : '---'}  •  TIME: ${bt > 0 ? bt.toFixed(2) + 's' : '---'}`, cx + 118, cy + ch - 22);

      // Right Play Pill
      ctx.fillStyle = hov ? '#00F5FF' : acc + '2E';
      ctx.strokeStyle = hov ? '#00F5FF' : acc;
      roundRectPath(ctx, cx + cw - 118, cy + ch - 52, 100, 36, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 14px ${FONT_MONO}`;
      ctx.fillStyle = hov ? '#070A12' : '#F8FAFC';
      ctx.fillText('PLAY >>', cx + cw - 68, cy + ch - 29);
    });

    const by = vh - 66;
    this._drawCyberButton(vw / 2 - 140, by, 280, 48, 'BACK TO TITLE', '#94A3B8', this._registerBtn('FLOOR_BACK', vw / 2 - 140, by, 280, 48), false);
    ctx.restore();
  }

  _renderPortraitDialogue(engine, vw, vh) {
    const dlg = engine.activeDialogue;
    if (!dlg) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 18, 0.80)';
    ctx.fillRect(0, 0, vw, vh);

    const mx = 16;
    const mw = vw - 32;
    const mh = Math.min(vh - 28, 690);
    const my = Math.max(14, (vh - mh) / 2);

    ctx.fillStyle = 'rgba(11, 18, 34, 0.97)';
    ctx.strokeStyle = dlg.accent;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.fillStyle = dlg.accent + '26';
    roundRectPath(ctx, mx + 2, my + 2, mw - 4, 44, 12);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 15px ${FONT_MONO}`;
    ctx.fillStyle = dlg.accent;
    ctx.fillText(dlg.header, mx + 18, my + 30);

    // Portrait + Speaker + LARGE readable body text
    const portrait = this.tex.portraits[dlg.speaker] || this.tex.portraits.CHRONO;
    ctx.drawImage(portrait, mx + 18, my + 60);

    ctx.font = `800 14px ${FONT_MONO}`;
    ctx.fillStyle = dlg.accent;
    ctx.fillText(dlg.speakerTitle, mx + 118, my + 78);

    ctx.font = `600 17.5px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F8FAFC';
    const bodyLines = wrapText(ctx, dlg.body, mw - 138);
    bodyLines.forEach((line, i) => ctx.fillText(line, mx + 118, my + 106 + i * 24));

    // MINDSET CUE Callout
    const cueY = Math.max(my + 162, my + 118 + bodyLines.length * 24);
    ctx.font = `700 14.5px ${FONT_MONO}`;
    const cueLines = wrapText(ctx, dlg.mindsetCue, mw - 56);
    const cueH = Math.max(64, cueLines.length * 21 + 22);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.11)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, mx + 18, cueY, mw - 36, cueH, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    cueLines.forEach((line, i) => ctx.fillText(line, mx + 30, cueY + 24 + i * 21));

    // Big Easy-To-Tap Choice Cards
    const chTop = cueY + cueH + 16;
    const availCh = my + mh - chTop - 16;
    const chGap = 12;
    const chH = Math.min(92, Math.floor((availCh - chGap * (dlg.choices.length - 1)) / dlg.choices.length));

    dlg.choices.forEach((ch, idx) => {
      const cy = chTop + idx * (chH + chGap);
      const hov = this._registerBtn(`DLG_CHOICE_${idx}`, mx + 18, cy, mw - 36, chH, { choiceIndex: idx });

      ctx.fillStyle = hov ? 'rgba(30, 46, 74, 0.98)' : 'rgba(16, 26, 48, 0.94)';
      ctx.strokeStyle = hov ? '#00F5FF' : ch.tagColor;
      ctx.lineWidth = hov ? 2.6 : 1.8;
      roundRectPath(ctx, mx + 18, cy, mw - 36, chH, 10);
      ctx.fill();
      ctx.stroke();

      // Number badge
      ctx.fillStyle = hov ? '#00F5FF' : ch.tagColor + '38';
      roundRectPath(ctx, mx + 30, cy + (chH - 40) / 2, 40, 40, 8);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = `900 20px ${FONT_MONO}`;
      ctx.fillStyle = hov ? '#070A12' : '#F8FAFC';
      ctx.fillText(ch.key, mx + 50, cy + chH / 2 + 7);

      // Label + sub
      ctx.textAlign = 'left';
      ctx.font = `800 17px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(ch.label, mx + 82, cy + 32);

      ctx.font = `600 13.5px ${FONT_MONO}`;
      ctx.fillStyle = '#CBD5E1';
      const subLines = wrapText(ctx, ch.sub, mw - 216);
      subLines.slice(0, 2).forEach((l, li) => ctx.fillText(l, mx + 82, cy + 54 + li * 17));

      // Tag pill
      ctx.fillStyle = ch.tagColor + '2A';
      ctx.strokeStyle = ch.tagColor;
      ctx.lineWidth = 1.3;
      roundRectPath(ctx, mx + mw - 134, cy + (chH - 30) / 2, 104, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `800 11.5px ${FONT_MONO}`;
      ctx.fillStyle = ch.tagColor;
      ctx.fillText(ch.tag, mx + mw - 82, cy + chH / 2 + 4);
    });
    ctx.restore();
  }

  _renderPortraitVictory(engine, vw, vh) {
    const sum = engine.victorySummary;
    if (!sum) return;
    const ctx = this.ctx;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 18, 0.88)';
    ctx.fillRect(0, 0, vw, vh);

    const mx = 16;
    const my = 16;
    const mw = vw - 32;
    const mh = vh - 32;

    ctx.fillStyle = 'rgba(11, 18, 34, 0.97)';
    ctx.strokeStyle = sum.ending.color;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, mx, my, mw, mh, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#10B981';
    ctx.fillText(`EXTRACTED // ${sum.floorCode}: ${sum.floorName}`, vw / 2, my + 30);

    ctx.font = `900 30px ${FONT_DISPLAY}`;
    ctx.fillStyle = sum.ending.color;
    ctx.fillText(`ENDING: ${sum.ending.title}`, vw / 2, my + 66);

    ctx.font = `600 14px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#E2E8F0';
    wrapText(ctx, sum.ending.summary, mw - 40).slice(0, 2).forEach((l, i) => ctx.fillText(l, vw / 2, my + 92 + i * 20));

    // Stats Row
    const stats = [
      { k: 'SCORE', v: String(sum.score), col: '#FFD166' },
      { k: 'TIME', v: `${sum.elapsedSec.toFixed(1)}s`, col: '#00F5FF' },
      { k: 'LOOPS', v: `${sum.loopsUsed}/${MAX_LOOPS}`, col: '#A855F7' },
      { k: 'DEJA VU', v: `${sum.dejaVu}%`, col: '#FACC15' },
    ];
    const sw = (mw - 48) / stats.length;
    stats.forEach((st, i) => {
      const sx = mx + 18 + i * (sw + 4);
      ctx.fillStyle = 'rgba(15, 25, 48, 0.92)';
      roundRectPath(ctx, sx, my + 132, sw - 4, 56, 8);
      ctx.fill();
      ctx.font = `700 10.5px ${FONT_MONO}`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(st.k, sx + (sw - 4) / 2, my + 151);
      ctx.font = `900 20px ${FONT_MONO}`;
      ctx.fillStyle = st.col;
      ctx.fillText(st.v, sx + (sw - 4) / 2, my + 177);
    });

    // Mindset Profile Bars
    const mpY = my + 204;
    ctx.fillStyle = 'rgba(15, 25, 48, 0.85)';
    roundRectPath(ctx, mx + 18, mpY, mw - 36, 194, 10);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('PSYCHOLOGICAL MINDSET PROFILE', mx + 32, mpY + 24);
    sum.mindsetBars.forEach((bar, i) => {
      const by = mpY + 42 + i * 36;
      ctx.font = `700 11.5px ${FONT_MONO}`;
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.fillText(bar.label, mx + 32, by + 10);
      ctx.textAlign = 'right';
      ctx.fillStyle = bar.color;
      ctx.fillText(`${bar.pct}%`, mx + mw - 32, by + 10);
      const bw = mw - 64;
      ctx.fillStyle = '#070A12';
      roundRectPath(ctx, mx + 32, by + 15, bw, 11, 4);
      ctx.fill();
      ctx.fillStyle = bar.color;
      roundRectPath(ctx, mx + 32, by + 15, (bw * bar.pct) / 100, 11, 4);
      ctx.fill();
    });

    // 60-Second Timeline Sync Breakdown
    const tlY = mpY + 208;
    const tlH = Math.max(145, my + mh - tlY - 82);
    ctx.fillStyle = 'rgba(15, 25, 48, 0.85)';
    roundRectPath(ctx, mx + 18, tlY, mw - 36, tlH, 10);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#C084FC';
    ctx.fillText('60-SECOND TIMELINE SYNC BREAKDOWN', mx + 32, tlY + 24);

    const chartX = mx + 116;
    const chartW = mw - 148;
    const tracks = sum.timelines.slice(0, MAX_LOOPS);
    const stepY = Math.min(34, Math.floor((tlH - 42) / Math.max(1, tracks.length)));
    tracks.forEach((tr, i) => {
      const ty = tlY + 38 + i * stepY;
      ctx.textAlign = 'right';
      ctx.font = `800 10.5px ${FONT_MONO}`;
      ctx.fillStyle = tr.color;
      ctx.fillText(tr.label, chartX - 10, ty + 12);
      ctx.fillStyle = '#070A12';
      roundRectPath(ctx, chartX, ty, chartW, 16, 4);
      ctx.fill();
      const bpx = Math.max(6, (tr.endTick / LOOP_TICKS) * chartW);
      ctx.fillStyle = tr.color + '66';
      ctx.strokeStyle = tr.color;
      roundRectPath(ctx, chartX, ty, bpx, 16, 4);
      ctx.fill();
      ctx.stroke();
    });

    // Action Buttons
    const by = my + mh - 64;
    const bw = (mw - 48) / 2;
    if (sum.hasNextFloor) {
      this._drawCyberButton(mx + 18, by, bw, 48, 'NEXT FLOOR >>', '#10B981', this._registerBtn('VIC_NEXT', mx + 18, by, bw, 48), true);
      this._drawCyberButton(mx + 30 + bw, by, bw, 48, 'REPLAY FLOOR', '#38BDF8', this._registerBtn('VIC_REPLAY', mx + 30 + bw, by, bw, 48), false);
    } else {
      this._drawCyberButton(mx + 18, by, bw, 48, 'REPLAY APEX', '#00F5FF', this._registerBtn('VIC_REPLAY', mx + 18, by, bw, 48), true);
      this._drawCyberButton(mx + 30 + bw, by, bw, 48, 'FLOOR SELECT', '#A855F7', this._registerBtn('VIC_FLOORS', mx + 30 + bw, by, bw, 48), false);
    }
    ctx.restore();
  }

  _drawCyberButton(x, y, w, h, label, accent, hover, primary) {
    const ctx = this.ctx;
    ctx.save();
    if (hover || primary) {
      ctx.fillStyle = hover ? accent : accent + '2E';
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    }
    ctx.strokeStyle = hover ? '#FFFFFF' : accent;
    ctx.lineWidth = hover ? 2.2 : 1.7;
    roundRectPath(ctx, x, y, w, h, 9);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `800 14px ${FONT_MONO}`;
    ctx.fillStyle = hover ? '#070A12' : '#F8FAFC';
    ctx.fillText(label, x + w / 2, y + h / 2 + 5);
    ctx.restore();
  }
}
