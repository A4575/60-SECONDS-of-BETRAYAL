// Application entry point: 60Hz Fixed-Timestep Loop, Keyboard/Mouse/Multi-Touch Gamepad,
// Responsive Touch Deck Management, Service Worker Registration, & PWA Install Prompt

import {
  CANVAS_H,
  CANVAS_W,
  FIXED_DT,
  MAX_FRAME_DT,
  MAX_LOOPS,
  STATES,
} from './config.js';
import { SaveManager } from './storage.js';
import { CyberAudio } from './audio.js';
import { createTextureAtlas } from './textures.js';
import { GameEngine } from './engine.js';
import { GameRenderer } from './renderer.js';

const appShell = document.getElementById('app-shell');
const stageWrap = document.getElementById('stage-wrap');
const canvas = document.getElementById('game-canvas');
const touchDeck = document.getElementById('touch-deck');
const deckStatus = document.getElementById('deck-status');
const deckPauseBtn = document.getElementById('deck-pause-btn');

const joyZone = document.getElementById('joy-zone');
const joyPuck = document.getElementById('joy-puck');
const btnRewind = document.getElementById('btn-rewind');
const btnRewindSub = document.getElementById('btn-rewind-sub');
const btnDecoy = document.getElementById('btn-decoy');
const btnDecoySub = document.getElementById('btn-decoy-sub');
const btnSprint = document.getElementById('btn-sprint');
const btnUse = document.getElementById('btn-use');
const btnUseTitle = document.getElementById('btn-use-title');
const btnUseSub = document.getElementById('btn-use-sub');
const stepBtns = {
  A: { el: document.getElementById('step-btn-A'), sub: document.getElementById('step-sub-A') },
  B: { el: document.getElementById('step-btn-B'), sub: document.getElementById('step-sub-B') },
  C: { el: document.getElementById('step-btn-C'), sub: document.getElementById('step-sub-C') },
  D: { el: document.getElementById('step-btn-D'), sub: document.getElementById('step-sub-D') },
};

const pwaInstallBtn = document.getElementById('pwa-install-btn');
const iosInstallPill = document.getElementById('ios-install-pill');
const iosPillClose = document.getElementById('ios-pill-close');

// Boot subsystems
const saveManager = new SaveManager();
const audio = new CyberAudio(saveManager.data.settings);
const textures = createTextureAtlas();
const engine = new GameEngine(audio, saveManager);
const renderer = new GameRenderer(canvas, textures);

// =========================================================================
// INPUT STATE (KEYBOARD + ANALOG MULTI-TOUCH GAMEPAD)
// =========================================================================
const keys = new Set();
const touchState = {
  joyPointerId: null,
  joyX: 0,
  joyY: 0,
  sprint: false,
  use: false,
  stepUseHeld: false,
  decoy: false,
  rewindQueued: false,
};
let keyRewindQueued = false;

function isTouchCapableDevice() {
  return (
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    navigator.maxTouchPoints > 0
  );
}

function shouldShowTouchDeck() {
  const pref = saveManager.data.settings.touchControls;
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return isTouchCapableDevice();
}

function syncCanvasViewport() {
  const isPortraitTouch =
    appShell.classList.contains('touch-on') && window.innerHeight > window.innerWidth;
  if (isPortraitTouch) {
    const sw = Math.max(240, stageWrap.clientWidth || window.innerWidth);
    const sh = Math.max(240, stageWrap.clientHeight || Math.round(window.innerHeight * 0.65));
    const vw = 680;
    const vh = Math.max(660, Math.min(1180, Math.round(vw * (sh / sw))));
    if (canvas.width !== vw || canvas.height !== vh) {
      canvas.width = vw;
      canvas.height = vh;
    }
    renderer.setViewport(true, vw, vh);
  } else {
    if (canvas.width !== CANVAS_W || canvas.height !== CANVAS_H) {
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
    }
    renderer.setViewport(false, CANVAS_W, CANVAS_H);
  }
}

