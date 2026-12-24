// Core constants, palette, state machine enums, and gameplay tuning
// 60 SECONDS TO BETRAYAL

export const GAME_TITLE = '60 SECONDS TO BETRAYAL';
export const GAME_VERSION = '1.0.0';

// Resolution-independent virtual canvas (16:9)
export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// 24x12 tile arena at 48x48 pixels = 1152x576 centered cleanly between HUD & bottom strip
export const GRID_COLS = 24;
export const GRID_ROWS = 12;
export const TILE_SIZE = 48;
export const ARENA_W = GRID_COLS * TILE_SIZE; // 1152
export const ARENA_H = GRID_ROWS * TILE_SIZE; // 576
export const GRID_X = Math.floor((CANVAS_W - ARENA_W) / 2); // 64
export const GRID_Y = 86; // Top HUD: 0..84, Arena: 86..662, Bottom strip: 666..714

// Fixed-timestep deterministic simulation
export const TICK_RATE = 60;
export const FIXED_DT = 1 / TICK_RATE;
export const MAX_FRAME_DT = 0.05;
export const LOOP_SECONDS = 60;
export const LOOP_TICKS = LOOP_SECONDS * TICK_RATE; // 3600 (ticks 0..3599)
export const MAX_LOOPS = 5; // 5 Chrono-Loop charges -> up to 4 Ghost Clones (#1..#4)

// Finite State Machine
export const STATES = Object.freeze({
  TITLE: 'TITLE',
  FLOOR_SELECT: 'FLOOR_SELECT',
  BRIEFING: 'BRIEFING',
  PLAYING: 'PLAYING',
  DIALOGUE: 'DIALOGUE',
  REWINDING: 'REWINDING',
  VICTORY: 'VICTORY',
  FAILED: 'FAILED',
  PAUSED: 'PAUSED',
});

// Action bitmask recorded per tick in compact Ghost Clone tuples [x10, y10, deg, mask]
export const ACT = Object.freeze({
  NONE: 0,
  USE: 1 << 0,
  DECOY: 1 << 1,
  SPRINT: 1 << 2,
});

// Entity physics & interaction tuning
export const PLAYER_RADIUS = 12.5;
export const CORNER_SLIDE_PX = 9;
export const PLAYER_WALK_SPEED = 176;
export const PLAYER_SPRINT_SPEED = 248;
export const GUARD_RADIUS = 13.5;
export const GUARD_PATROL_SPEED = 90;
export const GUARD_INVESTIGATE_SPEED = 122;
export const GUARD_CHASE_SPEED = 152;
export const GUARD_FOV_DEG = 68;
export const GUARD_VISION_RANGE = 224;
export const GUARD_CAPTURE_DIST = 26;

export const PLATE_RADIUS = 24;
export const PLATE_GRACE_TICKS = 18; // 0.30s mechanical latch feel
export const INTERACT_RANGE = 54;
export const HACK_DURATION_TICKS = 144; // 2.40s
export const FAST_HACK_TICKS = 72; // 1.20s (VEX Fast-Bypass)
export const DISARM_DURATION_TICKS = 84; // 1.40s
export const TRIPWIRE_TRIGGER_RADIUS = 15;
export const TRIPWIRE_DISARM_RANGE = 58;
export const DECOY_COOLDOWN_TICKS = 270; // 4.5s
export const DECOY_ALERT_RADIUS = 230;
export const DECOY_MEMORY_RADIUS = 115;
export const SPRINT_NOISE_RADIUS = 152;
export const REWIND_ANIM_TICKS = 42; // 0.70s VHS Chrono-Rewind glitch transition

// Adaptive Deja Vu thresholds
export const DEJA_VU_GLANCE_THRESHOLD = 35;
export const DEJA_VU_TRIPWIRE_THRESHOLD = 45;
export const DEJA_VU_IGNORE_DECOY_THRESHOLD = 65;
export const DEJA_VU_PER_REWIND = 14;
export const DEJA_VU_CLONE_SHATTER = 15;

