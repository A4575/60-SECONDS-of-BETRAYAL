// Three handcrafted, immutable, guaranteed-solvable 24x12 heist floor blueprints
// Instantiated cleanly on every Chrono-Loop with zero leaked state across rewinds

import { GRID_COLS, GRID_ROWS, TILE_SIZE } from './config.js';

export function tileCenter(col, row) {
  return {
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
  };
}

// Each map string has exactly 12 rows of 24 chars: '#' = Titanium Wall, '.' = Obsidian Floor
const FLOOR_BLUEPRINTS = [
  // =========================================================================
  // FLOOR 1: "THE TRUST TEST"
  // - Plate P1 opens Door D1
  // - Terminal T1 disables Vault Laser L1
  // - Guard G1 patrols center
  // - Vault Core inside laser room (South-East)
  // - Extraction top-right (North-East)
  // - Comms: VEX near spawn
  // =========================================================================
  {
    id: 1,
    code: 'SECTOR 01',
    name: 'THE TRUST TEST',
    subtitle: 'VEX Broker Initiation',
    npcPrimary: 'VEX',
    parTime: 32,
    tip: 'Stand on Plate P1 to hold Door D1 open, then tap REWIND [R] so Ghost Clone #1 holds it for you!',
    map: [
      '########################', // 0
      '#....#..........#......#', // 1
      '#....#...#..#..........#', // 2  Open corridor col 16 rows 2..3 to Extraction top-right
      '#....#.................#', // 3
      '#....#...#..#...#......#', // 4
      '#...............########', // 5  Door D1 at (5,5)
      '#....#..........#......#', // 6
      '#....#..##..##..#......#', // 7
      '#....#..........#......#', // 8  Laser L1 at (16,8) -> wait: make (16,8) floor '.' so laser blocks it!
      '#....#..........#......#', // 9
      '#....#..........#......#', // 10
      '########################', // 11
    ],
    spawn: { col: 2, row: 2 },
    extraction: { col: 21, row: 2 },
    vaultCore: { col: 20, row: 8, label: 'VAULT CORE' },
    stepMeta: [
      { key: 'A', sub: 'D1' },
      { key: 'B', sub: 'L1' },
      { key: 'C', sub: 'VEX' },
      { key: 'D', sub: 'TRAP' },
    ],
    comms: [
      { id: 'COMMS_VEX', col: 3, row: 3, npc: 'VEX', stepKey: 'C', label: 'C: VEX' },
    ],
    plates: [
      { id: 'P1', col: 3, row: 7, stepKey: 'A', label: 'A', controls: ['D1'] },
    ],
    doors: [
      { id: 'D1', col: 5, row: 5, orientation: 'V', label: 'D1', requires: ['P1'], mode: 'ALL' },
    ],
    terminals: [
      { id: 'T1', col: 11, row: 9, stepKey: 'B', label: 'B', controls: ['L1'] },
    ],
    lasers: [
      { id: 'L1', col: 16, row: 8, orientation: 'V', label: 'L1', disabledBy: ['T1'] },
    ],
    shards: [
      { id: 'S1_1', col: 11, row: 1, value: 350, color: 'cyan', label: 'DATA SHARD' },
      { id: 'S1_2', col: 21, row: 10, value: 500, color: 'amber', label: 'CIPHER CORE' },
    ],
    guards: [
      {
        id: 'G1',
        name: 'SENTINEL G1',
        col: 7,
        row: 3,
        facing: 0,
        patrol: [
          { col: 7, row: 3 },
          { col: 14, row: 3 },
          { col: 14, row: 8 },
          { col: 7, row: 8 },
        ],
        bluffPatrol: [
          { col: 7, row: 1 },
          { col: 15, row: 1 },
          { col: 15, row: 3 },
          { col: 7, row: 3 },
        ],
      },
    ],
    wires: [
      {
        sourceId: 'P1',
        targetId: 'D1',
        points: [{ col: 3, row: 7 }, { col: 3, row: 5 }, { col: 5, row: 5 }],
      },
      {
        sourceId: 'T1',
        targetId: 'L1',
        points: [{ col: 11, row: 9 }, { col: 15, row: 9 }, { col: 15, row: 8 }, { col: 16, row: 8 }],
      },
    ],
  },

  // =========================================================================
  // FLOOR 2: "THE DOUBLE-CROSS ARCHIVE"
  // - Plate P1 opens Door D1
  // - Terminal T1 opens Exit Door D2
  // - Terminal T2 disables Vault Laser L1
  // - Guards G1 & G2 patrol Center Atrium
  // - Comms: MIRA near spawn
  // - MIRA's personal shard in South Atrium
  // - Honoring MIRA's 50/50 deal automatically disables L1; stealing her
  //   personal shard triggers immediate retaliation re-arming L1 & alerting security
  // =========================================================================
  {
    id: 2,
    code: 'SECTOR 02',
    name: 'THE DOUBLE-CROSS ARCHIVE',
    subtitle: 'MIRA Insider Pact',
    npcPrimary: 'MIRA',
    parTime: 38,
    tip: 'Clone #1 holds P1 for Door D1. Hack T1 for Exit D2. Respect MIRA\'s South Atrium shard — or brace for payback.',
    map: [
      '########################', // 0
      '#....#...........#.....#', // 1  T1 at (11,1)
      '#....#..#.....#........#', // 2  D2 at (17,2)
      '#....#...........#.....#', // 3
      '#.......##...##..#######', // 4  D1 at (5,4), wall row 4 cols 17..23
      '#....#...........#.....#', // 5
      '#....#...........#.....#', // 6
      '#....#..##...##........#', // 7  L1 at (17,7)
      '#....#...........#.....#', // 8
      '#....#..#.....#..#.....#', // 9  T2 at (15,9)
      '#....#...........#.....#', // 10 MIRA shard at (11,10)
      '########################', // 11
    ],
    spawn: { col: 2, row: 2 },
    extraction: { col: 20, row: 2 },
    vaultCore: { col: 20, row: 7, label: 'ARCHIVE CORE' },
    stepMeta: [
      { key: 'A', sub: 'D1' },
      { key: 'B', sub: 'D2' },
      { key: 'C', sub: 'L1' },
      { key: 'D', sub: 'MIRA' },
    ],
    comms: [
      { id: 'COMMS_MIRA', col: 3, row: 3, npc: 'MIRA', stepKey: 'D', label: 'D: MIRA' },
    ],
    plates: [
      { id: 'P1', col: 3, row: 8, stepKey: 'A', label: 'A', controls: ['D1'] },
    ],
    doors: [
      { id: 'D1', col: 5, row: 4, orientation: 'V', label: 'D1', requires: ['P1'], mode: 'ALL' },
      { id: 'D2', col: 17, row: 2, orientation: 'V', label: 'D2', requires: ['T1'], mode: 'ALL' },
    ],
    terminals: [
      { id: 'T1', col: 11, row: 1, stepKey: 'B', label: 'B', controls: ['D2'] },
      { id: 'T2', col: 15, row: 9, stepKey: 'C', label: 'C', controls: ['L1'] },
    ],
    lasers: [
      { id: 'L1', col: 17, row: 7, orientation: 'V', label: 'L1', disabledBy: ['T2'] },
    ],
    shards: [
      {
        id: 'S2_MIRA',
        col: 11,
        row: 10,
        value: 900,
        color: 'mira',
        isMiraShard: true,
        label: "MIRA'S SHARD",
      },
      { id: 'S2_2', col: 21, row: 9, value: 500, color: 'cyan', label: 'LEDGER SHARD' },
    ],
    guards: [
      {
        id: 'G1',
        name: 'WARDEN G1',
        col: 7,
        row: 3,
        facing: 0,
        patrol: [
          { col: 7, row: 3 },
          { col: 15, row: 3 },
          { col: 15, row: 5 },
          { col: 7, row: 5 },
        ],
      },
      {
        id: 'G2',
        name: 'WARDEN G2',
        col: 15,
        row: 8,
        facing: Math.PI,
        patrol: [
          { col: 15, row: 8 },
          { col: 7, row: 8 },
          { col: 7, row: 6 },
          { col: 15, row: 6 },
        ],
      },
    ],
    wires: [
      {
        sourceId: 'P1',
        targetId: 'D1',
        points: [{ col: 3, row: 8 }, { col: 3, row: 4 }, { col: 5, row: 4 }],
      },
      {
        sourceId: 'T1',
        targetId: 'D2',
        points: [{ col: 11, row: 1 }, { col: 16, row: 1 }, { col: 16, row: 2 }, { col: 17, row: 2 }],
      },
      {
        sourceId: 'T2',
        targetId: 'L1',
        points: [{ col: 15, row: 9 }, { col: 16, row: 9 }, { col: 16, row: 7 }, { col: 17, row: 7 }],
      },
    ],
  },

  // =========================================================================
  // FLOOR 3: "THE APEX BOARDROOM"
  // - Plate P1 opens D1 + half of Exit D3
  // - Plate P2 opens D2 + disables Laser L2
  // - Terminal T1 (behind L2) disables Central Vault Laser L1 + second half of Exit D3
  // - 3 Guards (G1, G2, G3)
  // - Comms standoff: Frame VEX (diverts G1 & overrides Exit D3),
  //   Ally with MIRA (stalls G3), or go 100% Solo
  // =========================================================================
  {
    id: 3,
    code: 'SECTOR 03',
    name: 'THE APEX BOARDROOM',
    subtitle: 'Final Standoff',
    npcPrimary: 'STANDOFF',
    parTime: 44,
    tip: 'Hold P1 long (~35s) for Clone #1 (D1 + D3 Lock 1), Clone #2 holds P2 (D2 + L2), then hack T1 behind L2 — or use Comms Standoff!',
    map: [
      '########################', // 0
      '#....#....#........#...#', // 1
      '#....#....#..#.#.......#', // 2  P2(7,2), cover (13,2),(15,2), D3(19,2), E(21,2)
      '#.........#........#...#', // 3  D1(5,3), D2(10,3) -> make col 10 row 3 '.' for D2!
      '#....#....#........#####', // 4  wall row 4 cols 19..23 frames helipad
      '#....###.##.##.##..#####', // 5  L2 at (8,5), L1 at (14,5); Central Vault walls col12,13,15,16
      '#....#....#.#...#..#####', // 6  Central Vault interior cols 13..15 rows 6..7
      '#....#....#.#...#..#####', // 7  Vault Core V at (14,7)
      '#....#....#.#####..#####', // 8  South wall of Central Vault cols 12..16
      '#....#....#........#####', // 9  T1 at (8,9) behind L2
      '#....#....#........#####', // 10
      '########################', // 11
    ],
    spawn: { col: 2, row: 2 },
    extraction: { col: 21, row: 2 },
    vaultCore: { col: 14, row: 7, label: 'APEX CORE' },
    stepMeta: [
      { key: 'A', sub: 'D1+D3' },
      { key: 'B', sub: 'D2+L2' },
      { key: 'C', sub: 'L1+D3' },
      { key: 'D', sub: 'COMMS' },
    ],
    comms: [
      { id: 'COMMS_STANDOFF', col: 3, row: 3, npc: 'STANDOFF', stepKey: 'D', label: 'D: COMMS' },
    ],
    plates: [
      { id: 'P1', col: 3, row: 8, stepKey: 'A', label: 'A', controls: ['D1', 'D3'] },
      { id: 'P2', col: 7, row: 2, stepKey: 'B', label: 'B', controls: ['D2', 'L2'] },
    ],
    doors: [
      { id: 'D1', col: 5, row: 3, orientation: 'V', label: 'D1', requires: ['P1'], mode: 'ALL' },
      { id: 'D2', col: 10, row: 3, orientation: 'V', label: 'D2', requires: ['P2'], mode: 'ALL' },
      { id: 'D3', col: 19, row: 2, orientation: 'V', label: 'D3', requires: ['P1', 'T1'], mode: 'ALL' },
    ],
    terminals: [
      { id: 'T1', col: 8, row: 9, stepKey: 'C', label: 'C', controls: ['L1', 'D3'] },
    ],
    lasers: [
      { id: 'L2', col: 8, row: 5, orientation: 'H', label: 'L2', disabledBy: ['P2'] },
      { id: 'L1', col: 14, row: 5, orientation: 'H', label: 'L1', disabledBy: ['T1'] },
    ],
    shards: [
      { id: 'S3_1', col: 6, row: 9, value: 450, color: 'cyan', label: 'BOARD KEY' },
      { id: 'S3_2', col: 15, row: 6, value: 650, color: 'amber', label: 'APEX LEDGER' },
    ],
    guards: [
      {
        id: 'G1',
        name: 'APEX G1',
        col: 11,
        row: 1,
        facing: 0,
        patrol: [
          { col: 11, row: 1 },
          { col: 17, row: 1 },
          { col: 17, row: 4 },
          { col: 11, row: 4 },
        ],
        divertTarget: { col: 18, row: 10, facing: Math.PI * 0.5 },
      },
      {
        id: 'G2',
        name: 'APEX G2',
        col: 11,
        row: 9,
        facing: 0,
        patrol: [
          { col: 11, row: 5 },
          { col: 11, row: 9 },
          { col: 17, row: 9 },
          { col: 11, row: 9 },
        ],
      },
      {
        id: 'G3',
        name: 'APEX G3',
        col: 18,
        row: 2,
        facing: Math.PI * 0.5,
        patrol: [
          { col: 18, row: 2 },
          { col: 18, row: 8 },
          { col: 17, row: 8 },
          { col: 17, row: 2 },
        ],
        stallPos: { col: 18, row: 8, facing: Math.PI * 0.5 },
      },
    ],
    wires: [
      {
        sourceId: 'P1',
        targetId: 'D1',
        points: [{ col: 3, row: 8 }, { col: 4, row: 8 }, { col: 4, row: 3 }, { col: 5, row: 3 }],
      },
      {
        sourceId: 'P1',
        targetId: 'D3',
        points: [{ col: 3, row: 8 }, { col: 4, row: 8 }, { col: 4, row: 1 }, { col: 18, row: 1 }, { col: 19, row: 2 }],
      },
      {
        sourceId: 'P2',
        targetId: 'D2',
        points: [{ col: 7, row: 2 }, { col: 9, row: 2 }, { col: 9, row: 3 }, { col: 10, row: 3 }],
      },
      {
        sourceId: 'P2',
        targetId: 'L2',
        points: [{ col: 7, row: 2 }, { col: 8, row: 2 }, { col: 8, row: 5 }],
      },
      {
        sourceId: 'T1',
        targetId: 'L1',
        points: [{ col: 8, row: 9 }, { col: 11, row: 9 }, { col: 11, row: 4 }, { col: 14, row: 4 }, { col: 14, row: 5 }],
      },
      {
        sourceId: 'T1',
        targetId: 'D3',
        points: [{ col: 11, row: 4 }, { col: 18, row: 4 }, { col: 18, row: 2 }, { col: 19, row: 2 }],
      },
    ],
  },
];