function syncTouchDeckVisibility() {
  const show = shouldShowTouchDeck();
  if (show) {
    touchDeck.classList.remove('hidden');
    appShell.classList.add('touch-on');
  } else {
    touchDeck.classList.add('hidden');
    appShell.classList.remove('touch-on');
  }
  requestAnimationFrame(syncCanvasViewport);
}

window.addEventListener('resize', syncCanvasViewport, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(syncCanvasViewport, 120), { passive: true });

// First-gesture audio unlock for iOS / Android / Desktop browsers
function unlockAudioOnce() {
  audio.unlock();
}
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('keydown', unlockAudioOnce, { passive: true });

// =========================================================================
// VIRTUAL CANVAS COORDINATE MAPPING & UI BUTTON DISPATCH
// =========================================================================
function clientToVirtual(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return { x: -1, y: -1 };
  return {
    x: ((clientX - rect.left) / rect.width) * canvas.width,
    y: ((clientY - rect.top) / rect.height) * canvas.height,
  };
}

function handleCanvasButton(btn) {
  if (!btn) return;
  const id = btn.id;

  if (id === 'TITLE_START') {
    engine.startFloor(0);
  } else if (id === 'TITLE_FLOORS') {
    engine.openFloorSelect();
  } else if (id === 'TITLE_SETTINGS') {
    engine.prevStateBeforePause = STATES.TITLE;
    engine.state = STATES.PAUSED;
    audio.play('ui_confirm');
  } else if (id === 'FLOOR_BACK') {
    engine.goToTitle();
  } else if (id.startsWith('FLOOR_')) {
    engine.startFloor(btn.data.floorIndex);
  } else if (id.startsWith('DLG_CHOICE_')) {
    engine.selectDialogueChoice(btn.data.choiceIndex);
  } else if (id === 'HUD_PAUSE') {
    engine.pauseGame();
  } else if (id === 'PAUSE_RESUME') {
    engine.resumeGame();
  } else if (id === 'PAUSE_RESTART') {
    engine.startFloor(engine.floorIndex);
  } else if (id === 'PAUSE_TITLE') {
    engine.goToTitle();
  } else if (id === 'SET_MUTE') {
    const nextMuted = !saveManager.data.settings.muted;
    saveManager.updateSettings({ muted: nextMuted });
    audio.setMuted(nextMuted);
    if (!nextMuted) audio.play('ui_confirm');
  } else if (id.startsWith('SET_VOL_')) {
    const vol = btn.data.volume;
    saveManager.updateSettings({ volume: vol, muted: false });
    audio.setMuted(false);
    audio.setVolume(vol);
    audio.play('ui_confirm');
  } else if (id === 'SET_TOUCH') {
    const cur = saveManager.data.settings.touchControls;
    const next = cur === 'auto' ? 'on' : cur === 'on' ? 'off' : 'auto';
    saveManager.updateSettings({ touchControls: next });
    syncTouchDeckVisibility();
    audio.play('ui_confirm');
  } else if (id === 'SET_COLORBLIND') {
    saveManager.updateSettings({ colorblind: !saveManager.data.settings.colorblind });
    audio.play('ui_confirm');
  } else if (id === 'SET_REDUCED') {
    saveManager.updateSettings({ reducedMotion: !saveManager.data.settings.reducedMotion });
    audio.play('ui_confirm');
  } else if (id === 'VIC_NEXT') {
    engine.startFloor(engine.floorIndex + 1);
  } else if (id === 'VIC_REPLAY' || id === 'FAIL_RETRY') {
    engine.startFloor(engine.floorIndex);
  } else if (id === 'VIC_FLOORS' || id === 'FAIL_FLOORS') {
    engine.openFloorSelect();
  }
}

