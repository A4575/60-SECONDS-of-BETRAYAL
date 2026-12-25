"""Core constants, colors, FSM states, and realistic movement physics for 60 SECONDS TO BETRAYAL (Python / pygame-ce)."""

GAME_TITLE = "60 SECONDS TO BETRAYAL"
GAME_VERSION = "1.0.0-PY"

# Virtual 16:9 canvas scaled cleanly by SDL2 hardware (SCALED + VSync)
CANVAS_W = 1280
CANVAS_H = 720

# 24x12 tile arena at 48x48 pixels = 1152x576
GRID_COLS = 24
GRID_ROWS = 12
TILE_SIZE = 48
ARENA_W = GRID_COLS * TILE_SIZE  # 1152
ARENA_H = GRID_ROWS * TILE_SIZE  # 576
GRID_X = (CANVAS_W - ARENA_W) // 2  # 64
GRID_Y = 86

# Deterministic 60Hz simulation + interpolated rendering
TICK_RATE = 60
FIXED_DT = 1.0 / TICK_RATE
MAX_FRAME_DT = 0.05
LOOP_SECONDS = 60
LOOP_TICKS = LOOP_SECONDS * TICK_RATE  # 3600 ticks
MAX_LOOPS = 5  # 5 Chrono-Loop charges -> up to 4 Ghost Clones (#1..#4)

# Strict Finite State Machine
STATE_TITLE = "TITLE"
STATE_FLOOR_SELECT = "FLOOR_SELECT"
STATE_BRIEFING = "BRIEFING"
STATE_PLAYING = "PLAYING"
STATE_DIALOGUE = "DIALOGUE"
STATE_REWINDING = "REWINDING"
STATE_VICTORY = "VICTORY"
STATE_FAILED = "FAILED"
STATE_PAUSED = "PAUSED"

# Action bitmask for Ghost Clone tuples (x10, y10, deg, mask, stride10)
ACT_NONE = 0
ACT_USE = 1 << 0
ACT_DECOY = 1 << 1
ACT_SPRINT = 1 << 2

# Realistic Fluid Movement Physics (Acceleration / Deceleration / Smooth Turn Inertia)
PLAYER_RADIUS = 12.5
CORNER_SLIDE_PX = 9
PLAYER_WALK_SPEED = 186.0
PLAYER_SPRINT_SPEED = 262.0
PLAYER_ACCEL = 1750.0        # crisp athletic ramp-up (~0.10s to full stride)
PLAYER_FRICTION = 1650.0     # natural grounded stop with zero mushy ice-sliding
PLAYER_REVERSE_BOOST = 1.65  # extra counter-steer traction when reversing direction
PLAYER_TURN_RATE = 18.0      # smooth realistic facing interpolation (rad/s)

GUARD_RADIUS = 13.5
GUARD_PATROL_SPEED = 92.0
GUARD_INVESTIGATE_SPEED = 124.0
GUARD_CHASE_SPEED = 156.0
GUARD_ACCEL = 900.0
GUARD_FOV_DEG = 68.0
GUARD_VISION_RANGE = 224.0
GUARD_CAPTURE_DIST = 26.0

PLATE_RADIUS = 24.0
PLATE_GRACE_TICKS = 18
INTERACT_RANGE = 54.0
HACK_DURATION_TICKS = 144
FAST_HACK_TICKS = 72
DISARM_DURATION_TICKS = 84
TRIPWIRE_TRIGGER_RADIUS = 15.0
TRIPWIRE_DISARM_RANGE = 58.0
DECOY_COOLDOWN_TICKS = 270
DECOY_ALERT_RADIUS = 230.0
DECOY_MEMORY_RADIUS = 115.0
SPRINT_NOISE_RADIUS = 152.0
REWIND_ANIM_TICKS = 42

# Adaptive Deja Vu thresholds
DEJA_VU_GLANCE_THRESHOLD = 35
DEJA_VU_TRIPWIRE_THRESHOLD = 45
DEJA_VU_IGNORE_DECOY_THRESHOLD = 65
DEJA_VU_PER_REWIND = 14
DEJA_VU_CLONE_SHATTER = 15

