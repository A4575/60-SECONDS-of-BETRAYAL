// Deterministic 60Hz Heist Engine
// Strict FSM, Ghost Clone quantized recorder/replayer, 9px corner-slide AABB physics,
// safe door push-out, wall/door-blocked raycast vision cones, Adaptive Deja Vu AI, & Betrayal logic

import {
  ACT,
  CLONE_STYLES,
  CORNER_SLIDE_PX,
  DECOY_ALERT_RADIUS,
  DECOY_COOLDOWN_TICKS,
  DECOY_MEMORY_RADIUS,
  DEJA_VU_CLONE_SHATTER,
  DEJA_VU_GLANCE_THRESHOLD,
  DEJA_VU_IGNORE_DECOY_THRESHOLD,
  DEJA_VU_PER_REWIND,
  DEJA_VU_TRIPWIRE_THRESHOLD,
  DISARM_DURATION_TICKS,
  FAST_HACK_TICKS,
  FIXED_DT,
  GRID_COLS,
  GRID_ROWS,
  GUARD_CAPTURE_DIST,
  GUARD_CHASE_SPEED,
  GUARD_FOV_DEG,
  GUARD_INVESTIGATE_SPEED,
  GUARD_PATROL_SPEED,
  GUARD_RADIUS,
  GUARD_VISION_RANGE,
  HACK_DURATION_TICKS,
  INTERACT_RANGE,
  LOOP_TICKS,
  MAX_LOOPS,
  PLATE_GRACE_TICKS,
  PLATE_RADIUS,
  PLAYER_RADIUS,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  REWIND_ANIM_TICKS,
  SPRINT_NOISE_RADIUS,
  STATES,
  TILE_SIZE,
  TRIPWIRE_DISARM_RANGE,
  TRIPWIRE_TRIGGER_RADIUS,
} from './config.js';
import { getFloorCount, instantiateFloor, tileCenter } from './levels.js';
import {
  buildMindsetBars,
  evaluateEnding,
  getBriefingDialogue,
  getMidHeistCommsDialogue,
} from './dialogue.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDiff(a, b) {
  return Math.abs(normalizeAngle(a - b));
}