canvas.addEventListener('pointermove', (e) => {
  const pt = clientToVirtual(e.clientX, e.clientY);
  const hit = renderer.setHoverPoint(pt.x, pt.y);
  canvas.classList.toggle('pointer-hover', Boolean(hit));
});

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  const pt = clientToVirtual(e.clientX, e.clientY);
  const hit = renderer.hitTest(pt.x, pt.y);
  if (hit) {
    handleCanvasButton(hit);
  }
});

// =========================================================================
// KEYBOARD CONTROLS (PC)
// =========================================================================
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    code === 'Space'
  ) {
    e.preventDefault();
  }

  const isRepeat = e.repeat;
  keys.add(code);

  if (isRepeat) return;

  // Pause / Escape navigation
  if (code === 'KeyP' || code === 'Escape') {
    if (engine.state === STATES.PLAYING || engine.state === STATES.DIALOGUE) {
      engine.pauseGame();
    } else if (engine.state === STATES.PAUSED) {
      engine.resumeGame();
    } else if (engine.state === STATES.FLOOR_SELECT && code === 'Escape') {
      engine.goToTitle();
    }
    return;
  }

  // Title quick start
  if (engine.state === STATES.TITLE && (code === 'Enter' || code === 'Space')) {
    engine.startFloor(0);
    return;
  }

  // Floor select shortcuts 1 / 2 / 3
  if (engine.state === STATES.FLOOR_SELECT) {
    if (code === 'Digit1') engine.startFloor(0);
    else if (code === 'Digit2') engine.startFloor(1);
    else if (code === 'Digit3') engine.startFloor(2);
    return;
  }

  // Briefing & Mid-heist Dialogue choices 1 / 2 / 3
  if (engine.state === STATES.BRIEFING || engine.state === STATES.DIALOGUE) {
    if (code === 'Digit1') engine.selectDialogueChoice(0);
    else if (code === 'Digit2') engine.selectDialogueChoice(1);
    else if (code === 'Digit3') engine.selectDialogueChoice(2);
    return;
  }

  // Victory / Failed quick actions
  if (engine.state === STATES.VICTORY && code === 'Enter') {
    if (engine.victorySummary && engine.victorySummary.hasNextFloor) {
      engine.startFloor(engine.floorIndex + 1);
    } else {
      engine.startFloor(engine.floorIndex);
    }
    return;
  }
  if (engine.state === STATES.FAILED && (code === 'Enter' || code === 'KeyR')) {
    engine.startFloor(engine.floorIndex);
    return;
  }

    // Gameplay Chrono-Rewind [R] and quick Step Keys [1-4] for A/B/C/D on PC
    if (engine.state === STATES.PLAYING) {
      if (code === 'KeyR') {
        keyRewindQueued = true;
      } else if (code === 'Digit1') {
        engine.triggerStepKey('A');
      } else if (code === 'Digit2') {
        engine.triggerStepKey('B');
      } else if (code === 'Digit3') {
        engine.triggerStepKey('C');
      } else if (code === 'Digit4') {
        engine.triggerStepKey('D');
      }
    }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  resetTouchInputs();
});

// =========================================================================
// MULTI-TOUCH VIRTUAL JOYSTICK & 2x2 ACTION PAD
// =========================================================================
function resetTouchInputs() {
  touchState.joyPointerId = null;
  touchState.joyX = 0;
  touchState.joyY = 0;
  touchState.sprint = false;
  touchState.use = false;
  touchState.stepUseHeld = false;
  touchState.decoy = false;
  joyPuck.style.transform = 'translate(0px, 0px)';
  btnSprint.classList.remove('pressed');
  btnUse.classList.remove('pressed');
  Object.values(stepBtns).forEach((s) => s.el && s.el.classList.remove('pressed'));
  btnDecoy.classList.remove('pressed');
  btnRewind.classList.remove('pressed');
}