// Visual palette
export const COLORS = Object.freeze({
  BG_DEEP: '#070A12',
  FLOOR_A: '#0B0F1A',
  FLOOR_B: '#111827',
  WALL_TOP: '#1E293B',
  WALL_SOUTH: '#0F172A',
  WALL_EDGE: '#38BDF8',
  PLAYER: '#00F5FF',
  VAULT_CORE: '#FFD166',
  SHARD_CYAN: '#38BDF8',
  SHARD_AMBER: '#F59E0B',
  SHARD_MIRA: '#F472B6',
  EXTRACTION: '#10B981',
  WIRE_LOCKED: '#FF2E63',
  WIRE_ACTIVE: '#34D399',
  CONE_PATROL: 'rgba(226, 232, 240, 0.16)',
  CONE_SUSPICION: 'rgba(250, 204, 21, 0.28)',
  CONE_ALERT: 'rgba(255, 46, 99, 0.34)',
  SUSPICION: '#FACC15',
  ALERT: '#FF2E63',
  HUD_BG: 'rgba(9, 14, 26, 0.84)',
  HUD_BORDER: 'rgba(56, 189, 248, 0.28)',
  TEXT_PRIMARY: '#F1F5F9',
  TEXT_MUTED: '#94A3B8',
});

// Ghost Clones #1 - #4 styling + Colorblind symbols
export const CLONE_STYLES = Object.freeze([
  Object.freeze({ id: 1, name: 'CLONE #1', color: '#A855F7', rgb: '168, 85, 247', symbol: '^', label: 'VIOLET' }),
  Object.freeze({ id: 2, name: 'CLONE #2', color: '#EC4899', rgb: '236, 72, 153', symbol: 'S', label: 'MAGENTA' }),
  Object.freeze({ id: 3, name: 'CLONE #3', color: '#F97316', rgb: '249, 115, 22', symbol: 'D', label: 'AMBER' }),
  Object.freeze({ id: 4, name: 'CLONE #4', color: '#22C55E', rgb: '34, 197, 94', symbol: '*', label: 'EMERALD' }),
]);

export const VOLUME_STEPS = Object.freeze([0.25, 0.5, 0.75, 1.0]);

export const ENDING_IDS = Object.freeze([
  'GHOST_SYNDICATE',
  'COLD_MASTERMIND',
  'PHANTOM_ARCHITECT',
  'RUTHLESS_OPERATOR',
]);

export const ENDINGS = Object.freeze({
  GHOST_SYNDICATE: Object.freeze({
    id: 'GHOST_SYNDICATE',
    title: 'THE GHOST SYNDICATE',
    color: '#10B981',
    subtitle: 'Honor Among Shadows',
    summary: 'You honored your pacts under pressure and turned insider trust into an unbreakable silent alliance.',
    mindsetNote: 'High-trust reciprocity builds durable leverage when both sides prove restraint.',
  }),
  COLD_MASTERMIND: Object.freeze({
    id: 'COLD_MASTERMIND',
    title: 'COLD MASTERMIND',
    color: '#38BDF8',
    subtitle: 'Three Moves Ahead',
    summary: 'Every trap was anticipated, audited, or flipped back on its architect before the alarm even armed.',
    mindsetNote: 'Reading incentives and verifying claims beats blind trust or blind aggression.',
  }),
  PHANTOM_ARCHITECT: Object.freeze({
    id: 'PHANTOM_ARCHITECT',
    title: 'PHANTOM ARCHITECT',
    color: '#A855F7',
    subtitle: 'Zero Debt, Zero Trace',
    summary: 'You rejected every brokered shortcut and synchronized your own echoes to crack the vault alone.',
    mindsetNote: 'Self-reliance eliminates third-party betrayal risk at the cost of higher execution discipline.',
  }),
  RUTHLESS_OPERATOR: Object.freeze({
    id: 'RUTHLESS_OPERATOR',
    title: 'RUTHLESS OPERATOR',
    color: '#FF2E63',
    subtitle: 'Take Everything, Trust Nobody',
    summary: 'You burned bridges, seized every hidden asset, and outran the storm of retaliation you triggered.',
    mindsetNote: 'Short-term extraction maximizes loot, but turns every future ally into an immediate adversary.',
  }),
});