function moveAngleToward(cur, target, maxStep) {
  const diff = normalizeAngle(target - cur);
  if (Math.abs(diff) <= maxStep) return target;
  return normalizeAngle(cur + Math.sign(diff) * maxStep);
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export class GameEngine {
  constructor(audio, saveManager) {
    this.audio = audio;
    this.save = saveManager;

    this.state = STATES.TITLE;
    this.prevStateBeforePause = STATES.PLAYING;
    this.uiTick = 0; // monotonic visual tick for menus/animations
    this.useNumericSteps = false; // true on Laptop/PC (1,2,3,4), false on Mobile (A,B,C,D)

    // Floor & Run state
    this.floorIndex = 0;
    this.floor = null;
    this.loopNumber = 1; // 1..MAX_LOOPS
    this.tick = 0; // 0..LOOP_TICKS-1
    this.dejaVu = 0; // 0..100
    this.investigatedDecoys = []; // persists across loops on this floor for >=65% Deja Vu memory
    this.cloneRecordings = []; // up to 4 recordings: { id, style, frames: [[x10,y10,deg,mask],...], events: [...] }
    this.activeClones = []; // runtime clone instances for current loop
    this.currentRecording = [];
    this.currentEvents = [];
    this.loopTimelines = []; // finalized + live loop summaries for 60s Timeline Sync Breakdown

    // Mindset & Narrative flags (persist across loops of current floor, reset on fresh floor start)
    this.mindset = { trust: 0, paranoia: 0, deception: 0, ruthless: 0, solo: 0 };
    this.runFlags = {};
    this.trustPillLabel = 'NEUTRAL';
    this.trustPillColor = '#38BDF8';
    this.activeDialogue = null;
    this.pendingBetrayalTimer = 0; // countdown ticks until VEX backdoor springs

    // Live player state (with realistic acceleration, smooth turning, & articulated stride)
    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: 0,
      stride: 0,
      speedNorm: 0,
      moving: false,
      sprinting: false,
      decoyCooldown: 0,
      useHeldPrev: false,
      decoyHeldPrev: false,
      interactTarget: null, // { type, id, label, actionText, progress }
      hasVaultCore: false,
      shardsCollected: 0,
      shardBonus: 0,
    };

    // Rewind transition & FX
    this.rewindTicks = 0;
    this.rewindReason = '';
    this.failReason = '';
    this.screenShake = 0;
    this.glitchFlash = 0;
    this.bannerText = '';
    this.bannerColor = '#00F5FF';
    this.bannerTicks = 0;

    // Visual effects pools
    this.particles = [];
    this.ripples = [];
    this.floatingTexts = [];

    // Victory debrief snapshot
    this.victorySummary = null;
  }

  // =========================================================================
  // HIGH-LEVEL FLOW TRANSITIONS
  // =========================================================================
  goToTitle() {
    this.state = STATES.TITLE;
    this.activeDialogue = null;
    this.audio.play('ui_cancel');
  }

  openFloorSelect() {
    this.state = STATES.FLOOR_SELECT;
    this.audio.play('ui_confirm');
  }

  startFloor(floorIndex) {
    this.floorIndex = clamp(floorIndex, 0, getFloorCount() - 1);
    this.loopNumber = 1;
    this.dejaVu = 0;
    this.investigatedDecoys = [];
    this.cloneRecordings = [];
    this.loopTimelines = [];
    this.mindset = { trust: 0, paranoia: 0, deception: 0, ruthless: 0, solo: 0 };
    this.runFlags = {
      vexFastBypass: false,
      vexAudited: false,
      vexBluffed: false,
      vexBetrayed: false,
      vexPurged: false,
      miraDeal: 'none', // 'none' | 'honor' | 'solo' | 'extort'
      miraRetaliated: false,
      guardLagActive: false,
      standoffChoice: 'NONE', // 'NONE' | 'FRAME_VEX' | 'ALLY_MIRA' | 'SOLO'
      soloPrep: false,
    };
    this.trustPillLabel = 'UNDECIDED';
    this.trustPillColor = '#94A3B8';
    this.victorySummary = null;
    this.failReason = '';

    // Instantiate preview floor behind briefing
    this._resetLoopInstance(false);
    this.activeDialogue = getBriefingDialogue(this.floorIndex);
    this.state = STATES.BRIEFING;
    this.audio.play('ui_confirm');
  }

  pauseGame() {
    if (this.state === STATES.PLAYING || this.state === STATES.DIALOGUE) {
      this.prevStateBeforePause = this.state;
      this.state = STATES.PAUSED;
      this.audio.play('ui_move');
    }
  }

  resumeGame() {
    if (this.state === STATES.PAUSED) {
      this.state = this.prevStateBeforePause;
      this.audio.play('ui_confirm');
    }
  }

  // =========================================================================
  // DIALOGUE & MINDSET CHOICE HANDLER (BRIEFING + MID-HEIST COMMS)
  // =========================================================================
  selectDialogueChoice(choiceIndex) {
    if (!this.activeDialogue) return;
    const choice = this.activeDialogue.choices[choiceIndex];
    if (!choice) return;

    this._applyMindset(choice.mindset);

    const id = choice.id;
    let isBriefing = this.state === STATES.BRIEFING;

    switch (id) {
      // --- FLOOR 1 BRIEFING ---
      case 'F1_TRUST_VEX':
        this.runFlags.vexFastBypass = true;
        this._setTrustPill('VEX: FAST-BYPASS', '#F97316');
        this.audio.play('ui_confirm');
        break;
      case 'F1_AUDIT_VEX':
        this.runFlags.vexAudited = true;
        this.runFlags.vexPurged = true;
        this._setTrustPill('VEX: AUDITED', '#38BDF8');
        this.audio.play('hack_done');
        break;
      case 'F1_BLUFF_VEX':
        this.runFlags.vexBluffed = true;
        this.runFlags.vexPurged = true;
        this._setTrustPill('VEX: BLUFFED', '#A855F7');
        this.audio.play('decoy');
        break;

      // --- FLOOR 1 COMMS ---
      case 'F1_COMMS_PURGE':
        this.runFlags.vexPurged = true;
        this.runFlags.vexFastBypass = false;
        this.pendingBetrayalTimer = 0;
        for (const t of this.floor.terminals) {
          t.backdoorPurged = true;
        }
        this._setTrustPill('BACKDOOR PURGED', '#38BDF8');
        this._showBanner('VEX BACKDOOR PURGED — TERMINAL T1 CLEAN!', '#38BDF8', 150);
        this._recordEvent('HACK', 'PURGED VEX');
        this.audio.play('hack_done');
        break;
      case 'F1_COMMS_SPOOF_G1':
        this.runFlags.vexBluffed = true;
        this._applyFloorGuardDirectives();
        this._setTrustPill('G1 SPOOFED', '#A855F7');
        this._showBanner('SPOOFED TELEMETRY — GUARD G1 LURED NORTH!', '#A855F7', 150);
        this._recordEvent('DECOY', 'BLUFFED G1');
        this.audio.play('decoy');
        break;

      // --- FLOOR 2 BRIEFING ---
      case 'F2_HONOR_MIRA':
        this.runFlags.miraDeal = 'honor';
        this._setTrustPill('MIRA: 50/50 PACT', '#10B981');
        this.audio.play('ui_confirm');
        break;
      case 'F2_SOLO':
        this.runFlags.miraDeal = 'solo';
        this._setTrustPill('SOLO OPERATOR', '#A855F7');
        this.audio.play('ui_confirm');
        break;
      case 'F2_EXTORT_MIRA':
        this.runFlags.miraDeal = 'extort';
        this.runFlags.guardLagActive = true;
        this._setTrustPill('MIRA: LEVERAGED', '#FF2E63');
        this.audio.play('suspicion');
        break;

      // --- FLOOR 2 COMMS ---
      case 'F2_COMMS_ACCEPT_DEAL':
        if (!this.runFlags.miraRetaliated) {
          this.runFlags.miraDeal = 'honor';
          this._applyFloorLaserDirectives();
          this._setTrustPill('MIRA: 50/50 PACT', '#10B981');
          this._showBanner('MIRA PACT ACTIVE — VAULT LASER L1 DISABLED!', '#10B981', 150);
          this._recordEvent('HACK', 'MIRA L1 OFF');
          this.audio.play('hack_done');
        }
        break;
      case 'F2_COMMS_SCRAMBLE':
        for (const g of this.floor.guards) {
          g.state = 'PATROL';
          g.detection = 0;
          g.barkText = 'Comms static?! Resuming patrol...';
          g.barkTicks = 130;
        }
        this._showBanner('MIRA UPLINK SCRAMBLED — GUARDS RESET!', '#FF2E63', 140);
        this._recordEvent('DECOY', 'SCRAMBLED');
        this.audio.play('decoy');
        break;

      // --- FLOOR 3 BRIEFING ---
      case 'F3_PREP_FRAME':
        this._setTrustPill('PREP: FRAME VEX', '#38BDF8');
        this.audio.play('ui_confirm');
        break;
      case 'F3_PREP_MIRA':
        this._setTrustPill('PREP: MIRA LINK', '#10B981');
        this.audio.play('ui_confirm');
        break;
      case 'F3_PREP_SOLO':
        this.runFlags.soloPrep = true;
        this._setTrustPill('DARK SOLO', '#A855F7');
        this.audio.play('ui_confirm');
        break;

      // --- FLOOR 3 COMMS STANDOFF ---
      case 'F3_FRAME_VEX':
        this.runFlags.standoffChoice = 'FRAME_VEX';
        this._applyFloorDoorDirectives();
        this._applyFloorGuardDirectives();
        this._setTrustPill('VEX FRAMED', '#38BDF8');
        this._showBanner('200 IQ COUNTER-TRAP: G1 DIVERTED & EXIT D3 OVERRIDDEN!', '#38BDF8', 180);
        this._recordEvent('BETRAYAL', 'FRAMED VEX');
        this.audio.play('hack_done');
        this.glitchFlash = 14;
        break;
      case 'F3_ALLY_MIRA':
        this.runFlags.standoffChoice = 'ALLY_MIRA';
        this._applyFloorGuardDirectives();
        this._setTrustPill('MIRA ALLIANCE', '#10B981');
        this._showBanner('MIRA VISOR JAM: GUARD G3 STALLED!', '#10B981', 170);
        this._recordEvent('HACK', 'STALLED G3');
        this.audio.play('hack_done');
        break;
      case 'F3_GO_SOLO':
        this.runFlags.standoffChoice = 'SOLO';
        this._setTrustPill('100% SOLO', '#A855F7');
        this._showBanner('LINKS SEVERED — 100% SOLO PHANTOM MODE (+1500)!', '#A855F7', 165);
        this._recordEvent('HACK', 'SOLO MODE');
        this.audio.play('ui_confirm');
        break;

      default:
        this.audio.play('ui_cancel');
        break;
    }

    this.activeDialogue = null;
    if (isBriefing) {
      this._resetLoopInstance(true);
      this.state = STATES.PLAYING;
      this._showBanner(`${this.floor.code}: ${this.floor.name} — LOOP 1/${MAX_LOOPS}`, '#00F5FF', 160);
    } else {
      this.state = STATES.PLAYING;
    }
  }

  _applyMindset(delta) {
    if (!delta) return;
    for (const key of Object.keys(this.mindset)) {
      if (typeof delta[key] === 'number') {
        this.mindset[key] += delta[key];
      }
    }
  }

  _setTrustPill(label, color) {
    this.trustPillLabel = label;
    this.trustPillColor = color;
  }

  // =========================================================================
  // LOOP INSTANTIATION & REWIND ENGINE
  // =========================================================================
  _resetLoopInstance(applyFlags = true) {
    this.floor = instantiateFloor(this.floorIndex);
    this.tick = 0;
    this.currentRecording = [];
    this.currentEvents = [];
    this.pendingBetrayalTimer = 0;
    this.particles = [];
    this.ripples = [];
    this.floatingTexts = [];

    this.player.x = this.floor.spawn.x;
    this.player.y = this.floor.spawn.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.facing = 0;
    this.player.stride = 0;
    this.player.speedNorm = 0;
    this.player.moving = false;
    this.player.sprinting = false;
    this.player.decoyCooldown = 0;
    this.player.useHeldPrev = false;
    this.player.decoyHeldPrev = false;
    this.player.interactTarget = null;
    this.player.hasVaultCore = false;
    this.player.shardsCollected = 0;
    this.player.shardBonus = 0;

    // Instantiate holographic Ghost Clones (#1..#4) from saved recordings
    this.activeClones = this.cloneRecordings.map((rec, idx) => {
      const first = rec.frames[0] || [Math.round(this.floor.spawn.x * 10), Math.round(this.floor.spawn.y * 10), 0, 0];
      return {
        id: idx + 1,
        style: CLONE_STYLES[idx],
        frames: rec.frames,
        x: first[0] / 10,
        y: first[1] / 10,
        facing: (first[2] * Math.PI) / 180,
        actionMask: first[3],
        active: true,
        shattered: false,
        syncEnded: false,
      };
    });

    if (applyFlags) {
      this._applyFloorLaserDirectives();
      this._applyFloorDoorDirectives();
      this._applyFloorGuardDirectives();
    }

    // Spawn Adaptive Deja Vu Chrono-Tripwires on Loops 3-5 with >=45% Deja Vu
    if (this.loopNumber >= 3 && this.dejaVu >= DEJA_VU_TRIPWIRE_THRESHOLD && this.cloneRecordings.length > 0) {
      this._spawnChronoTripwires();
    }

    // Compute initial vision cones so frame 0 renders crisply
    this._updateAllGuardVisionCones();
  }

  _applyFloorLaserDirectives() {
    if (!this.floor) return;
    if (this.floorIndex === 1) {
      const l1 = this.floor.lasers.find((l) => l.id === 'L1');
      if (l1) {
        if (this.runFlags.miraDeal === 'honor' && !this.runFlags.miraRetaliated) {
          l1.miraOverride = true;
          l1.active = false;
        } else {
          l1.miraOverride = false;
          l1.active = !this._isLaserDisabledBySource(l1);
        }
      }
    }
  }

  _applyFloorDoorDirectives() {
    if (!this.floor) return;
    if (this.floorIndex === 2 && this.runFlags.standoffChoice === 'FRAME_VEX') {
      const d3 = this.floor.doors.find((d) => d.id === 'D3');
      if (d3) {
        d3.overridden = true;
        d3.open = true;
        d3.openAnim = 1;
      }
    }
  }

  _applyFloorGuardDirectives() {
    if (!this.floor) return;
    if (this.floorIndex === 0 && this.runFlags.vexBluffed) {
      const g1 = this.floor.guards.find((g) => g.id === 'G1');
      if (g1 && g1.bluffPatrol) {
        g1.patrol = g1.bluffPatrol;
        g1.patrolIdx = 0;
        g1.barkText = 'Radio ping North sector...';
        g1.barkTicks = 150;
      }
    }
    if (this.floorIndex === 2) {
      if (this.runFlags.standoffChoice === 'FRAME_VEX') {
        const g1 = this.floor.guards.find((g) => g.id === 'G1');
        if (g1 && g1.divertTarget) {
          g1.state = 'DIVERTED';
          g1.targetX = g1.divertTarget.x;
          g1.targetY = g1.divertTarget.y;
          g1.barkText = 'VEX breach on South-East! Moving!';
          g1.barkTicks = 180;
        }
      } else if (this.runFlags.standoffChoice === 'ALLY_MIRA') {
        const g3 = this.floor.guards.find((g) => g.id === 'G3');
        if (g3 && g3.stallPos) {
          g3.state = 'STALLED';
          g3.x = g3.stallPos.x;
          g3.y = g3.stallPos.y;
          g3.facing = g3.stallPos.facing;
          g3.detection = 0;
          g3.barkText = 'Visor jammed! Static on feed!';
          g3.barkTicks = 200;
        }
      }
    }
  }

  _spawnChronoTripwires() {
    // Heat-map tiles walked by past Ghost Clones
    const heat = new Map();
    for (const rec of this.cloneRecordings) {
      const visitedThisRec = new Set();
      for (let i = 0; i < rec.frames.length; i += 4) {
        const fx = rec.frames[i][0] / 10;
        const fy = rec.frames[i][1] / 10;
        const col = Math.floor(fx / TILE_SIZE);
        const row = Math.floor(fy / TILE_SIZE);
        if (col <= 0 || col >= GRID_COLS - 1 || row <= 0 || row >= GRID_ROWS - 1) continue;
        if (this.floor.walls[row][col] === 1) continue;
        const key = `${col},${row}`;
        if (this.floor.forbiddenTripwireTiles.has(key)) continue;
        heat.set(key, (heat.get(key) || 0) + (visitedThisRec.has(key) ? 1 : 6));
        visitedThisRec.add(key);
      }
    }

    const candidates = [...heat.entries()]
      .map(([key, score]) => {
        const [col, row] = key.split(',').map(Number);
        return { col, row, score };
      })
      .sort((a, b) => b.score - a.score);

    const maxCount = this.loopNumber >= 4 ? 3 : 2;
    const placed = [];
    for (const c of candidates) {
      if (placed.length >= maxCount) break;
      const tooClose = placed.some((p) => Math.abs(p.col - c.col) + Math.abs(p.row - c.row) < 3);
      if (tooClose) continue;
      const pos = tileCenter(c.col, c.row);
      placed.push({
        id: `TW${placed.length + 1}`,
        stepKey: 'D',
        col: c.col,
        row: c.row,
        x: pos.x,
        y: pos.y,
        armed: true,
        disarmProgress: 0,
        autoDisarmActive: false,
      });
    }

    this.floor.tripwires = placed;
    if (placed.length > 0) {
      this._showBanner(
        `ADAPTIVE AI (${Math.round(this.dejaVu)}% DEJA VU): ${placed.length} CHRONO-TRIPWIRE${placed.length > 1 ? 'S' : ''} DEPLOYED!`,
        '#FF2E63',
        180
      );
    }
  }

  triggerRewind(reason = 'MANUAL CHRONO-REWIND', forcedByHazard = false) {
    if (this.state !== STATES.PLAYING) return;

    if (this.loopNumber >= MAX_LOOPS) {
      if (forcedByHazard) {
        this._recordEvent('CAUGHT', reason);
        this.loopTimelines.push({
          loop: this.loopNumber,
          label: `FINAL RUN #${this.loopNumber}`,
          color: '#00F5FF',
          endTick: Math.max(1, this.tick),
          events: [...this.currentEvents],
        });
        this.failReason = `${reason} — NO CHRONO CHARGES REMAINING`;
        this.state = STATES.FAILED;
        this.audio.play('betrayal');
        this.screenShake = 16;
      } else {
        this._showBanner('FINAL LOOP (5/5) — NO CHRONO CHARGES LEFT TO REWIND!', '#FACC15', 130);
        this.audio.play('ui_cancel');
      }
      return;
    }

    this._recordEvent(forcedByHazard ? 'CAUGHT' : 'REWIND', forcedByHazard ? 'CAUGHT' : 'REWIND');

    // Save deterministic recording for Ghost Clone (#1..#4)
    if (this.cloneRecordings.length < MAX_LOOPS - 1) {
      const idx = this.cloneRecordings.length;
      const framesCopy = this.currentRecording.length > 0
        ? this.currentRecording
        : [[Math.round(this.player.x * 10), Math.round(this.player.y * 10), 0, 0]];
      this.cloneRecordings.push({
        id: idx + 1,
        style: CLONE_STYLES[idx],
        frames: framesCopy,
      });
      this.loopTimelines.push({
        loop: this.loopNumber,
        label: `CLONE #${idx + 1}`,
        color: CLONE_STYLES[idx].color,
        endTick: framesCopy.length,
        events: [...this.currentEvents],
      });
    }

    this.save.recordRewind();
    this.rewindReason = reason;
    this.rewindTicks = REWIND_ANIM_TICKS;
    this.state = STATES.REWINDING;
    this.screenShake = this.save.data.settings.reducedMotion ? 0 : 10;
    this.glitchFlash = REWIND_ANIM_TICKS;
    this.audio.play('rewind');
  }

  _finishRewindTransition() {
    this.loopNumber = Math.min(MAX_LOOPS, this.loopNumber + 1);
    this._addDejaVu(DEJA_VU_PER_REWIND);
    this._resetLoopInstance(true);
    this.state = STATES.PLAYING;

    const cloneNum = this.cloneRecordings.length;
    if (this.floor.tripwires.length === 0) {
      this._showBanner(
        `LOOP ${this.loopNumber}/${MAX_LOOPS} — GHOST CLONE #${cloneNum} ONLINE`,
        CLONE_STYLES[cloneNum - 1]?.color || '#A855F7',
        140
      );
    }
  }

  _addDejaVu(amount) {
    const prev = this.dejaVu;
    this.dejaVu = clamp(this.dejaVu + amount, 0, 100);
    if (prev < DEJA_VU_GLANCE_THRESHOLD && this.dejaVu >= DEJA_VU_GLANCE_THRESHOLD) {
      this._showBanner('AI DEJA VU >= 35%: GUARDS NOW CHECK SIX & REACT FASTER!', '#FACC15', 160);
    } else if (prev < DEJA_VU_IGNORE_DECOY_THRESHOLD && this.dejaVu >= DEJA_VU_IGNORE_DECOY_THRESHOLD) {
      this._showBanner('AI DEJA VU >= 65%: GUARDS IGNORE REPEATED DECOY SPOTS!', '#FF2E63', 160);
    }
  }

  _recordEvent(type, label) {
    this.currentEvents.push({ tick: this.tick, type, label });
  }

  _showBanner(text, color = '#00F5FF', ticks = 130) {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTicks = ticks;
  }

  _spawnFloatingText(x, y, text, color = '#F1F5F9') {
    this.floatingTexts.push({ x, y, text, color, life: 68, maxLife: 68 });
  }

  _spawnParticles(x, y, color, count = 14, speed = 135) {
    const reduced = this.save.data.settings.reducedMotion;
    const n = reduced ? Math.max(4, Math.floor(count / 3)) : count;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        size: 2 + Math.random() * 3.2,
        life: 24 + Math.floor(Math.random() * 20),
        maxLife: 44,
      });
    }
  }

  _spawnRipple(x, y, maxRadius, color) {
    this.ripples.push({ x, y, radius: 6, maxRadius, color, life: 36, maxLife: 36 });
  }

  // =========================================================================
  // FIXED-TIMESTEP 60Hz UPDATE
  // =========================================================================
  step(input) {
    this.uiTick++;

    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - 0.8);
    if (this.glitchFlash > 0) this.glitchFlash--;
    if (this.bannerTicks > 0) this.bannerTicks--;

    this._updateEffects();

    if (this.state === STATES.REWINDING) {
      this.rewindTicks--;
      if (this.rewindTicks <= 0) {
        this._finishRewindTransition();
      }
      return;
    }

    if (this.state !== STATES.PLAYING) {
      return;
    }

    // Handle explicit rewind request
    if (input.rewindPressed) {
      this.triggerRewind('MANUAL CHRONO-REWIND', false);
      return;
    }

    // Check 60.00s loop timeout (ticks 0..3599)
    if (this.tick >= LOOP_TICKS) {
      this.triggerRewind('60.00s CHRONO WINDOW EXPIRED', true);
      return;
    }

    // 1. Update Player movement & action inputs
    const actionMask = this._updatePlayer(input);
    if (this.state !== STATES.PLAYING) return; // e.g., opened Comms dialogue

    // 2. Record deterministic quantized frame for this tick
    const deg = ((Math.round((this.player.facing * 180) / Math.PI) % 360) + 360) % 360;
    this.currentRecording.push([
      Math.round(this.player.x * 10),
      Math.round(this.player.y * 10),
      deg,
      actionMask,
    ]);

    // 3. Replay Ghost Clones (#1..#4) synchronously for this exact tick
    this._updateClones();

    // 4. Evaluate Pressure Plates, Blast Doors, Terminals, Lasers, Wires & Safe Closed-Door Push-Out
    this._updatePlatesAndDoors();
    this._updateTerminalsAndLasers(input);
    this._updateWires();
    this._enforceClosedDoorPushOut();

    // 5. Handle pending VEX betrayal alarm timer (Floor 1 Fast-Bypass)
    if (this.pendingBetrayalTimer > 0) {
      this.pendingBetrayalTimer--;
      if (this.pendingBetrayalTimer === 0) {
        this._triggerVexBetrayal();
      }
    }

    // 6. Check Collectibles (Vault Core, Bonus Shards, MIRA's Personal Shard)
    this._updateCollectibles();

    // 7. Check Hazards: Active Lasers & Armed Chrono-Tripwires
    if (this._checkHazardCollisions()) return;

    // 8. Update Guards: Patrol, Deja Vu Rear Glance, Raycast Vision Cones, Detection & Capture
    if (this._updateGuards()) return;

    // 9. Check Extraction Victory Condition
    if (this._checkExtraction()) return;

    this.tick++;
  }

  _updateEffects() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * FIXED_DT;
      p.y += p.vy * FIXED_DT;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life--;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life--;
      const t = 1 - r.life / r.maxLife;
      r.radius = 6 + (r.maxRadius - 6) * t;
      if (r.life <= 0) this.ripples.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 0.45;
      ft.life--;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  // =========================================================================
  // PLAYER MOVEMENT, 9PX CORNER-SLIDE COLLISION, DECOY & INTERACTABLES
  // =========================================================================
  _updatePlayer(input) {
    let actionMask = ACT.NONE;
    if (this.player.decoyCooldown > 0) this.player.decoyCooldown--;

    let mx = input.moveX;
    let my = input.moveY;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    const wantMove = mag > 0.05;
    const sprinting = wantMove && Boolean(input.sprint);
    this.player.sprinting = sprinting;

    const targetSpeed = (sprinting ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED) * mag;
    if (wantMove) {
      const tx = mx * targetSpeed;
      const ty = my * targetSpeed;
      const dot = this.player.vx * mx + this.player.vy * my;
      const accel = 1750 * (dot < 0 ? 1.65 : 1.0);
      const dvx = tx - this.player.vx;
      const dvy = ty - this.player.vy;
      const dlen = Math.hypot(dvx, dvy);
      const maxDv = accel * FIXED_DT;
      if (dlen <= maxDv) {
        this.player.vx = tx;
        this.player.vy = ty;
      } else {
        this.player.vx += (dvx / dlen) * maxDv;
        this.player.vy += (dvy / dlen) * maxDv;
      }
      this.player.facing = moveAngleToward(this.player.facing, Math.atan2(my, mx), 18 * FIXED_DT);
    } else {
      const spd = Math.hypot(this.player.vx, this.player.vy);
      const drop = 1650 * FIXED_DT;
      if (spd <= drop) {
        this.player.vx = 0;
        this.player.vy = 0;
      } else {
        const sc = (spd - drop) / spd;
        this.player.vx *= sc;
        this.player.vy *= sc;
      }
    }

    const curSpd = Math.hypot(this.player.vx, this.player.vy);
    this.player.moving = curSpd > 8;
    this.player.speedNorm = Math.min(1, curSpd / PLAYER_SPRINT_SPEED);

    if (curSpd > 0.5) {
      const oldX = this.player.x;
      const oldY = this.player.y;
      const dx = this.player.vx * FIXED_DT;
      const dy = this.player.vy * FIXED_DT;
      this._moveWithSlide(this.player, dx, dy, PLAYER_RADIUS);
      if (Math.abs(this.player.x - oldX) < Math.abs(dx) * 0.2) this.player.vx *= 0.25;
      if (Math.abs(this.player.y - oldY) < Math.abs(dy) * 0.2) this.player.vy *= 0.25;
      this.player.stride += curSpd * FIXED_DT * 0.145;

      if (sprinting) {
        actionMask |= ACT.SPRINT;
        if (this.tick % 16 === 0) {
          this.audio.play('footstep', { sprint: true });
          this._spawnRipple(this.player.x, this.player.y, SPRINT_NOISE_RADIUS * 0.65, 'rgba(0, 245, 255, 0.35)');
          this._notifyGuardsOfSound(this.player.x, this.player.y, SPRINT_NOISE_RADIUS, false);
        }
      } else if (this.tick % 24 === 0 && curSpd > 65) {
        this.audio.play('footstep', { sprint: false });
      }
    }

    // Decoy ping trigger (edge triggered + cooldown)
    const decoyEdge = Boolean(input.decoy) && !this.player.decoyHeldPrev;
    this.player.decoyHeldPrev = Boolean(input.decoy);
    if (decoyEdge && this.player.decoyCooldown === 0) {
      this.player.decoyCooldown = DECOY_COOLDOWN_TICKS;
      actionMask |= ACT.DECOY;
      this._triggerDecoyPing(this.player.x, this.player.y, 'PLAYER', '#00F5FF');
      this._recordEvent('DECOY', 'DECOY PING');
    }

    // Identify nearest interactable (Comms, Terminal, or Armed Tripwire)
    this.player.interactTarget = this._findNearestInteractable(this.player.x, this.player.y);

    const useHeld = Boolean(input.use);
    const useEdge = useHeld && !this.player.useHeldPrev;
    this.player.useHeldPrev = useHeld;

    if (useHeld) {
      actionMask |= ACT.USE;
    }

    // Comms booth opens immediately on tap/press
    if (useEdge && this.player.interactTarget && this.player.interactTarget.type === 'COMMS') {
      const comms = this.player.interactTarget.ref;
      comms.used = true;
      this.activeDialogue = getMidHeistCommsDialogue(this.floorIndex, this.runFlags);
      this.state = STATES.DIALOGUE;
      this.audio.play('ui_confirm');
      return actionMask;
    }

    // Pressing USE/E near a Plate latches it open cleanly too!
    if (useEdge && this.player.interactTarget && this.player.interactTarget.type === 'PLATE') {
      this._activatePlateByPlayer(this.player.interactTarget.ref);
    }

    // Pressing USE/E near a Terminal starts smooth auto-hack while standing near it
    if (useEdge && this.player.interactTarget && this.player.interactTarget.type === 'TERMINAL') {
      this.player.interactTarget.ref.autoHackActive = true;
    }

    // Disarming Chrono-Tripwire by holding USE or after pressing [D] while near it
    if (useEdge && this.player.interactTarget && this.player.interactTarget.type === 'TRIPWIRE') {
      this.player.interactTarget.ref.autoDisarmActive = true;
    }

    let disarmingAny = false;
    for (const tw of this.floor.tripwires) {
      if (!tw.armed) continue;
      const inRange = Math.hypot(this.player.x - tw.x, this.player.y - tw.y) <= TRIPWIRE_DISARM_RANGE + 14;
      if (!inRange) tw.autoDisarmActive = false;
      const activeDisarm = inRange && (useHeld || tw.autoDisarmActive);
      if (activeDisarm) {
        disarmingAny = true;
        tw.disarmProgress = Math.min(1, tw.disarmProgress + 1 / DISARM_DURATION_TICKS);
        if (this.tick % 10 === 0) {
          this.audio.play('hack_tick', { progress: tw.disarmProgress });
        }
        if (tw.disarmProgress >= 1) {
          tw.armed = false;
          tw.autoDisarmActive = false;
          this._spawnParticles(tw.x, tw.y, '#34D399', 16, 120);
          this._spawnFloatingText(tw.x, tw.y - 16, `STEP [${this.formatStepKey('D')}] TRAP DISARMED!`, '#34D399');
          this._recordEvent('DISARM', 'DISARMED TRAP');
          this._applyMindset({ paranoia: 6, solo: 4 });
          this.audio.play('hack_done');
        }
      } else if (tw.disarmProgress > 0) {
        tw.disarmProgress = Math.max(0, tw.disarmProgress - 0.02);
      }
    }
    if (disarmingAny) actionMask |= ACT.USE;

    return actionMask;
  }

  _activatePlateByPlayer(plate) {
    if (!plate) return;
    const wasPressed = plate.pressed;
    plate.pressed = true;
    plate.latchTicks = 420; // Stays cleanly open 7.0s after pressing [A]/[B]!
    plate.graceTicks = PLATE_GRACE_TICKS;
    plate.pressedBy = 'PLAYER';
    this.audio.play('plate_on');
    this._spawnRipple(plate.x, plate.y, 56, '#34D399');
    this._spawnParticles(plate.x, plate.y, '#34D399', 14, 110);
    this._spawnFloatingText(
      plate.x,
      plate.y - 18,
      `STEP [${this.formatStepKey(plate.stepKey)}] OPENED ${plate.controls.join('+')}!`,
      '#34D399'
    );
    if (!wasPressed) {
      this._recordEvent('PLATE', `PRESSED ${plate.stepKey}`);
    }
  }

  // Called directly when the player taps [A], [B], [C], or [D] on the mobile control panel!
  triggerStepKey(stepKey) {
    if (this.state !== STATES.PLAYING || !this.floor) return false;
    const px = this.player.x;
    const py = this.player.y;
    const range = 78;

    // 1. Armed Tripwire matching key (D)
    for (const tw of this.floor.tripwires) {
      if (tw.armed && tw.stepKey === stepKey && Math.hypot(px - tw.x, py - tw.y) <= range) {
        tw.autoDisarmActive = true;
        this.audio.play('hack_tick');
        return true;
      }
    }

    // 2. Comms Booth matching key (C or D)
    for (const c of this.floor.comms) {
      if (c.stepKey === stepKey && Math.hypot(px - c.x, py - c.y) <= range) {
        c.used = true;
        this.activeDialogue = getMidHeistCommsDialogue(this.floorIndex, this.runFlags);
        this.state = STATES.DIALOGUE;
        this.audio.play('ui_confirm');
        return true;
      }
    }

    // 3. Unhacked Terminal matching key (B or C) -> starts smooth auto-hack while near!
    for (const t of this.floor.terminals) {
      if (!t.hacked && t.stepKey === stepKey && Math.hypot(px - t.x, py - t.y) <= range) {
        t.autoHackActive = true;
        this.audio.play('hack_tick');
        this._spawnFloatingText(t.x, t.y - 20, `HACKING [${this.formatStepKey(stepKey)}]...`, '#00F5FF');
        return true;
      }
    }

    // 4. Pressure Plate matching key (A or B) -> immediately activates & opens its door/laser!
    for (const pl of this.floor.plates) {
      if (pl.stepKey === stepKey && Math.hypot(px - pl.x, py - pl.y) <= range) {
        this._activatePlateByPlayer(pl);
        return true;
      }
    }

    this.audio.play('ui_move');
    return false;
  }

  _findNearestInteractable(px, py) {
    let best = null;
    let bestDist = Infinity;
    const range = 74;

    // 1. Armed Chrono-Tripwires (D)
    for (const tw of this.floor.tripwires) {
      if (!tw.armed) continue;
      const d = Math.hypot(px - tw.x, py - tw.y);
      if (d <= range && d < bestDist) {
        bestDist = d;
        best = {
          type: 'TRIPWIRE',
          id: tw.id,
          stepKey: tw.stepKey || 'D',
          label: 'TRAP',
          actionText: `PRESS [${tw.stepKey || 'D'}]`,
          ref: tw,
          progress: tw.disarmProgress,
        };
      }
    }

    // 2. Unhacked Terminals (B / C)
    for (const t of this.floor.terminals) {
      if (t.hacked) continue;
      const d = Math.hypot(px - t.x, py - t.y);
      if (d <= range && d < bestDist) {
        bestDist = d;
        best = {
          type: 'TERMINAL',
          id: t.id,
          stepKey: t.stepKey,
          label: `STEP ${t.stepKey}`,
          actionText: `PRESS [${t.stepKey}]`,
          ref: t,
          progress: t.progress,
        };
      }
    }

    // 3. Comms Booths (C / D)
    for (const c of this.floor.comms) {
      const d = Math.hypot(px - c.x, py - c.y);
      if (d <= range && d < bestDist) {
        bestDist = d;
        best = {
          type: 'COMMS',
          id: c.id,
          stepKey: c.stepKey,
          label: c.label,
          actionText: `PRESS [${c.stepKey}]`,
          ref: c,
          progress: 0,
        };
      }
    }

    // 4. Pressure Plates (A / B)
    for (const pl of this.floor.plates) {
      const d = Math.hypot(px - pl.x, py - pl.y);
      if (d <= range && d < bestDist) {
        bestDist = d;
        best = {
          type: 'PLATE',
          id: pl.id,
          stepKey: pl.stepKey,
          label: `STEP ${pl.stepKey}`,
          actionText: `PRESS [${pl.stepKey}]`,
          ref: pl,
          progress: pl.pressed ? 1 : 0,
        };
      }
    }

    return best;
  }

  _isTileSolid(col, row) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return true;
    if (this.floor.walls[row][col] === 1) return true;
    for (const d of this.floor.doors) {
      if (!d.open && d.col === col && d.row === row) return true;
    }
    return false;
  }

  _boxOverlapsSolid(x, y, half) {
    const minC = Math.floor((x - half) / TILE_SIZE);
    const maxC = Math.floor((x + half - 0.001) / TILE_SIZE);
    const minR = Math.floor((y - half) / TILE_SIZE);
    const maxR = Math.floor((y + half - 0.001) / TILE_SIZE);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (this._isTileSolid(c, r)) return true;
      }
    }
    return false;
  }

  // Axis-separated sub-stepped AABB collision with 9px automatic wall-corner sliding
  _moveWithSlide(entity, dx, dy, half) {
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 6));
    const sx = dx / steps;
    const sy = dy / steps;

    for (let s = 0; s < steps; s++) {
      // X axis
      if (sx !== 0) {
        const nx = entity.x + sx;
        if (!this._boxOverlapsSolid(nx, entity.y, half)) {
          entity.x = nx;
        } else {
          // 9px automatic corner slide vertically if slightly clipped on a corner
          let slid = false;
          for (let nudge = 1; nudge <= CORNER_SLIDE_PX; nudge++) {
            if (!this._boxOverlapsSolid(nx, entity.y - nudge, half)) {
              entity.y -= Math.min(nudge, Math.abs(sx) + 1.2);
              slid = true;
              break;
            }
            if (!this._boxOverlapsSolid(nx, entity.y + nudge, half)) {
              entity.y += Math.min(nudge, Math.abs(sx) + 1.2);
              slid = true;
              break;
            }
          }
          if (!slid) {
            // Snap cleanly against tile boundary
            const dir = Math.sign(sx);
            const tileC = Math.floor((nx + dir * half) / TILE_SIZE);
            entity.x = dir > 0 ? tileC * TILE_SIZE - half - 0.01 : (tileC + 1) * TILE_SIZE + half + 0.01;
          }
        }
      }

      // Y axis
      if (sy !== 0) {
        const ny = entity.y + sy;
        if (!this._boxOverlapsSolid(entity.x, ny, half)) {
          entity.y = ny;
        } else {
          // 9px automatic corner slide horizontally
          let slid = false;
          for (let nudge = 1; nudge <= CORNER_SLIDE_PX; nudge++) {
            if (!this._boxOverlapsSolid(entity.x - nudge, ny, half)) {
              entity.x -= Math.min(nudge, Math.abs(sy) + 1.2);
              slid = true;
              break;
            }
            if (!this._boxOverlapsSolid(entity.x + nudge, ny, half)) {
              entity.x += Math.min(nudge, Math.abs(sy) + 1.2);
              slid = true;
              break;
            }
          }
          if (!slid) {
            const dir = Math.sign(sy);
            const tileR = Math.floor((ny + dir * half) / TILE_SIZE);
            entity.y = dir > 0 ? tileR * TILE_SIZE - half - 0.01 : (tileR + 1) * TILE_SIZE + half + 0.01;
          }
        }
      }
    }
  }

  // Safe closed-door push-out: never trap player inside a closing blast door
  _enforceClosedDoorPushOut() {
    const half = PLAYER_RADIUS;
    for (const d of this.floor.doors) {
      if (d.open) continue;
      const dLeft = d.col * TILE_SIZE;
      const dRight = dLeft + TILE_SIZE;
      const dTop = d.row * TILE_SIZE;
      const dBottom = dTop + TILE_SIZE;

      const overlaps =
        this.player.x + half > dLeft &&
        this.player.x - half < dRight &&
        this.player.y + half > dTop &&
        this.player.y - half < dBottom;

      if (overlaps) {
        if (d.orientation === 'V') {
          const pushLeft = this.player.x < d.x;
          const targetX = pushLeft ? dLeft - half - 2 : dRight + half + 2;
          if (!this._boxOverlapsSolid(targetX, this.player.y, half)) {
            this.player.x = targetX;
          } else {
            this.player.x = pushLeft ? dRight + half + 2 : dLeft - half - 2;
          }
        } else {
          const pushUp = this.player.y < d.y;
          const targetY = pushUp ? dTop - half - 2 : dBottom + half + 2;
          if (!this._boxOverlapsSolid(this.player.x, targetY, half)) {
            this.player.y = targetY;
          } else {
            this.player.y = pushUp ? dBottom + half + 2 : dTop - half - 2;
          }
        }
        this._spawnFloatingText(this.player.x, this.player.y - 18, 'DOOR SEALED!', '#FACC15');
      }
    }
  }

  // =========================================================================
  // GHOST CLONE SYNCHRONOUS REPLAY
  // =========================================================================
  _updateClones() {
    for (const clone of this.activeClones) {
      if (!clone.active || clone.shattered) continue;
      if (this.tick >= clone.frames.length) {
        clone.active = false;
        clone.syncEnded = true;
        this._spawnParticles(clone.x, clone.y, clone.style.color, 10, 70);
        this._spawnFloatingText(clone.x, clone.y - 16, `CLONE #${clone.id} SYNC END`, clone.style.color);
        continue;
      }

      const frame = clone.frames[this.tick];
      clone.x = frame[0] / 10;
      clone.y = frame[1] / 10;
      clone.facing = (frame[2] * Math.PI) / 180;
      clone.actionMask = frame[3];

      if (clone.actionMask & ACT.DECOY) {
        this._triggerDecoyPing(clone.x, clone.y, `CLONE #${clone.id}`, clone.style.color);
      }

      if ((clone.actionMask & ACT.SPRINT) && this.tick % 20 === 0) {
        this._spawnRipple(clone.x, clone.y, SPRINT_NOISE_RADIUS * 0.55, `rgba(${clone.style.rgb}, 0.3)`);
        this._notifyGuardsOfSound(clone.x, clone.y, SPRINT_NOISE_RADIUS * 0.9, false);
      }
    }
  }

  _shatterClone(clone, guard) {
    if (clone.shattered) return;
    clone.shattered = true;
    clone.active = false;
    this._addDejaVu(DEJA_VU_CLONE_SHATTER);
    this._spawnParticles(clone.x, clone.y, clone.style.color, 26, 210);
    this._spawnRipple(clone.x, clone.y, 70, clone.style.color);
    this._spawnFloatingText(clone.x, clone.y - 18, `CLONE #${clone.id} SHATTERED! +15% DEJA VU`, '#FF2E63');
    this.audio.play('clone_shatter');
    this.screenShake = this.save.data.settings.reducedMotion ? 0 : 7;
    this.glitchFlash = 10;
    if (guard) {
      guard.detection = 0;
      guard.state = 'PATROL';
      guard.barkText = 'Hologram ghost?! +15% Deja Vu!';
      guard.barkTicks = 150;
    }
  }

  // =========================================================================
  // PLATES, DOORS, TERMINALS, LASERS & DIEGETIC WIRES
  // =========================================================================
  _updatePlatesAndDoors() {
    const activeClones = this.activeClones.filter((c) => c.active && !c.shattered);
    const cloneAutoR2 = 48 * 48; // Ghost clones around OR on top of block automatically activate it!
    const playerStandR2 = (PLATE_RADIUS + 4) * (PLATE_RADIUS + 4);

    for (const plate of this.floor.plates) {
      let occupier = null;

      // 1. Ghost Clones around or on top of the plate AUTOMATICALLY activate it!
      for (const c of activeClones) {
        if (distSq(c.x, c.y, plate.x, plate.y) <= cloneAutoR2) {
          occupier = `CLONE #${c.id}`;
          break;
        }
      }

      // 2. Present Player standing directly on plate also activates it
      if (!occupier && distSq(this.player.x, this.player.y, plate.x, plate.y) <= playerStandR2) {
        occupier = 'PLAYER';
      }

      const wasPressed = plate.pressed;
      if (occupier) {
        plate.pressed = true;
        plate.graceTicks = PLATE_GRACE_TICKS;
        plate.pressedBy = occupier;
        if (!wasPressed) {
          this.audio.play('plate_on');
          this._spawnRipple(plate.x, plate.y, 44, '#34D399');
          if (occupier === 'PLAYER') {
            this._recordEvent('PLATE', `HELD ${plate.stepKey}`);
          } else {
            this._spawnFloatingText(
              plate.x,
              plate.y - 16,
              `${occupier} AUTO-OPENED ${this.formatStepKey(plate.stepKey)}!`,
              '#34D399'
            );
          }
        }
      } else if (plate.latchTicks > 0) {
        // Latched open from pressing [A] / [B] on control panel!
        plate.latchTicks--;
        plate.pressed = true;
        if (plate.latchTicks === 0 && plate.graceTicks === 0) {
          plate.pressed = false;
          plate.pressedBy = null;
          if (wasPressed) this.audio.play('plate_off');
        }
      } else if (plate.graceTicks > 0) {
        plate.graceTicks--;
        if (plate.graceTicks === 0) {
          plate.pressed = false;
          plate.pressedBy = null;
          if (wasPressed) this.audio.play('plate_off');
        }
      } else {
        plate.pressed = false;
        plate.pressedBy = null;
      }
    }

    for (const door of this.floor.doors) {
      if (door.overridden) {
        door.open = true;
        door.satisfiedCount = door.requires.length;
      } else {
        let count = 0;
        for (const reqId of door.requires) {
          if (this._isSourceActive(reqId)) count++;
        }
        door.satisfiedCount = count;
        door.open = count >= door.requires.length;
      }
      const targetAnim = door.open ? 1 : 0;
      door.openAnim += (targetAnim - door.openAnim) * 0.25;
      if (Math.abs(targetAnim - door.openAnim) < 0.01) door.openAnim = targetAnim;
    }
  }

  _updateTerminalsAndLasers(input) {
    const hackRangeSq = 78 * 78;
    const cloneAutoSq = 54 * 54;

    for (const term of this.floor.terminals) {
      if (term.hacked) continue;

      let beingHacked = false;
      let hackedByPlayer = false;

      const playerNear = distSq(this.player.x, this.player.y, term.x, term.y) <= hackRangeSq;
      if (!playerNear) term.autoHackActive = false;

      // Present player hacking (either holding USE / step key, OR tapped [B]/[C] and staying nearby!)
      if (playerNear && (input.use || term.autoHackActive)) {
        beingHacked = true;
        hackedByPlayer = true;
      }

      // Active Ghost Clones around OR on top of terminal AUTOMATICALLY activate/hack it!
      if (!beingHacked) {
        for (const c of this.activeClones) {
          if (c.active && !c.shattered) {
            if (distSq(c.x, c.y, term.x, term.y) <= cloneAutoSq) {
              beingHacked = true;
              break;
            }
          }
        }
      }

      if (beingHacked) {
        const useFast =
          this.floorIndex === 0 &&
          term.id === 'T1' &&
          this.runFlags.vexFastBypass &&
          !term.backdoorTriggered &&
          !this.runFlags.vexPurged;
        const duration = useFast ? FAST_HACK_TICKS : HACK_DURATION_TICKS;
        term.progress = Math.min(1, term.progress + 1 / duration);

        if (this.tick % 9 === 0) {
          this.audio.play('hack_tick', { progress: term.progress });
        }

        if (term.progress >= 1) {
          term.hacked = true;
          this.audio.play('hack_done');
          this._spawnParticles(term.x, term.y, '#34D399', 18, 130);
          this._spawnFloatingText(
            term.x,
            term.y - 20,
            useFast ? `${term.label} FAST-BYPASS DONE!` : `${term.label} HACKED!`,
            '#34D399'
          );
          if (hackedByPlayer) {
            this._recordEvent('HACK', `HACKED ${term.label}`);
          }

          // Floor 1 VEX Fast-Bypass hidden betrayal trigger!
          if (useFast) {
            this.pendingBetrayalTimer = 54; // 0.90s suspense before VEX springs the trap!
          }
        }
      } else if (term.progress > 0) {
        term.progress = Math.max(0, term.progress - 0.008);
      }
    }

    // Update Laser states
    for (const laser of this.floor.lasers) {
      if (laser.miraOverride && !laser.forcedRearm) {
        laser.active = false;
      } else {
        laser.active = !this._isLaserDisabledBySource(laser);
      }
    }
  }

  _triggerVexBetrayal() {
    this.runFlags.vexBetrayed = true;
    this.runFlags.vexFastBypass = false;
    this._setTrustPill('VEX BETRAYAL!', '#FF2E63');
    this._addDejaVu(12);
    this.audio.play('betrayal');
    this.screenShake = this.save.data.settings.reducedMotion ? 0 : 12;
    this.glitchFlash = 24;

    // Reset T1 to require manual clean purge re-hack & re-arm L1!
    const t1 = this.floor.terminals.find((t) => t.id === 'T1');
    if (t1) {
      t1.hacked = false;
      t1.progress = 0;
      t1.backdoorTriggered = true;
    }
    const l1 = this.floor.lasers.find((l) => l.id === 'L1');
    if (l1) {
      l1.active = true;
      this._spawnRipple(l1.x, l1.y, 85, '#FF2E63');
    }

    // Alert Guard G1 toward T1
    const g1 = this.floor.guards.find((g) => g.id === 'G1');
    if (g1 && t1) {
      g1.state = 'INVESTIGATE';
      g1.targetX = t1.x;
      g1.targetY = t1.y;
      g1.investigateTicks = 240;
      g1.detection = Math.max(g1.detection, 0.55);
      g1.barkText = 'Backdoor breach at T1! Investigating!';
      g1.barkTicks = 170;
    }

    this._showBanner(
      'VEX BETRAYAL! BACKDOOR RE-ARMED L1 — RE-HACK T1 CLEANLY OR PURGE AT COMMS!',
      '#FF2E63',
      220
    );
    this._recordEvent('BETRAYAL', 'VEX BACKDOOR');
  }

  _isSourceActive(sourceId) {
    const plate = this.floor.plates.find((p) => p.id === sourceId);
    if (plate) return plate.pressed;
    const term = this.floor.terminals.find((t) => t.id === sourceId);
    if (term) return term.hacked;
    return false;
  }

  _isLaserDisabledBySource(laser) {
    return laser.disabledBy.some((id) => this._isSourceActive(id));
  }

  _updateWires() {
    for (const wire of this.floor.wires) {
      if (wire.targetId === 'L1' && this.floorIndex === 1 && this.runFlags.miraDeal === 'honor' && !this.runFlags.miraRetaliated) {
        wire.active = true;
      } else if (wire.targetId === 'D3' && this.floorIndex === 2 && this.runFlags.standoffChoice === 'FRAME_VEX') {
        wire.active = true;
      } else {
        wire.active = this._isSourceActive(wire.sourceId);
      }
    }
  }

  // =========================================================================
  // COLLECTIBLES & MIRA RETALIATION
  // =========================================================================
  _updateCollectibles() {
    // Vault Core
    const vc = this.floor.vaultCore;
    if (!vc.collected && distSq(this.player.x, this.player.y, vc.x, vc.y) <= 28 * 28) {
      vc.collected = true;
      this.player.hasVaultCore = true;
      this.audio.play('loot');
      this._spawnParticles(vc.x, vc.y, '#FFD166', 26, 175);
      this._spawnRipple(vc.x, vc.y, 90, '#FFD166');
      this._spawnFloatingText(vc.x, vc.y - 20, `${vc.label} SECURED!`, '#FFD166');
      this._showBanner('VAULT CORE SECURED — REACH EXTRACTION PAD!', '#10B981', 160);
      this._recordEvent('LOOT', 'VAULT CORE');
    }

    // Bonus Shards + MIRA's Personal Shard
    for (const shard of this.floor.shards) {
      if (shard.collected) continue;
      if (distSq(this.player.x, this.player.y, shard.x, shard.y) <= 26 * 26) {
        shard.collected = true;
        this.player.shardsCollected++;
        this.player.shardBonus += shard.value;
        this.audio.play('loot');
        const col = shard.isMiraShard ? '#F472B6' : shard.color === 'amber' ? '#F59E0B' : '#38BDF8';
        this._spawnParticles(shard.x, shard.y, col, 18, 140);
        this._spawnFloatingText(shard.x, shard.y - 16, `+${shard.value} ${shard.label}`, col);
        this._recordEvent('SHARD', shard.label);

        if (shard.isMiraShard) {
          this._triggerMiraRetaliation();
        }
      }
    }
  }

  _triggerMiraRetaliation() {
    this.runFlags.miraRetaliated = true;
    this._applyMindset({ ruthless: 32, trust: -25 });
    this._setTrustPill('MIRA: RETALIATION!', '#FF2E63');
    this._addDejaVu(18);
    this.audio.play('betrayal');
    this.screenShake = this.save.data.settings.reducedMotion ? 0 : 14;
    this.glitchFlash = 26;

    // Immediately re-arm Vault Laser L1 (unless T2 was manually hacked)
    const l1 = this.floor.lasers.find((l) => l.id === 'L1');
    if (l1) {
      l1.miraOverride = false;
      l1.forcedRearm = true;
      l1.active = !this._isLaserDisabledBySource(l1);
      this._spawnRipple(l1.x, l1.y, 100, '#FF2E63');
    }

    // Alert security toward South Atrium!
    for (const g of this.floor.guards) {
      g.state = 'INVESTIGATE';
      g.targetX = this.player.x;
      g.targetY = this.player.y;
      g.investigateTicks = 280;
      g.detection = Math.max(g.detection, 0.7);
      g.barkText = 'MIRA LOCKDOWN! Converge South Atrium!';
      g.barkTicks = 190;
    }

    this._showBanner(
      'MIRA RETALIATION! LASER L1 RE-ARMED & SECURITY ALERTED!',
      '#FF2E63',
      220
    );
    this._recordEvent('BETRAYAL', 'MIRA RETALIATION');
  }

  // =========================================================================
  // HAZARD COLLISIONS (LASERS & CHRONO-TRIPWIRES)
  // =========================================================================
  _checkHazardCollisions() {
    // Active Laser Barriers
    for (const laser of this.floor.lasers) {
      if (!laser.active) continue;
      const halfThick = 10;
      const halfSpan = TILE_SIZE * 0.48;
      const dx = Math.abs(this.player.x - laser.x);
      const dy = Math.abs(this.player.y - laser.y);
      const hit =
        laser.orientation === 'V'
          ? dx < PLAYER_RADIUS + halfThick && dy < halfSpan
          : dy < PLAYER_RADIUS + halfThick && dx < halfSpan;
      if (hit) {
        this._spawnParticles(this.player.x, this.player.y, '#FF2E63', 24, 190);
        this.audio.play('alert');
        this.triggerRewind(`TRIAGE BREACH: LASER ${laser.label}`, true);
        return true;
      }
    }

    // Armed Chrono-Tripwires
    for (const tw of this.floor.tripwires) {
      if (!tw.armed) continue;
      if (distSq(this.player.x, this.player.y, tw.x, tw.y) <= TRIPWIRE_TRIGGER_RADIUS * TRIPWIRE_TRIGGER_RADIUS) {
        this._spawnParticles(tw.x, tw.y, '#FF2E63', 28, 220);
        this.audio.play('alert');
        this.triggerRewind('CAUGHT BY CHRONO-TRIPWIRE!', true);
        return true;
      }
    }

    return false;
  }

  // =========================================================================
  // DECOY PINGS & ADAPTIVE DEJA VU MEMORY
  // =========================================================================
  _triggerDecoyPing(x, y, sourceLabel, color) {
    this.audio.play('decoy');
    this._spawnRipple(x, y, DECOY_ALERT_RADIUS, color);
    this._spawnFloatingText(x, y - 18, `${sourceLabel}: PING`, color);
    this._notifyGuardsOfSound(x, y, DECOY_ALERT_RADIUS, true);
  }

  _notifyGuardsOfSound(x, y, radius, isDecoy) {
    const rSq = radius * radius;
    const isRepeatedSpot =
      isDecoy &&
      this.dejaVu >= DEJA_VU_IGNORE_DECOY_THRESHOLD &&
      this.investigatedDecoys.some((pt) => distSq(pt.x, pt.y, x, y) <= DECOY_MEMORY_RADIUS * DECOY_MEMORY_RADIUS);

    for (const g of this.floor.guards) {
      if (g.state === 'STALLED' || g.state === 'DIVERTED' || g.state === 'ALERT') continue;
      if (distSq(g.x, g.y, x, y) > rSq) continue;

      if (isRepeatedSpot) {
        g.barkText = 'Not falling for that spot twice...';
        g.barkTicks = 135;
        continue;
      }

      if (isDecoy) {
        // Remember spot for Adaptive Deja Vu >= 65%
        if (!this.investigatedDecoys.some((pt) => distSq(pt.x, pt.y, x, y) <= 40 * 40)) {
          this.investigatedDecoys.push({ x, y });
        }
        this._addDejaVu(4);
      }

      g.state = 'INVESTIGATE';
      g.targetX = x;
      g.targetY = y;
      g.investigateTicks = 210;
      g.barkText = isDecoy ? 'Audio ping! Checking sector...' : 'Footsteps?!';
      g.barkTicks = 120;
      this.audio.play('suspicion');
    }
  }

  // =========================================================================
  // GUARD AI, BFS WAYFINDING, RAYCAST VISION CONES & DETECTION
  // =========================================================================
  _findBfsNextWaypoint(fromX, fromY, toX, toY) {
    const sc = clamp(Math.floor(fromX / TILE_SIZE), 0, GRID_COLS - 1);
    const sr = clamp(Math.floor(fromY / TILE_SIZE), 0, GRID_ROWS - 1);
    const tc = clamp(Math.floor(toX / TILE_SIZE), 0, GRID_COLS - 1);
    const tr = clamp(Math.floor(toY / TILE_SIZE), 0, GRID_ROWS - 1);

    if (sc === tc && sr === tr) return { x: toX, y: toY };

    const visited = new Uint8Array(GRID_COLS * GRID_ROWS);
    const parent = new Int16Array(GRID_COLS * GRID_ROWS).fill(-1);
    const queue = [sr * GRID_COLS + sc];
    visited[sr * GRID_COLS + sc] = 1;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let found = false;
    let head = 0;

    while (head < queue.length) {
      const idx = queue[head++];
      const c = idx % GRID_COLS;
      const r = (idx - c) / GRID_COLS;
      if (c === tc && r === tr) {
        found = true;
        break;
      }
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
        const nIdx = nr * GRID_COLS + nc;
        if (visited[nIdx]) continue;
        if (this._isTileSolid(nc, nr)) continue;
        visited[nIdx] = 1;
        parent[nIdx] = idx;
        queue.push(nIdx);
      }
    }

    if (!found) return { x: toX, y: toY };

    // Backtrack to the first tile step after start
    let cur = tr * GRID_COLS + tc;
    let prev = parent[cur];
    while (prev !== -1 && prev !== sr * GRID_COLS + sc) {
      cur = prev;
      prev = parent[cur];
    }
    const nextC = cur % GRID_COLS;
    const nextR = (cur - nextC) / GRID_COLS;
    return tileCenter(nextC, nextR);
  }

  _hasLineOfSight(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 8));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + dx * t;
      const py = ay + dy * t;
      const c = Math.floor(px / TILE_SIZE);
      const r = Math.floor(py / TILE_SIZE);
      if (this._isTileSolid(c, r)) return false;
    }
    return true;
  }

  _castVisionRay(ox, oy, angle, maxDist) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const step = 6;
    let d = 0;
    while (d < maxDist) {
      d += step;
      const px = ox + cos * d;
      const py = oy + sin * d;
      const c = Math.floor(px / TILE_SIZE);
      const r = Math.floor(py / TILE_SIZE);
      if (this._isTileSolid(c, r)) {
        // Binary refine edge to ~1px crispness against wall/door
        let lo = d - step;
        let hi = d;
        for (let iter = 0; iter < 3; iter++) {
          const mid = (lo + hi) * 0.5;
          const mc = Math.floor((ox + cos * mid) / TILE_SIZE);
          const mr = Math.floor((oy + sin * mid) / TILE_SIZE);
          if (this._isTileSolid(mc, mr)) hi = mid;
          else lo = mid;
        }
        return { x: ox + cos * lo, y: oy + sin * lo };
      }
    }
    return { x: ox + cos * maxDist, y: oy + sin * maxDist };
  }

  _updateGuardVisionCone(g) {
    if (g.state === 'STALLED') {
      g.visionPoly = [];
      return;
    }
    const range = GUARD_VISION_RANGE + (this.dejaVu >= DEJA_VU_GLANCE_THRESHOLD ? 20 : 0);
    const halfFov = ((GUARD_FOV_DEG * Math.PI) / 180) * 0.5;
    const rays = 32;
    const poly = [{ x: g.x, y: g.y }];
    for (let i = 0; i <= rays; i++) {
      const frac = i / rays;
      const ang = g.facing - halfFov + frac * halfFov * 2;
      poly.push(this._castVisionRay(g.x, g.y, ang, range));
    }
    g.visionPoly = poly;
  }

  _updateAllGuardVisionCones() {
    for (const g of this.floor.guards) {
      this._updateGuardVisionCone(g);
    }
  }

  _updateGuards() {
    const highDejaVu = this.dejaVu >= DEJA_VU_GLANCE_THRESHOLD;
    const speedScale = 1 + (this.dejaVu / 100) * 0.18;
    const range = GUARD_VISION_RANGE + (highDejaVu ? 20 : 0);
    const halfFov = ((GUARD_FOV_DEG * Math.PI) / 180) * 0.5;

    let detectRate = 1.15; // fills 0->1 in ~0.87s at medium range
    if (highDejaVu) detectRate *= 1.35;
    if (this.runFlags.guardLagActive) detectRate *= 0.75; // Floor 2 extorted MIRA guard lag

    for (const g of this.floor.guards) {
      if (g.barkTicks > 0) g.barkTicks--;

      if (g.state === 'STALLED') {
        g.visionPoly = [];
        continue;
      }

      // 1. Vision Check against Player and Active Ghost Clones
      let spottedTarget = null;
      const candidates = [
        { type: 'PLAYER', x: this.player.x, y: this.player.y, ref: this.player },
        ...this.activeClones
          .filter((c) => c.active && !c.shattered)
          .map((c) => ({ type: 'CLONE', x: c.x, y: c.y, ref: c })),
      ];

      let closestSpottedDist = Infinity;
      for (const cand of candidates) {
        const d = Math.hypot(cand.x - g.x, cand.y - g.y);
        if (d > range) continue;
        const angTo = Math.atan2(cand.y - g.y, cand.x - g.x);
        // Close proximity peripheral awareness (< 34px) or within FOV cone
        if (d < 34 || angleDiff(g.facing, angTo) <= halfFov) {
          if (this._hasLineOfSight(g.x, g.y, cand.x, cand.y)) {
            if (d < closestSpottedDist) {
              closestSpottedDist = d;
              spottedTarget = cand;
            }
          }
        }
      }

      if (spottedTarget) {
        const proxBoost = 1 + Math.max(0, 1 - closestSpottedDist / range) * 1.45;
        const prevDet = g.detection;
        g.detection = Math.min(1, g.detection + detectRate * proxBoost * FIXED_DT);
        g.targetX = spottedTarget.x;
        g.targetY = spottedTarget.y;
        g.targetFacing = Math.atan2(spottedTarget.y - g.y, spottedTarget.x - g.x);

        if (prevDet < 0.25 && g.detection >= 0.25 && g.state !== 'ALERT') {
          g.state = 'SUSPICIOUS';
          g.barkText = 'Hold it — who is there?!';
          g.barkTicks = 95;
          this.audio.play('suspicion');
        }

        if (g.detection >= 1) {
          if (spottedTarget.type === 'CLONE') {
            this._shatterClone(spottedTarget.ref, g);
          } else {
            if (g.state !== 'ALERT') {
              g.state = 'ALERT';
              g.barkText = 'HOSTILE SPOTTED!';
              g.barkTicks = 130;
              this.audio.play('alert');
            }
            // Instant capture if caught close up or touched while alerted
            if (closestSpottedDist <= GUARD_CAPTURE_DIST + 14) {
              this._spawnParticles(this.player.x, this.player.y, '#FF2E63', 24, 185);
              this.triggerRewind(`CAPTURED BY ${g.name}!`, true);
              return true;
            }
          }
        }
      } else {
        // Decay suspicion gradually when target is out of sight
        g.detection = Math.max(0, g.detection - 0.36 * FIXED_DT);
        if (g.state === 'ALERT' && g.detection <= 0.15) {
          g.state = 'INVESTIGATE';
          g.investigateTicks = 160;
          g.barkText = 'Lost visual... sweeping area!';
          g.barkTicks = 110;
        } else if (g.state === 'SUSPICIOUS' && g.detection <= 0.05) {
          g.state = 'PATROL';
        }
      }

      // 2. Movement & Behavioral State Machine
      if (g.state === 'DIVERTED' && g.divertTarget) {
        const d = Math.hypot(g.divertTarget.x - g.x, g.divertTarget.y - g.y);
        if (d > 10) {
          const nextPt = this._findBfsNextWaypoint(g.x, g.y, g.divertTarget.x, g.divertTarget.y);
          this._moveGuardToward(g, nextPt.x, nextPt.y, GUARD_INVESTIGATE_SPEED * speedScale);
        } else {
          g.facing = moveAngleToward(g.facing, g.divertTarget.facing, 0.09);
        }
      } else if (g.state === 'ALERT') {
        const nextPt = this._findBfsNextWaypoint(g.x, g.y, g.targetX, g.targetY);
        this._moveGuardToward(g, nextPt.x, nextPt.y, GUARD_CHASE_SPEED * speedScale);
        if (distSq(g.x, g.y, this.player.x, this.player.y) <= GUARD_CAPTURE_DIST * GUARD_CAPTURE_DIST) {
          this._spawnParticles(this.player.x, this.player.y, '#FF2E63', 24, 185);
          this.triggerRewind(`CAPTURED BY ${g.name}!`, true);
          return true;
        }
      } else if (g.state === 'SUSPICIOUS') {
        g.facing = moveAngleToward(g.facing, g.targetFacing, 0.11);
      } else if (g.state === 'INVESTIGATE') {
        const d = Math.hypot(g.targetX - g.x, g.targetY - g.y);
        if (d > 14) {
          const nextPt = this._findBfsNextWaypoint(g.x, g.y, g.targetX, g.targetY);
          this._moveGuardToward(g, nextPt.x, nextPt.y, GUARD_INVESTIGATE_SPEED * speedScale);
        } else {
          // Sweep gaze left-right while checking spot
          g.facing = normalizeAngle(g.facing + Math.sin(this.tick * 0.08) * 0.05);
        }
        g.investigateTicks--;
        if (g.investigateTicks <= 0) {
          g.state = 'PATROL';
        }
      } else {
        // PATROL state + Adaptive Deja Vu >= 35% rear glance ("Checking six...")
        if (highDejaVu && g.glanceTicks > 0) {
          g.glanceTicks--;
          const rearAngle = normalizeAngle(g.savedFacing + Math.PI);
          g.facing = moveAngleToward(g.facing, rearAngle, 0.16);
        } else {
          if (highDejaVu) {
            g.glanceCooldown--;
            if (g.glanceCooldown <= 0) {
              g.glanceCooldown = 360 + ((g.patrolIdx * 73) % 140);
              g.glanceTicks = 66; // 1.1s rear check
              g.savedFacing = g.facing;
              g.barkText = 'Checking six...';
              g.barkTicks = 85;
            }
          }

          if (g.waitTicks > 0) {
            g.waitTicks--;
          } else if (g.patrol.length > 0) {
            const wp = g.patrol[g.patrolIdx];
            const d = Math.hypot(wp.x - g.x, wp.y - g.y);
            if (d <= 8) {
              g.patrolIdx = (g.patrolIdx + 1) % g.patrol.length;
              g.waitTicks = 22;
            } else {
              const nextPt = this._hasLineOfSight(g.x, g.y, wp.x, wp.y)
                ? wp
                : this._findBfsNextWaypoint(g.x, g.y, wp.x, wp.y);
              this._moveGuardToward(g, nextPt.x, nextPt.y, GUARD_PATROL_SPEED * speedScale);
            }
          }
        }
      }

      // 3. Recompute wall/door-clipped raycast vision polygon
      this._updateGuardVisionCone(g);
    }

    return false;
  }

  _moveGuardToward(g, tx, ty, speed) {
    const dx = tx - g.x;
    const dy = ty - g.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    const step = Math.min(d, speed * FIXED_DT);
    const vx = (dx / d) * step;
    const vy = (dy / d) * step;
    g.facing = moveAngleToward(g.facing, Math.atan2(dy, dx), 0.14);
    this._moveWithSlide(g, vx, vy, GUARD_RADIUS);
  }

  // =========================================================================
  // EXTRACTION & VICTORY EVALUATION
  // =========================================================================
  _checkExtraction() {
    if (!this.player.hasVaultCore) return false;
    const ex = this.floor.extraction;
    if (distSq(this.player.x, this.player.y, ex.x, ex.y) > 26 * 26) return false;

    this._recordEvent('EXTRACT', 'EXTRACTED');
    this.loopTimelines.push({
      loop: this.loopNumber,
      label: `LIVE RUN #${this.loopNumber}`,
      color: '#00F5FF',
      endTick: Math.max(1, this.tick),
      events: [...this.currentEvents],
    });

    const elapsedSec = Math.round((this.tick / 60) * 100) / 100;
    const timeBonus = Math.max(0, Math.round((60 - elapsedSec) * 45));
    const loopBonus = Math.max(0, (MAX_LOOPS - this.loopNumber) * 400);
    const soloBonus =
      this.runFlags.standoffChoice === 'SOLO' || this.runFlags.miraDeal === 'solo' ? 1500 : 0;
    const score = 2000 + timeBonus + loopBonus + this.player.shardBonus + soloBonus;

    const ending = evaluateEnding(this.mindset, this.runFlags);
    const mindsetBars = buildMindsetBars(this.mindset);

    this.save.recordVictory(this.floorIndex, score, elapsedSec, ending.id, this.mindset);

    this.victorySummary = {
      floorName: this.floor.name,
      floorCode: this.floor.code,
      elapsedSec,
      loopsUsed: this.loopNumber,
      dejaVu: Math.round(this.dejaVu),
      shardsCollected: this.player.shardsCollected,
      totalShards: this.floor.shards.length,
      score,
      ending,
      mindsetBars,
      timelines: [...this.loopTimelines],
      hasNextFloor: this.floorIndex < getFloorCount() - 1,
    };

    this.state = STATES.VICTORY;
    this.audio.play('victory');
    this._spawnParticles(ex.x, ex.y, '#10B981', 36, 210);
    return true;
  }

  // =========================================================================
  // HUD HELPER QUERIES
  // =========================================================================
  getRemainingSeconds() {
    const remTicks = Math.max(0, LOOP_TICKS - this.tick);
    return remTicks / 60;
  }

  formatStepKey(stepKey) {
    if (!this.useNumericSteps) return stepKey;
    const map = { A: '1', B: '2', C: '3', D: '4' };
    return map[stepKey] || stepKey;
  }

  getCurrentObjective() {
    if (!this.floor) return '';
    const k = (s) => this.formatStepKey(s);
    if (this.player.hasVaultCore) {
      if (this.floorIndex === 1) {
        const d2 = this.floor.doors.find((d) => d.id === 'D2');
        if (d2 && !d2.open) return `GO TO [${k('B')}] & PRESS ${k('B')} TO OPEN EXIT D2`;
      }
      if (this.floorIndex === 2) {
        const d3 = this.floor.doors.find((d) => d.id === 'D3');
        if (d3 && !d3.open) return `UNLOCK EXIT D3 (${k('A')} + ${k('C')} OR COMMS ${k('D')}) -> EXTRACT`;
      }
      return 'VAULT CORE SECURED -> REACH EXTRACTION PAD';
    }
    const d1 = this.floor.doors.find((d) => d.id === 'D1');
    if (d1 && !d1.open && this.player.x < d1.x) {
      return `GO TO STEP [${k('A')}] & PRESS ${k('A')} TO OPEN DOOR D1`;
    }
    const l1 = this.floor.lasers.find((l) => l.id === 'L1');
    if (l1 && l1.active) {
      if (this.floorIndex === 0) return `GO TO STEP [${k('B')}] & PRESS ${k('B')} TO DROP LASER L1`;
      if (this.floorIndex === 1) return `PRESS [${k('C')}] (LASER L1) & [${k('B')}] (EXIT D2) -> GRAB CORE`;
      return `PRESS [${k('B')}] (DROP L2) -> PRESS [${k('C')}] (DROP L1 + D3)`;
    }
    return 'GRAB GOLDEN VAULT CORE INSIDE VAULT ROOM';
  }

  // Returns live status for the 4 Control Panel Step Buttons [A] [B] [C] [D]
  getStepButtonsState() {
    const defaultMeta = [
      { key: 'A', sub: 'D1' },
      { key: 'B', sub: 'L1' },
      { key: 'C', sub: 'COMMS' },
      { key: 'D', sub: 'TRAP' },
    ];
    if (!this.floor) {
      return defaultMeta.map((m) => ({ ...m, ready: false, active: false, progress: 0 }));
    }

    const playing = this.state === STATES.PLAYING;
    const px = this.player.x;
    const py = this.player.y;
    const range = 78;

    return this.floor.stepMeta.map((m) => {
      let ready = false;
      let active = false;
      let progress = 0;

      if (playing) {
        for (const pl of this.floor.plates) {
          if (pl.stepKey === m.key) {
            if (pl.pressed) active = true;
            if (Math.hypot(px - pl.x, py - pl.y) <= range) ready = true;
          }
        }
        for (const t of this.floor.terminals) {
          if (t.stepKey === m.key) {
            if (t.hacked) active = true;
            progress = t.progress;
            if (!t.hacked && Math.hypot(px - t.x, py - t.y) <= range) ready = true;
          }
        }
        for (const c of this.floor.comms) {
          if (c.stepKey === m.key) {
            if (Math.hypot(px - c.x, py - c.y) <= range) ready = true;
          }
        }
        for (const tw of this.floor.tripwires) {
          if (tw.armed && tw.stepKey === m.key) {
            progress = Math.max(progress, tw.disarmProgress);
            if (Math.hypot(px - tw.x, py - tw.y) <= range) ready = true;
          }
        }
      }

      return { key: m.key, sub: m.sub, ready, active, progress };
    });
  }
}