function updateJoystickFromClient(clientX, clientY) {
  const rect = joyZone.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = Math.min(rect.width, rect.height) * 0.34;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR && dist > 0) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  joyPuck.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

  const normX = maxR > 0 ? dx / maxR : 0;
  const normY = maxR > 0 ? dy / maxR : 0;
  const mag = Math.hypot(normX, normY);
  if (mag < 0.12) {
    touchState.joyX = 0;
    touchState.joyY = 0;
  } else {
    touchState.joyX = normX;
    touchState.joyY = normY;
  }
}

joyZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (touchState.joyPointerId !== null) return;
  touchState.joyPointerId = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  updateJoystickFromClient(e.clientX, e.clientY);
});

joyZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touchState.joyPointerId) return;
  e.preventDefault();
  updateJoystickFromClient(e.clientX, e.clientY);
});

function releaseJoystick(e) {
  if (e.pointerId !== touchState.joyPointerId) return;
  touchState.joyPointerId = null;
  touchState.joyX = 0;
  touchState.joyY = 0;
  joyPuck.style.transform = 'translate(0px, 0px)';
}
joyZone.addEventListener('pointerup', releaseJoystick);
joyZone.addEventListener('pointercancel', releaseJoystick);

function bindHoldPadButton(el, propName) {
  let activePointer = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    activePointer = e.pointerId;
    el.setPointerCapture(e.pointerId);
    touchState[propName] = true;
    el.classList.add('pressed');
  });
  const end = (e) => {
    if (e.pointerId !== activePointer) return;
    activePointer = null;
    touchState[propName] = false;
    el.classList.remove('pressed');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

bindHoldPadButton(btnSprint, 'sprint');
bindHoldPadButton(btnUse, 'use');
bindHoldPadButton(btnDecoy, 'decoy');

btnRewind.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  btnRewind.classList.add('pressed');
  if (engine.state === STATES.PLAYING) {
    touchState.rewindQueued = true;
  }
});
const endRewindBtn = () => btnRewind.classList.remove('pressed');
btnRewind.addEventListener('pointerup', endRewindBtn);
btnRewind.addEventListener('pointercancel', endRewindBtn);

// Bind the 4 Centered Step Key Buttons [A] [B] [C] [D]
for (const key of ['A', 'B', 'C', 'D']) {
  const ref = stepBtns[key];
  if (!ref || !ref.el) continue;
  const { el } = ref;
  let pid = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    pid = e.pointerId;
    el.setPointerCapture(e.pointerId);
    el.classList.add('pressed');
    touchState.stepUseHeld = true;
    engine.triggerStepKey(key);
  });
  const endStep = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    touchState.stepUseHeld = false;
    el.classList.remove('pressed');
  };
  el.addEventListener('pointerup', endStep);
  el.addEventListener('pointercancel', endStep);
}

deckPauseBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (engine.state === STATES.PLAYING || engine.state === STATES.DIALOGUE) {
    engine.pauseGame();
  } else if (engine.state === STATES.PAUSED) {
    engine.resumeGame();
  }
});