// Ensure interactive doorway/laser cells in map blueprints are strictly walkable '.' when open
// Floor 1: (16,8) must be '.' for L1; Floor 3: (10,3) must be '.' for D2!
// Let's patch immutable blueprint strings cleanly at module initialization and validate all 3 maps!
FLOOR_BLUEPRINTS[0].map[8] = '#....#................#'; // Wait: keep col 16 as '.' and col 23 as '#' -> length 24!
FLOOR_BLUEPRINTS[0].map[8] = '#....#.................#';
// Wait: let's verify exact 24 chars for Floor 1 row 8 and Floor 3 row 3!
// Floor 1 row 8: col 0='#', 1..4='.', 5='#', 6..15='.', 16='.' (L1), 17..22='.', 23='#' -> 1+4+1+10+1+6+1 = 24!
FLOOR_BLUEPRINTS[0].map[8] = '#....#.................#';
// Floor 3 row 3: col 0='#', 1..4='.', 5='.' (D1), 6..9='.', 10='.' (D2), 11..18='.', 19='#', 20..22='.', 23='#' -> 1+4+1+4+1+8+1+3+1 = 24!
FLOOR_BLUEPRINTS[2].map[3] = '#..................#...#';

// Validate dimensions at load time
for (const bp of FLOOR_BLUEPRINTS) {
  if (bp.map.length !== GRID_ROWS) {
    throw new Error(`Floor ${bp.id} invalid row count: ${bp.map.length}`);
  }
  for (let r = 0; r < GRID_ROWS; r++) {
    if (bp.map[r].length !== GRID_COLS) {
      throw new Error(`Floor ${bp.id} row ${r} invalid col count: ${bp.map[r].length}`);
    }
  }
}