# RGB Color Palette (Luminous Cyber-Noir — Vibrant & Readable)
COL_BG_DEEP = (11, 19, 38)
COL_FLOOR_A = (18, 29, 54)
COL_FLOOR_B = (24, 38, 68)
COL_WALL_TOP = (42, 60, 88)
COL_WALL_SOUTH = (20, 33, 56)
COL_WALL_EDGE = (56, 212, 255)
COL_PLAYER = (0, 245, 255)
COL_VAULT_CORE = (255, 209, 102)
COL_SHARD_CYAN = (56, 189, 248)
COL_SHARD_AMBER = (245, 158, 11)
COL_SHARD_MIRA = (244, 114, 182)
COL_EXTRACTION = (16, 185, 129)
COL_WIRE_LOCKED = (255, 46, 99)
COL_WIRE_ACTIVE = (52, 211, 153)
COL_SUSPICION = (250, 204, 21)
COL_ALERT = (255, 46, 99)
COL_TEXT = (241, 245, 249)
COL_MUTED = (148, 163, 184)
COL_SLATE = (51, 65, 85)
COL_WHITE = (255, 255, 255)
COL_VEX = (249, 115, 22)
COL_MIRA = (236, 72, 153)
COL_VIOLET = (168, 85, 247)

# Ghost Clones #1 - #4 styling + Colorblind symbols
CLONE_STYLES = (
    {"id": 1, "name": "CLONE #1", "color": (168, 85, 247), "bloom": "violet", "symbol": "^"},
    {"id": 2, "name": "CLONE #2", "color": (236, 72, 153), "bloom": "magenta", "symbol": "S"},
    {"id": 3, "name": "CLONE #3", "color": (249, 115, 22), "bloom": "amber", "symbol": "D"},
    {"id": 4, "name": "CLONE #4", "color": (34, 197, 94), "bloom": "emerald", "symbol": "*"},
)

VOLUME_STEPS = (0.25, 0.5, 0.75, 1.0)

ENDING_IDS = (
    "GHOST_SYNDICATE",
    "COLD_MASTERMIND",
    "PHANTOM_ARCHITECT",
    "RUTHLESS_OPERATOR",
)

ENDINGS = {
    "GHOST_SYNDICATE": {
        "id": "GHOST_SYNDICATE",
        "title": "THE GHOST SYNDICATE",
        "color": (16, 185, 129),
        "subtitle": "Honor Among Shadows",
        "summary": "You honored your pacts under pressure and turned insider trust into an unbreakable silent alliance.",
        "mindsetNote": "High-trust reciprocity builds durable leverage when both sides prove restraint.",
    },
    "COLD_MASTERMIND": {
        "id": "COLD_MASTERMIND",
        "title": "COLD MASTERMIND",
        "color": (56, 189, 248),
        "subtitle": "Three Moves Ahead",
        "summary": "Every trap was anticipated, audited, or flipped back on its architect before the alarm even armed.",
        "mindsetNote": "Reading incentives and verifying claims beats blind trust or blind aggression.",
    },
    "PHANTOM_ARCHITECT": {
        "id": "PHANTOM_ARCHITECT",
        "title": "PHANTOM ARCHITECT",
        "color": (168, 85, 247),
        "subtitle": "Zero Debt, Zero Trace",
        "summary": "You rejected every brokered shortcut and synchronized your own echoes to crack the vault alone.",
        "mindsetNote": "Self-reliance eliminates third-party betrayal risk at the cost of higher execution discipline.",
    },
    "RUTHLESS_OPERATOR": {
        "id": "RUTHLESS_OPERATOR",
        "title": "RUTHLESS OPERATOR",
        "color": (255, 46, 99),
        "subtitle": "Take Everything, Trust Nobody",
        "summary": "You burned bridges, seized every hidden asset, and outran the storm of retaliation you triggered.",
        "mindsetNote": "Short-term extraction maximizes loot, but turns every future ally into an immediate adversary.",
    },
}