// Sync live touch button badges (interactable emerald highlight, decoy cooldown, charges left)
function syncTouchDeckLabels() {
  if (touchDeck.classList.contains('hidden')) return;

  const playing = engine.state === STATES.PLAYING;
  const chargesLeft = Math.max(0, MAX_LOOPS - engine.loopNumber);
  btnRewindSub.textContent = playing ? `${chargesLeft} LEFT` : 'CLONE';

  const cdTicks = engine.player.decoyCooldown;
  if (playing && cdTicks > 0) {
    btnDecoy.classList.add('cooldown');
    btnDecoySub.textContent = `${(cdTicks / 60).toFixed(1)}s`;
  } else {
    btnDecoy.classList.remove('cooldown');
    btnDecoySub.textContent = 'PING';
  }

  const it = playing ? engine.player.interactTarget : null;
  if (it) {
    btnUse.classList.add('interact-ready');
    btnUseTitle.textContent = `STEP ${it.stepKey}`;
    btnUseSub.textContent = 'PRESS';
  } else {
    btnUse.classList.remove('interact-ready');
    btnUseTitle.textContent = 'USE';
    btnUseSub.textContent = 'OPEN';
  }

  // Sync the 4 Centered Step Key Buttons [A] [B] [C] [D]
  const steps = engine.getStepButtonsState();
  for (const st of steps) {
    const ref = stepBtns[st.key];
    if (!ref || !ref.el || !ref.sub) continue;
    ref.el.classList.toggle('step-ready', st.ready);
    ref.el.classList.toggle('step-done', st.active && !st.ready);
    if (st.progress > 0 && st.progress < 1) {
      ref.sub.textContent = `${Math.round(st.progress * 100)}%`;
    } else if (st.active) {
      ref.sub.textContent = 'OPEN';
    } else {
      ref.sub.textContent = st.sub;
    }
  }

  if (playing) {
    deckStatus.textContent = `LOOP ${engine.loopNumber}/${MAX_LOOPS} • ${engine.getRemainingSeconds().toFixed(1)}s`;
  } else if (engine.state === STATES.PAUSED) {
    deckStatus.textContent = 'PAUSED';
  } else {
    deckStatus.textContent = engine.state;
  }
}

// =========================================================================
// PWA INSTALL PROMPT & SERVICE WORKER REGISTRATION
// =========================================================================
let deferredInstallPrompt = null;
let iosPillDismissed = false;

function isIosSafariStandaloneEligible() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  return isIos && !isStandalone;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  syncPwaBanners();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  syncPwaBanners();
});

pwaInstallBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  audio.play('ui_confirm');
  deferredInstallPrompt.prompt();
  try {
    await deferredInstallPrompt.userChoice;
  } catch {
    // Ignore dismissed prompt errors
  }
  deferredInstallPrompt = null;
  syncPwaBanners();
});

iosPillClose.addEventListener('click', () => {
  iosPillDismissed = true;
  audio.play('ui_cancel');
  syncPwaBanners();
});

function syncPwaBanners() {
  const onTitle = engine.state === STATES.TITLE;
  if (onTitle && deferredInstallPrompt) {
    pwaInstallBtn.classList.remove('hidden');
  } else {
    pwaInstallBtn.classList.add('hidden');
  }

  if (onTitle && !deferredInstallPrompt && !iosPillDismissed && isIosSafariStandaloneEligible()) {
    iosInstallPill.classList.remove('hidden');
  } else {
    iosInstallPill.classList.add('hidden');
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Service worker registration gracefully skipped on unsupported origins
    });
  });
}

// =========================================================================
// MAIN FIXED-TIMESTEP 60Hz GAME LOOP
// =========================================================================
function readFrameInput() {
  let kx = 0;
  let ky = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;

  if (kx !== 0 && ky !== 0) {
    const inv = 1 / Math.SQRT2;
    kx *= inv;
    ky *= inv;
  }

  const moveX = Math.abs(touchState.joyX) > 0.01 ? touchState.joyX : kx;
  const moveY = Math.abs(touchState.joyY) > 0.01 ? touchState.joyY : ky;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprint;
  const use = keys.has('KeyE') || keys.has('Space') || touchState.use || touchState.stepUseHeld;
  const decoy = keys.has('KeyQ') || touchState.decoy;
  const rewindPressed = keyRewindQueued || touchState.rewindQueued;
  keyRewindQueued = false;
  touchState.rewindQueued = false;

  return { moveX, moveY, sprint, use, decoy, rewindPressed };
}

syncTouchDeckVisibility();
syncCanvasViewport();
syncPwaBanners();

let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  accumulator += dt;

  while (accumulator >= FIXED_DT) {
    const input = readFrameInput();
    engine.step(input);
    accumulator -= FIXED_DT;
  }

  syncCanvasViewport();
  const touchActive = !touchDeck.classList.contains('hidden');
  engine.useNumericSteps = !touchActive;
  renderer.render(engine, touchActive);
  syncTouchDeckLabels();
  syncPwaBanners();

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