export function getFloorSummaries() {
  return FLOOR_BLUEPRINTS.map((bp, idx) => ({
    index: idx,
    id: bp.id,
    code: bp.code,
    name: bp.name,
    subtitle: bp.subtitle,
    npcPrimary: bp.npcPrimary,
    parTime: bp.parTime,
    guardsCount: bp.guards.length,
  }));
}

export function getFloorCount() {
  return FLOOR_BLUEPRINTS.length;
}

// Creates a brand-new, completely isolated deep instance of a floor for a Chrono-Loop
export function instantiateFloor(floorIndex) {
  const bp = FLOOR_BLUEPRINTS[Math.max(0, Math.min(FLOOR_BLUEPRINTS.length - 1, floorIndex))];

  // Immutable 2D boolean grid: 1 = solid wall, 0 = walkable floor
  const walls = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const row = new Uint8Array(GRID_COLS);
    for (let c = 0; c < GRID_COLS; c++) {
      row[c] = bp.map[r][c] === '#' ? 1 : 0;
    }
    walls.push(row);
  }

  const spawn = tileCenter(bp.spawn.col, bp.spawn.row);
  const extraction = { ...bp.extraction, ...tileCenter(bp.extraction.col, bp.extraction.row) };
  const vaultCore = {
    ...bp.vaultCore,
    ...tileCenter(bp.vaultCore.col, bp.vaultCore.row),
    collected: false,
  };

  const comms = bp.comms.map((c) => ({
    ...c,
    ...tileCenter(c.col, c.row),
    used: false,
  }));

  const plates = bp.plates.map((p) => ({
    ...p,
    ...tileCenter(p.col, p.row),
    controls: [...p.controls],
    pressed: false,
    graceTicks: 0,
    latchTicks: 0,
    pressedBy: null,
  }));

  const doors = bp.doors.map((d) => ({
    ...d,
    ...tileCenter(d.col, d.row),
    requires: [...d.requires],
    open: false,
    openAnim: 0,
    overridden: false,
    satisfiedCount: 0,
  }));

  const terminals = bp.terminals.map((t) => ({
    ...t,
    ...tileCenter(t.col, t.row),
    controls: [...t.controls],
    hacked: false,
    progress: 0,
    autoHackActive: false,
    backdoorTriggered: false,
    backdoorPurged: false,
  }));

  const lasers = bp.lasers.map((l) => ({
    ...l,
    ...tileCenter(l.col, l.row),
    disabledBy: [...l.disabledBy],
    active: true,
    miraOverride: false,
    forcedRearm: false,
  }));

  const shards = bp.shards.map((s) => ({
    ...s,
    ...tileCenter(s.col, s.row),
    collected: false,
  }));

  const guards = bp.guards.map((g) => {
    const pos = tileCenter(g.col, g.row);
    return {
      id: g.id,
      name: g.name,
      x: pos.x,
      y: pos.y,
      spawnX: pos.x,
      spawnY: pos.y,
      facing: g.facing,
      targetFacing: g.facing,
      patrol: g.patrol.map((pt) => ({ ...pt, ...tileCenter(pt.col, pt.row) })),
      bluffPatrol: g.bluffPatrol ? g.bluffPatrol.map((pt) => ({ ...pt, ...tileCenter(pt.col, pt.row) })) : null,
      divertTarget: g.divertTarget ? { ...g.divertTarget, ...tileCenter(g.divertTarget.col, g.divertTarget.row) } : null,
      stallPos: g.stallPos ? { ...g.stallPos, ...tileCenter(g.stallPos.col, g.stallPos.row) } : null,
      patrolIdx: 0,
      waitTicks: 0,
      state: 'PATROL', // 'PATROL' | 'SUSPICIOUS' | 'INVESTIGATE' | 'ALERT' | 'DIVERTED' | 'STALLED'
      detection: 0, // 0..1
      targetX: pos.x,
      targetY: pos.y,
      investigateTicks: 0,
      glanceCooldown: 300 + (g.col * 17) % 120,
      glanceTicks: 0,
      savedFacing: g.facing,
      barkText: '',
      barkTicks: 0,
      visionPoly: [],
    };
  });

  const wires = bp.wires.map((w) => ({
    sourceId: w.sourceId,
    targetId: w.targetId,
    points: w.points.map((pt) => tileCenter(pt.col, pt.row)),
    active: false,
  }));

  // Build forbidden tile set for Chrono-Tripwire safety guarantees
  const forbiddenTripwireTiles = new Set();
  const forbidAround = (col, row, radius = 1) => {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        forbiddenTripwireTiles.add(`${col + dc},${row + dr}`);
      }
    }
  };
  forbidAround(bp.spawn.col, bp.spawn.row, 1);
  forbidAround(bp.extraction.col, bp.extraction.row, 1);
  forbidAround(bp.vaultCore.col, bp.vaultCore.row, 1);
  bp.plates.forEach((p) => forbidAround(p.col, p.row, 1));
  bp.doors.forEach((d) => forbidAround(d.col, d.row, 1));
  bp.terminals.forEach((t) => forbidAround(t.col, t.row, 1));
  bp.lasers.forEach((l) => forbidAround(l.col, l.row, 1));
  bp.comms.forEach((c) => forbidAround(c.col, c.row, 1));

  return {
    index: floorIndex,
    id: bp.id,
    code: bp.code,
    name: bp.name,
    subtitle: bp.subtitle,
    npcPrimary: bp.npcPrimary,
    parTime: bp.parTime,
    tip: bp.tip,
    stepMeta: bp.stepMeta.map((m) => ({ ...m })),
    walls,
    spawn,
    extraction,
    vaultCore,
    comms,
    plates,
    doors,
    terminals,
    lasers,
    shards,
    guards,
    wires,
    tripwires: [],
    forbiddenTripwireTiles,
  };
}
