"""Deterministic 60Hz Heist Engine with Realistic Fluid Movement Physics & Frame Interpolation.
Features:
- Smooth acceleration, grounded deceleration, snappy direction reversal, smooth turn inertia
- Velocity-driven walking/sprinting stride animation + sprint dust puffs & afterimage trail
- Previous-tick snapshots (prevX, prevY, prevFacing) for butter-smooth sub-frame render interpolation
- Quantized Ghost Clones (#1-#4), Adaptive Deja Vu AI, Chrono-Tripwires, 9px corner slide, BFS guards."""

from __future__ import annotations

from collections import deque
import math
import random

from config import (
    ACT_DECOY,
    ACT_NONE,
    ACT_SPRINT,
    ACT_USE,
    CLONE_STYLES,
    COL_ALERT,
    COL_EXTRACTION,
    COL_MUTED,
    COL_PLAYER,
    COL_SHARD_AMBER,
    COL_SHARD_CYAN,
    COL_SHARD_MIRA,
    COL_SUSPICION,
    COL_VAULT_CORE,
    COL_VEX,
    COL_VIOLET,
    COL_WALL_EDGE,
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
    GUARD_ACCEL,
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
    PLAYER_ACCEL,
    PLAYER_FRICTION,
    PLAYER_RADIUS,
    PLAYER_REVERSE_BOOST,
    PLAYER_SPRINT_SPEED,
    PLAYER_TURN_RATE,
    PLAYER_WALK_SPEED,
    REWIND_ANIM_TICKS,
    SPRINT_NOISE_RADIUS,
    STATE_BRIEFING,
    STATE_DIALOGUE,
    STATE_FAILED,
    STATE_FLOOR_SELECT,
    STATE_PAUSED,
    STATE_PLAYING,
    STATE_REWINDING,
    STATE_TITLE,
    STATE_VICTORY,
    TILE_SIZE,
    TRIPWIRE_DISARM_RANGE,
    TRIPWIRE_TRIGGER_RADIUS,
)
from dialogue import (
    build_mindset_bars,
    evaluate_ending,
    get_briefing_dialogue,
    get_mid_heist_comms_dialogue,
)
from levels import FLOOR_BLUEPRINTS, instantiate_floor, tile_center


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def _norm_angle(a: float) -> float:
    while a > math.pi:
        a -= math.tau
    while a < -math.pi:
        a += math.tau
    return a


def _angle_diff(a: float, b: float) -> float:
    return abs(_norm_angle(a - b))


def _lerp_angle(cur: float, target: float, max_step: float) -> float:
    diff = _norm_angle(target - cur)
    if abs(diff) <= max_step:
        return target
    return _norm_angle(cur + math.copysign(max_step, diff))


def _dist_sq(ax: float, ay: float, bx: float, by: float) -> float:
    dx = ax - bx
    dy = ay - by
    return dx * dx + dy * dy


class GameEngine:
    def __init__(self, audio, save_manager) -> None:
        self.audio = audio
        self.save = save_manager

        self.state = STATE_TITLE
        self.prev_state_before_pause = STATE_PLAYING
        self.ui_tick = 0

        self.floor_index = 0
        self.floor: dict | None = None
        self.loop_number = 1
        self.tick = 0
        self.deja_vu = 0.0
        self.investigated_decoys: list[tuple[float, float]] = []
        self.clone_recordings: list[dict] = []
        self.active_clones: list[dict] = []
        self.current_recording: list[tuple[int, int, int, int, int]] = []
        self.current_events: list[dict] = []
        self.loop_timelines: list[dict] = []

        self.mindset = {"trust": 0, "paranoia": 0, "deception": 0, "ruthless": 0, "solo": 0}
        self.run_flags: dict = {}
        self.trust_pill_label = "UNDECIDED"
        self.trust_pill_color = COL_MUTED
        self.active_dialogue: dict | None = None
        self.pending_betrayal_timer = 0

        self.player = {
            "x": 0.0, "y": 0.0,
            "prevX": 0.0, "prevY": 0.0,
            "vx": 0.0, "vy": 0.0,
            "facing": 0.0, "prevFacing": 0.0,
            "stride": 0.0, "speedNorm": 0.0,
            "moving": False, "sprinting": False,
            "decoyCooldown": 0,
            "useHeldPrev": False, "decoyHeldPrev": False,
            "interactTarget": None,
            "hasVaultCore": False,
            "shardsCollected": 0, "shardBonus": 0,
            "trail": deque(maxlen=8),  # smooth sprint cyan echo trail
        }

        self.rewind_ticks = 0
        self.rewind_reason = ""
        self.fail_reason = ""
        self.screen_shake = 0.0
        self.glitch_flash = 0
        self.banner_text = ""
        self.banner_color = COL_PLAYER
        self.banner_ticks = 0

        self.particles: list[dict] = []
        self.ripples: list[dict] = []
        self.floating_texts: list[dict] = []
        self.victory_summary: dict | None = None

    # =========================================================================
    # FLOW TRANSITIONS
    # =========================================================================
    def go_to_title(self) -> None:
        self.state = STATE_TITLE
        self.active_dialogue = None
        self.audio.play("ui_cancel")

    def open_floor_select(self) -> None:
        self.state = STATE_FLOOR_SELECT
        self.audio.play("ui_confirm")

    def start_floor(self, floor_index: int) -> None:
        self.floor_index = max(0, min(len(FLOOR_BLUEPRINTS) - 1, floor_index))
        self.loop_number = 1
        self.deja_vu = 0.0
        self.investigated_decoys = []
        self.clone_recordings = []
        self.loop_timelines = []
        self.mindset = {"trust": 0, "paranoia": 0, "deception": 0, "ruthless": 0, "solo": 0}
        self.run_flags = {
            "vexFastBypass": False,
            "vexAudited": False,
            "vexBluffed": False,
            "vexBetrayed": False,
            "vexPurged": False,
            "miraDeal": "none",
            "miraRetaliated": False,
            "guardLagActive": False,
            "standoffChoice": "NONE",
            "soloPrep": False,
        }
        self.trust_pill_label = "UNDECIDED"
        self.trust_pill_color = COL_MUTED
        self.victory_summary = None
        self.fail_reason = ""

        self._reset_loop_instance(apply_flags=False)
        self.active_dialogue = get_briefing_dialogue(self.floor_index)
        self.state = STATE_BRIEFING
        self.audio.play("ui_confirm")

    def pause_game(self) -> None:
        if self.state in (STATE_PLAYING, STATE_DIALOGUE):
            self.prev_state_before_pause = self.state
            self.state = STATE_PAUSED
            self.audio.play("ui_move")

    def resume_game(self) -> None:
        if self.state == STATE_PAUSED:
            self.state = self.prev_state_before_pause
            self.audio.play("ui_confirm")

    # =========================================================================
    # DIALOGUE & MINDSET CHOICE HANDLER
    # =========================================================================
    def select_dialogue_choice(self, choice_index: int) -> None:
        if not self.active_dialogue:
            return
        choices = self.active_dialogue["choices"]
        if not (0 <= choice_index < len(choices)):
            return

        choice = choices[choice_index]
        self._apply_mindset(choice.get("mindset", {}))
        cid = choice["id"]
        is_briefing = self.state == STATE_BRIEFING

        if cid == "F1_TRUST_VEX":
            self.run_flags["vexFastBypass"] = True
            self._set_trust_pill("VEX: FAST-BYPASS", COL_VEX)
            self.audio.play("ui_confirm")
        elif cid == "F1_AUDIT_VEX":
            self.run_flags["vexAudited"] = True
            self.run_flags["vexPurged"] = True
            self._set_trust_pill("VEX: AUDITED", COL_WALL_EDGE)
            self.audio.play("hack_done")
        elif cid == "F1_BLUFF_VEX":
            self.run_flags["vexBluffed"] = True
            self.run_flags["vexPurged"] = True
            self._set_trust_pill("VEX: BLUFFED", COL_VIOLET)
            self.audio.play("decoy")
        elif cid == "F1_COMMS_PURGE":
            self.run_flags["vexPurged"] = True
            self.run_flags["vexFastBypass"] = False
            self.pending_betrayal_timer = 0
            self._set_trust_pill("BACKDOOR PURGED", COL_WALL_EDGE)
            self._show_banner("VEX BACKDOOR PURGED — TERMINAL T1 CLEAN!", COL_WALL_EDGE, 150)
            self._record_event("HACK", "PURGED VEX")
            self.audio.play("hack_done")
        elif cid == "F1_COMMS_SPOOF_G1":
            self.run_flags["vexBluffed"] = True
            self._apply_floor_guard_directives()
            self._set_trust_pill("G1 SPOOFED", COL_VIOLET)
            self._show_banner("SPOOFED TELEMETRY — GUARD G1 LURED NORTH!", COL_VIOLET, 150)
            self._record_event("DECOY", "BLUFFED G1")
            self.audio.play("decoy")
        elif cid == "F2_HONOR_MIRA":
            self.run_flags["miraDeal"] = "honor"
            self._set_trust_pill("MIRA: 50/50 PACT", COL_EXTRACTION)
            self.audio.play("ui_confirm")
        elif cid == "F2_SOLO":
            self.run_flags["miraDeal"] = "solo"
            self._set_trust_pill("SOLO OPERATOR", COL_VIOLET)
            self.audio.play("ui_confirm")
        elif cid == "F2_EXTORT_MIRA":
            self.run_flags["miraDeal"] = "extort"
            self.run_flags["guardLagActive"] = True
            self._set_trust_pill("MIRA: LEVERAGED", COL_ALERT)
            self.audio.play("suspicion")
        elif cid == "F2_COMMS_ACCEPT_DEAL":
            if not self.run_flags["miraRetaliated"]:
                self.run_flags["miraDeal"] = "honor"
                self._apply_floor_laser_directives()
                self._set_trust_pill("MIRA: 50/50 PACT", COL_EXTRACTION)
                self._show_banner("MIRA PACT ACTIVE — VAULT LASER L1 DISABLED!", COL_EXTRACTION, 150)
                self._record_event("HACK", "MIRA L1 OFF")
                self.audio.play("hack_done")
        elif cid == "F2_COMMS_SCRAMBLE":
            for g in self.floor["guards"]:
                g["state"] = "PATROL"
                g["detection"] = 0.0
                g["barkText"] = "Comms static?! Resuming patrol..."
                g["barkTicks"] = 130
            self._show_banner("MIRA UPLINK SCRAMBLED — GUARDS RESET!", COL_ALERT, 140)
            self._record_event("DECOY", "SCRAMBLED")
            self.audio.play("decoy")
        elif cid == "F3_PREP_FRAME":
            self._set_trust_pill("PREP: FRAME VEX", COL_WALL_EDGE)
            self.audio.play("ui_confirm")
        elif cid == "F3_PREP_MIRA":
            self._set_trust_pill("PREP: MIRA LINK", COL_EXTRACTION)
            self.audio.play("ui_confirm")
        elif cid == "F3_PREP_SOLO":
            self.run_flags["soloPrep"] = True
            self._set_trust_pill("DARK SOLO", COL_VIOLET)
            self.audio.play("ui_confirm")
        elif cid == "F3_FRAME_VEX":
            self.run_flags["standoffChoice"] = "FRAME_VEX"
            self._apply_floor_door_directives()
            self._apply_floor_guard_directives()
            self._set_trust_pill("VEX FRAMED", COL_WALL_EDGE)
            self._show_banner("200 IQ COUNTER-TRAP: G1 DIVERTED & EXIT D3 OVERRIDDEN!", COL_WALL_EDGE, 180)
            self._record_event("BETRAYAL", "FRAMED VEX")
            self.audio.play("hack_done")
            self.glitch_flash = 14
        elif cid == "F3_ALLY_MIRA":
            self.run_flags["standoffChoice"] = "ALLY_MIRA"
            self._apply_floor_guard_directives()
            self._set_trust_pill("MIRA ALLIANCE", COL_EXTRACTION)
            self._show_banner("MIRA VISOR JAM: GUARD G3 STALLED!", COL_EXTRACTION, 170)
            self._record_event("HACK", "STALLED G3")
            self.audio.play("hack_done")
        elif cid == "F3_GO_SOLO":
            self.run_flags["standoffChoice"] = "SOLO"
            self._set_trust_pill("100% SOLO", COL_VIOLET)
            self._show_banner("LINKS SEVERED — 100% SOLO PHANTOM MODE (+1500)!", COL_VIOLET, 165)
            self._record_event("HACK", "SOLO MODE")
            self.audio.play("ui_confirm")
        else:
            self.audio.play("ui_cancel")

        self.active_dialogue = None
        if is_briefing:
            self._reset_loop_instance(apply_flags=True)
            self.state = STATE_PLAYING
            self._show_banner(f"{self.floor['code']}: {self.floor['name']} — LOOP 1/{MAX_LOOPS}", COL_PLAYER, 160)
        else:
            self.state = STATE_PLAYING

    def _apply_mindset(self, delta: dict) -> None:
        for k, v in delta.items():
            if k in self.mindset:
                self.mindset[k] += int(v)

    def _set_trust_pill(self, label: str, color: tuple[int, int, int]) -> None:
        self.trust_pill_label = label
        self.trust_pill_color = color

    # =========================================================================
    # LOOP INSTANTIATION & CHRONO-REWIND
    # =========================================================================
    def _reset_loop_instance(self, apply_flags: bool = True) -> None:
        self.floor = instantiate_floor(self.floor_index)
        self.tick = 0
        self.current_recording = []
        self.current_events = []
        self.pending_betrayal_timer = 0
        self.particles = []
        self.ripples = []
        self.floating_texts = []

        sx, sy = self.floor["spawn"]
        p = self.player
        p["x"] = p["prevX"] = sx
        p["y"] = p["prevY"] = sy
        p["vx"] = p["vy"] = 0.0
        p["facing"] = p["prevFacing"] = 0.0
        p["stride"] = 0.0
        p["speedNorm"] = 0.0
        p["moving"] = False
        p["sprinting"] = False
        p["decoyCooldown"] = 0
        p["useHeldPrev"] = False
        p["decoyHeldPrev"] = False
        p["interactTarget"] = None
        p["hasVaultCore"] = False
        p["shardsCollected"] = 0
        p["shardBonus"] = 0
        p["trail"].clear()

        self.active_clones = []
        for idx, rec in enumerate(self.clone_recordings):
            f0 = rec["frames"][0] if rec["frames"] else (int(round(sx * 10)), int(round(sy * 10)), 0, 0, 0)
            cx, cy = f0[0] / 10.0, f0[1] / 10.0
            ang = math.radians(f0[2])
            self.active_clones.append({
                "id": idx + 1,
                "style": CLONE_STYLES[idx],
                "frames": rec["frames"],
                "x": cx, "y": cy, "prevX": cx, "prevY": cy,
                "facing": ang, "prevFacing": ang,
                "actionMask": f0[3],
                "stride": f0[4] / 10.0,
                "speedNorm": 0.0,
                "active": True,
                "shattered": False,
                "syncEnded": False,
            })

        if apply_flags:
            self._apply_floor_laser_directives()
            self._apply_floor_door_directives()
            self._apply_floor_guard_directives()

        if self.loop_number >= 3 and self.deja_vu >= DEJA_VU_TRIPWIRE_THRESHOLD and self.clone_recordings:
            self._spawn_chrono_tripwires()

        self._update_all_guard_vision_cones()

    def _apply_floor_laser_directives(self) -> None:
        if not self.floor or self.floor_index != 1:
            return
        for l in self.floor["lasers"]:
            if l["id"] == "L1":
                if self.run_flags.get("miraDeal") == "honor" and not self.run_flags.get("miraRetaliated"):
                    l["miraOverride"] = True
                    l["active"] = False
                else:
                    l["miraOverride"] = False
                    l["active"] = not self._is_laser_disabled_by_source(l)

    def _apply_floor_door_directives(self) -> None:
        if not self.floor or self.floor_index != 2:
            return
        if self.run_flags.get("standoffChoice") == "FRAME_VEX":
            for d in self.floor["doors"]:
                if d["id"] == "D3":
                    d["overridden"] = True
                    d["open"] = True
                    d["openAnim"] = 1.0

    def _apply_floor_guard_directives(self) -> None:
        if not self.floor:
            return
        if self.floor_index == 0 and self.run_flags.get("vexBluffed"):
            for g in self.floor["guards"]:
                if g["id"] == "G1" and g["bluffPatrol"]:
                    g["patrol"] = g["bluffPatrol"]
                    g["patrolIdx"] = 0
                    g["barkText"] = "Radio ping North sector..."
                    g["barkTicks"] = 150
        if self.floor_index == 2:
            choice = self.run_flags.get("standoffChoice")
            if choice == "FRAME_VEX":
                for g in self.floor["guards"]:
                    if g["id"] == "G1" and g["divertTarget"]:
                        g["state"] = "DIVERTED"
                        g["targetX"] = g["divertTarget"]["x"]
                        g["targetY"] = g["divertTarget"]["y"]
                        g["barkText"] = "VEX breach on South-East! Moving!"
                        g["barkTicks"] = 180
            elif choice == "ALLY_MIRA":
                for g in self.floor["guards"]:
                    if g["id"] == "G3" and g["stallPos"]:
                        g["state"] = "STALLED"
                        g["x"] = g["prevX"] = g["stallPos"]["x"]
                        g["y"] = g["prevY"] = g["stallPos"]["y"]
                        g["facing"] = g["prevFacing"] = g["stallPos"]["facing"]
                        g["detection"] = 0.0
                        g["barkText"] = "Visor jammed! Static on feed!"
                        g["barkTicks"] = 200

    def _spawn_chrono_tripwires(self) -> None:
        heat: dict[tuple[int, int], int] = {}
        walls = self.floor["walls"]
        forbidden = self.floor["forbidden"]
        for rec in self.clone_recordings:
            seen: set[tuple[int, int]] = set()
            frames = rec["frames"]
            for i in range(0, len(frames), 4):
                c = int((frames[i][0] / 10.0) // TILE_SIZE)
                r = int((frames[i][1] / 10.0) // TILE_SIZE)
                if not (0 < c < GRID_COLS - 1 and 0 < r < GRID_ROWS - 1):
                    continue
                if walls[r][c] == 1 or (c, r) in forbidden:
                    continue
                heat[(c, r)] = heat.get((c, r), 0) + (1 if (c, r) in seen else 6)
                seen.add((c, r))

        candidates = sorted(heat.items(), key=lambda kv: kv[1], reverse=True)
        max_count = 3 if self.loop_number >= 4 else 2
        placed = []
        for (c, r), _score in candidates:
            if len(placed) >= max_count:
                break
            if any(abs(p["col"] - c) + abs(p["row"] - r) < 3 for p in placed):
                continue
            tx, ty = tile_center(c, r)
            placed.append({
                "id": f"TW{len(placed) + 1}",
                "col": c, "row": r, "x": tx, "y": ty,
                "armed": True, "disarmProgress": 0.0,
            })
        self.floor["tripwires"] = placed
        if placed:
            self._show_banner(
                f"ADAPTIVE AI ({int(round(self.deja_vu))}% DEJA VU): {len(placed)} CHRONO-TRIPWIRE{'S' if len(placed) > 1 else ''} DEPLOYED!",
                COL_ALERT, 180,
            )

    def trigger_rewind(self, reason: str = "MANUAL CHRONO-REWIND", forced_by_hazard: bool = False) -> None:
        if self.state != STATE_PLAYING:
            return

        if self.loop_number >= MAX_LOOPS:
            if forced_by_hazard:
                self._record_event("CAUGHT", reason)
                self.loop_timelines.append({
                    "loop": self.loop_number,
                    "label": f"FINAL RUN #{self.loop_number}",
                    "color": COL_PLAYER,
                    "endTick": max(1, self.tick),
                    "events": list(self.current_events),
                })
                self.fail_reason = f"{reason} — NO CHRONO CHARGES REMAINING"
                self.state = STATE_FAILED
                self.audio.play("betrayal")
                self.screen_shake = 14.0
            else:
                self._show_banner("FINAL LOOP (5/5) — NO CHRONO CHARGES LEFT TO REWIND!", COL_SUSPICION, 130)
                self.audio.play("ui_cancel")
            return

        self._record_event("CAUGHT" if forced_by_hazard else "REWIND", "CAUGHT" if forced_by_hazard else "REWIND")
        if len(self.clone_recordings) < MAX_LOOPS - 1:
            idx = len(self.clone_recordings)
            frames = self.current_recording or [(int(round(self.player["x"] * 10)), int(round(self.player["y"] * 10)), 0, 0, 0)]
            self.clone_recordings.append({"id": idx + 1, "style": CLONE_STYLES[idx], "frames": frames})
            self.loop_timelines.append({
                "loop": self.loop_number,
                "label": f"CLONE #{idx + 1}",
                "color": CLONE_STYLES[idx]["color"],
                "endTick": len(frames),
                "events": list(self.current_events),
            })

        self.save.record_rewind()
        self.rewind_reason = reason
        self.rewind_ticks = REWIND_ANIM_TICKS
        self.state = STATE_REWINDING
        self.screen_shake = 0.0 if self.save.data["settings"]["reducedMotion"] else 9.0
        self.glitch_flash = REWIND_ANIM_TICKS
        self.audio.play("rewind")

    def _finish_rewind(self) -> None:
        self.loop_number = min(MAX_LOOPS, self.loop_number + 1)
        self._add_deja_vu(DEJA_VU_PER_REWIND)
        self._reset_loop_instance(apply_flags=True)
        self.state = STATE_PLAYING
        cnum = len(self.clone_recordings)
        if not self.floor["tripwires"]:
            self._show_banner(
                f"LOOP {self.loop_number}/{MAX_LOOPS} — GHOST CLONE #{cnum} ONLINE",
                CLONE_STYLES[cnum - 1]["color"], 140,
            )

    def _add_deja_vu(self, amount: float) -> None:
        prev = self.deja_vu
        self.deja_vu = _clamp(self.deja_vu + amount, 0.0, 100.0)
        if prev < DEJA_VU_GLANCE_THRESHOLD <= self.deja_vu:
            self._show_banner("AI DEJA VU >= 35%: GUARDS NOW CHECK SIX & REACT FASTER!", COL_SUSPICION, 160)
        elif prev < DEJA_VU_IGNORE_DECOY_THRESHOLD <= self.deja_vu:
            self._show_banner("AI DEJA VU >= 65%: GUARDS IGNORE REPEATED DECOY SPOTS!", COL_ALERT, 160)

    def _record_event(self, ev_type: str, label: str) -> None:
        self.current_events.append({"tick": self.tick, "type": ev_type, "label": label})

    def _show_banner(self, text: str, color: tuple[int, int, int], ticks: int = 130) -> None:
        self.banner_text = text
        self.banner_color = color
        self.banner_ticks = ticks

    def _spawn_float(self, x: float, y: float, text: str, color: tuple[int, int, int]) -> None:
        self.floating_texts.append({"x": x, "y": y, "text": text, "color": color, "life": 68, "maxLife": 68})

    def _spawn_particles(self, x: float, y: float, color: tuple[int, int, int], count: int = 14, speed: float = 135.0) -> None:
        reduced = self.save.data["settings"]["reducedMotion"]
        n = max(4, count // 3) if reduced else count
        for i in range(n):
            a = (math.tau * i) / n + random.uniform(-0.25, 0.25)
            spd = speed * random.uniform(0.4, 1.15)
            self.particles.append({
                "x": x, "y": y,
                "vx": math.cos(a) * spd, "vy": math.sin(a) * spd,
                "color": color,
                "size": random.uniform(2.0, 4.5),
                "life": random.randint(22, 42), "maxLife": 42,
            })

    def _spawn_ripple(self, x: float, y: float, max_r: float, color: tuple[int, int, int]) -> None:
        self.ripples.append({"x": x, "y": y, "radius": 6.0, "maxRadius": max_r, "color": color, "life": 36, "maxLife": 36})

    # =========================================================================
    # FIXED-TIMESTEP 60Hz SIMULATION STEP
    # =========================================================================
    def step(self, inp: dict) -> None:
        self.ui_tick += 1

        if self.screen_shake > 0.0:
            self.screen_shake = max(0.0, self.screen_shake - 0.75)
        if self.glitch_flash > 0:
            self.glitch_flash -= 1
        if self.banner_ticks > 0:
            self.banner_ticks -= 1

        self._update_effects()

        if self.state == STATE_REWINDING:
            self.rewind_ticks -= 1
            if self.rewind_ticks <= 0:
                self._finish_rewind()
            return

        if self.state != STATE_PLAYING:
            return

        if inp.get("rewindPressed"):
            self.trigger_rewind("MANUAL CHRONO-REWIND", False)
            return

        if self.tick >= LOOP_TICKS:
            self.trigger_rewind("60.00s CHRONO WINDOW EXPIRED", True)
            return

        # Save previous-tick poses for smooth sub-frame render interpolation
        self.player["prevX"] = self.player["x"]
        self.player["prevY"] = self.player["y"]
        self.player["prevFacing"] = self.player["facing"]
        for c in self.active_clones:
            c["prevX"] = c["x"]
            c["prevY"] = c["y"]
            c["prevFacing"] = c["facing"]
        for g in self.floor["guards"]:
            g["prevX"] = g["x"]
            g["prevY"] = g["y"]
            g["prevFacing"] = g["facing"]

        action_mask = self._update_player(inp)
        if self.state != STATE_PLAYING:
            return

        # Record compact deterministic frame (including realistic stride phase!)
        deg = int(round(math.degrees(self.player["facing"]))) % 360
        stride10 = int(round((self.player["stride"] % math.tau) * 10.0))
        self.current_recording.append((
            int(round(self.player["x"] * 10.0)),
            int(round(self.player["y"] * 10.0)),
            deg,
            action_mask,
            stride10,
        ))

        self._update_clones()
        self._update_plates_and_doors()
        self._update_terminals_and_lasers(inp)
        self._update_wires()
        self._enforce_closed_door_pushout()

        if self.pending_betrayal_timer > 0:
            self.pending_betrayal_timer -= 1
            if self.pending_betrayal_timer == 0:
                self._trigger_vex_betrayal()

        self._update_collectibles()
        if self._check_hazards():
            return
        if self._update_guards():
            return
        if self._check_extraction():
            return

        self.tick += 1

    def _update_effects(self) -> None:
        self.particles = [p for p in self.particles if p["life"] > 1]
        for p in self.particles:
            p["x"] += p["vx"] * FIXED_DT
            p["y"] += p["vy"] * FIXED_DT
            p["vx"] *= 0.91
            p["vy"] *= 0.91
            p["life"] -= 1

        self.ripples = [r for r in self.ripples if r["life"] > 1]
        for r in self.ripples:
            r["life"] -= 1
            t = 1.0 - r["life"] / r["maxLife"]
            r["radius"] = 6.0 + (r["maxRadius"] - 6.0) * t

        self.floating_texts = [f for f in self.floating_texts if f["life"] > 1]
        for f in self.floating_texts:
            f["y"] -= 0.45
            f["life"] -= 1

    # =========================================================================
    # REALISTIC FLUID PLAYER MOVEMENT (INERTIA, SMOOTH TURN, STRIDE CYCLE)
    # =========================================================================
    def _update_player(self, inp: dict) -> int:
        p = self.player
        mask = ACT_NONE
        if p["decoyCooldown"] > 0:
            p["decoyCooldown"] -= 1

        mx = float(inp.get("moveX", 0.0))
        my = float(inp.get("moveY", 0.0))
        mag = math.hypot(mx, my)
        if mag > 1.0:
            mx /= mag
            my /= mag
            mag = 1.0

        want_move = mag > 0.05
        sprinting = want_move and bool(inp.get("sprint", False))
        p["sprinting"] = sprinting
        target_speed = (PLAYER_SPRINT_SPEED if sprinting else PLAYER_WALK_SPEED) * mag

        if want_move:
            tx = mx * target_speed
            ty = my * target_speed
            # Extra responsive grip when reversing direction so movement feels athletic, never icy
            dot = p["vx"] * mx + p["vy"] * my
            accel = PLAYER_ACCEL * (PLAYER_REVERSE_BOOST if dot < 0 else 1.0)
            dvx = tx - p["vx"]
            dvy = ty - p["vy"]
            dlen = math.hypot(dvx, dvy)
            max_dv = accel * FIXED_DT
            if dlen <= max_dv:
                p["vx"], p["vy"] = tx, ty
            else:
                p["vx"] += (dvx / dlen) * max_dv
                p["vy"] += (dvy / dlen) * max_dv

            # Smooth realistic angular turning toward movement vector
            desired_ang = math.atan2(my, mx)
            p["facing"] = _lerp_angle(p["facing"], desired_ang, PLAYER_TURN_RATE * FIXED_DT)
        else:
            # Grounded smooth deceleration to crisp stop
            spd = math.hypot(p["vx"], p["vy"])
            drop = PLAYER_FRICTION * FIXED_DT
            if spd <= drop:
                p["vx"] = p["vy"] = 0.0
            else:
                scale = (spd - drop) / spd
                p["vx"] *= scale
                p["vy"] *= scale

        cur_spd = math.hypot(p["vx"], p["vy"])
        p["moving"] = cur_spd > 8.0
        p["speedNorm"] = min(1.0, cur_spd / PLAYER_SPRINT_SPEED)

        if cur_spd > 0.5:
            old_x, old_y = p["x"], p["y"]
            self._move_with_slide(p, p["vx"] * FIXED_DT, p["vy"] * FIXED_DT, PLAYER_RADIUS)
            # Dampen velocity component cleanly if blocked head-on against a wall
            if abs(p["x"] - old_x) < abs(p["vx"] * FIXED_DT) * 0.2:
                p["vx"] *= 0.25
            if abs(p["y"] - old_y) < abs(p["vy"] * FIXED_DT) * 0.2:
                p["vy"] *= 0.25

            # Realistic stride cycle advances smoothly proportional to actual traveled speed
            p["stride"] += (cur_spd * FIXED_DT) * 0.145

            if sprinting:
                mask |= ACT_SPRINT
                if self.tick % 3 == 0:
                    p["trail"].append((p["x"], p["y"], p["facing"]))
                if self.tick % 16 == 0:
                    self.audio.play("footstep", sprint=True)
                    self._spawn_ripple(p["x"], p["y"], SPRINT_NOISE_RADIUS * 0.65, COL_PLAYER)
                    self._notify_guards_of_sound(p["x"], p["y"], SPRINT_NOISE_RADIUS, False)
                    # Subtle boot dust puff behind operative
                    bx = p["x"] - math.cos(p["facing"]) * 10
                    by = p["y"] - math.sin(p["facing"]) * 10
                    self._spawn_particles(bx, by, (100, 145, 175), 3, 45.0)
            elif self.tick % 24 == 0 and cur_spd > 65.0:
                self.audio.play("footstep", sprint=False)
        else:
            if p["trail"]:
                p["trail"].popleft()

        # Decoy ping
        decoy_held = bool(inp.get("decoy", False))
        decoy_edge = decoy_held and not p["decoyHeldPrev"]
        p["decoyHeldPrev"] = decoy_held
        if decoy_edge and p["decoyCooldown"] == 0:
            p["decoyCooldown"] = DECOY_COOLDOWN_TICKS
            mask |= ACT_DECOY
            self._trigger_decoy_ping(p["x"], p["y"], "PLAYER", COL_PLAYER)
            self._record_event("DECOY", "DECOY PING")

        p["interactTarget"] = self._find_nearest_interactable(p["x"], p["y"])

        use_held = bool(inp.get("use", False))
        use_edge = use_held and not p["useHeldPrev"]
        p["useHeldPrev"] = use_held
        if use_held:
            mask |= ACT_USE

        if use_edge and p["interactTarget"] and p["interactTarget"]["type"] == "COMMS":
            p["interactTarget"]["ref"]["used"] = True
            self.active_dialogue = get_mid_heist_comms_dialogue(self.floor_index, self.run_flags)
            self.state = STATE_DIALOGUE
            self.audio.play("ui_confirm")
            return mask

        if use_held and p["interactTarget"] and p["interactTarget"]["type"] == "TRIPWIRE":
            tw = p["interactTarget"]["ref"]
            tw["disarmProgress"] = min(1.0, tw["disarmProgress"] + 1.0 / DISARM_DURATION_TICKS)
            if self.tick % 10 == 0:
                self.audio.play("hack_tick")
            if tw["disarmProgress"] >= 1.0:
                tw["armed"] = False
                self._spawn_particles(tw["x"], tw["y"], (52, 211, 153), 16, 120.0)
                self._spawn_float(tw["x"], tw["y"] - 16, "TRIPWIRE DISARMED", (52, 211, 153))
                self._record_event("DISARM", "DISARMED TRAP")
                self._apply_mindset({"paranoia": 6, "solo": 4})
                self.audio.play("hack_done")
        else:
            for tw in self.floor["tripwires"]:
                if tw["armed"] and tw["disarmProgress"] > 0.0:
                    tw["disarmProgress"] = max(0.0, tw["disarmProgress"] - 0.02)

        return mask

    def _find_nearest_interactable(self, px: float, py: float) -> dict | None:
        best = None
        best_d = 1e9
        for c in self.floor["comms"]:
            d = math.hypot(px - c["x"], py - c["y"])
            if d <= INTERACT_RANGE and d < best_d:
                best_d = d
                best = {"type": "COMMS", "id": c["id"], "label": c["label"], "actionText": "COMMS", "ref": c}
        for tw in self.floor["tripwires"]:
            if not tw["armed"]:
                continue
            d = math.hypot(px - tw["x"], py - tw["y"])
            if d <= TRIPWIRE_DISARM_RANGE and d < best_d:
                best_d = d
                best = {"type": "TRIPWIRE", "id": tw["id"], "label": "CHRONO-TRIPWIRE", "actionText": "DISARM", "ref": tw}
        for t in self.floor["terminals"]:
            if t["hacked"]:
                continue
            d = math.hypot(px - t["x"], py - t["y"])
            if d <= INTERACT_RANGE and d < best_d:
                best_d = d
                best = {"type": "TERMINAL", "id": t["id"], "label": f"TERMINAL {t['label']}", "actionText": "HACK", "ref": t}
        return best

    def _is_tile_solid(self, col: int, row: int) -> bool:
        if col < 0 or col >= GRID_COLS or row < 0 or row >= GRID_ROWS:
            return True
        if self.floor["walls"][row][col] == 1:
            return True
        for d in self.floor["doors"]:
            if not d["open"] and d["col"] == col and d["row"] == row:
                return True
        return False

    def _box_overlaps_solid(self, x: float, y: float, half: float) -> bool:
        min_c = int((x - half) // TILE_SIZE)
        max_c = int((x + half - 0.001) // TILE_SIZE)
        min_r = int((y - half) // TILE_SIZE)
        max_r = int((y + half - 0.001) // TILE_SIZE)
        for r in range(min_r, max_r + 1):
            for c in range(min_c, max_c + 1):
                if self._is_tile_solid(c, r):
                    return True
        return False

    def _move_with_slide(self, ent: dict, dx: float, dy: float, half: float) -> None:
        dist = math.hypot(dx, dy)
        steps = max(1, int(math.ceil(dist / 6.0)))
        sx, sy = dx / steps, dy / steps

        for _ in range(steps):
            if sx != 0.0:
                nx = ent["x"] + sx
                if not self._box_overlaps_solid(nx, ent["y"], half):
                    ent["x"] = nx
                else:
                    slid = False
                    for nudge in range(1, CORNER_SLIDE_PX + 1):
                        if not self._box_overlaps_solid(nx, ent["y"] - nudge, half):
                            ent["y"] -= min(float(nudge), abs(sx) + 1.2)
                            slid = True
                            break
                        if not self._box_overlaps_solid(nx, ent["y"] + nudge, half):
                            ent["y"] += min(float(nudge), abs(sx) + 1.2)
                            slid = True
                            break
                    if not slid:
                        d = 1 if sx > 0 else -1
                        tc = int((nx + d * half) // TILE_SIZE)
                        ent["x"] = tc * TILE_SIZE - half - 0.01 if d > 0 else (tc + 1) * TILE_SIZE + half + 0.01

            if sy != 0.0:
                ny = ent["y"] + sy
                if not self._box_overlaps_solid(ent["x"], ny, half):
                    ent["y"] = ny
                else:
                    slid = False
                    for nudge in range(1, CORNER_SLIDE_PX + 1):
                        if not self._box_overlaps_solid(ent["x"] - nudge, ny, half):
                            ent["x"] -= min(float(nudge), abs(sy) + 1.2)
                            slid = True
                            break
                        if not self._box_overlaps_solid(ent["x"] + nudge, ny, half):
                            ent["x"] += min(float(nudge), abs(sy) + 1.2)
                            slid = True
                            break
                    if not slid:
                        d = 1 if sy > 0 else -1
                        tr = int((ny + d * half) // TILE_SIZE)
                        ent["y"] = tr * TILE_SIZE - half - 0.01 if d > 0 else (tr + 1) * TILE_SIZE + half + 0.01

    def _enforce_closed_door_pushout(self) -> None:
        half = PLAYER_RADIUS
        p = self.player
        for d in self.floor["doors"]:
            if d["open"]:
                continue
            dl = d["col"] * TILE_SIZE
            dr = dl + TILE_SIZE
            dt = d["row"] * TILE_SIZE
            db = dt + TILE_SIZE
            if p["x"] + half > dl and p["x"] - half < dr and p["y"] + half > dt and p["y"] - half < db:
                if d["orientation"] == "V":
                    left = p["x"] < d["x"]
                    tx = dl - half - 2.0 if left else dr + half + 2.0
                    p["x"] = tx if not self._box_overlaps_solid(tx, p["y"], half) else (dr + half + 2.0 if left else dl - half - 2.0)
                else:
                    up = p["y"] < d["y"]
                    ty = dt - half - 2.0 if up else db + half + 2.0
                    p["y"] = ty if not self._box_overlaps_solid(p["x"], ty, half) else (db + half + 2.0 if up else dt - half - 2.0)
                self._spawn_float(p["x"], p["y"] - 18, "DOOR SEALED!", COL_SUSPICION)

    # =========================================================================
    # GHOST CLONES, PLATES, DOORS, TERMINALS, LASERS
    # =========================================================================
    def _update_clones(self) -> None:
        for c in self.active_clones:
            if not c["active"] or c["shattered"]:
                continue
            if self.tick >= len(c["frames"]):
                c["active"] = False
                c["syncEnded"] = True
                self._spawn_particles(c["x"], c["y"], c["style"]["color"], 10, 70.0)
                self._spawn_float(c["x"], c["y"] - 16, f"CLONE #{c['id']} SYNC END", c["style"]["color"])
                continue

            fr = c["frames"][self.tick]
            nx, ny = fr[0] / 10.0, fr[1] / 10.0
            step_d = math.hypot(nx - c["x"], ny - c["y"])
            c["x"], c["y"] = nx, ny
            c["facing"] = math.radians(fr[2])
            c["actionMask"] = fr[3]
            c["stride"] = fr[4] / 10.0
            c["speedNorm"] = min(1.0, (step_d * 60.0) / PLAYER_SPRINT_SPEED)

            if c["actionMask"] & ACT_DECOY:
                self._trigger_decoy_ping(c["x"], c["y"], f"CLONE #{c['id']}", c["style"]["color"])
            if (c["actionMask"] & ACT_SPRINT) and self.tick % 20 == 0:
                self._spawn_ripple(c["x"], c["y"], SPRINT_NOISE_RADIUS * 0.55, c["style"]["color"])
                self._notify_guards_of_sound(c["x"], c["y"], SPRINT_NOISE_RADIUS * 0.9, False)

    def _shatter_clone(self, clone: dict, guard: dict) -> None:
        if clone["shattered"]:
            return
        clone["shattered"] = True
        clone["active"] = False
        self._add_deja_vu(DEJA_VU_CLONE_SHATTER)
        self._spawn_particles(clone["x"], clone["y"], clone["style"]["color"], 26, 210.0)
        self._spawn_ripple(clone["x"], clone["y"], 70.0, clone["style"]["color"])
        self._spawn_float(clone["x"], clone["y"] - 18, f"CLONE #{clone['id']} SHATTERED! +15% DEJA VU", COL_ALERT)
        self.audio.play("clone_shatter")
        self.screen_shake = 0.0 if self.save.data["settings"]["reducedMotion"] else 7.0
        self.glitch_flash = 10
        guard["detection"] = 0.0
        guard["state"] = "PATROL"
        guard["barkText"] = "Hologram ghost?! +15% Deja Vu!"
        guard["barkTicks"] = 150

    def _is_source_active(self, source_id: str) -> bool:
        for pl in self.floor["plates"]:
            if pl["id"] == source_id:
                return pl["pressed"]
        for tm in self.floor["terminals"]:
            if tm["id"] == source_id:
                return tm["hacked"]
        return False

    def _is_laser_disabled_by_source(self, laser: dict) -> bool:
        return any(self._is_source_active(sid) for sid in laser["disabledBy"])

    def _update_plates_and_doors(self) -> None:
        actors = [("PLAYER", self.player["x"], self.player["y"])] + [
            (f"CLONE #{c['id']}", c["x"], c["y"]) for c in self.active_clones if c["active"] and not c["shattered"]
        ]
        r2 = PLATE_RADIUS * PLATE_RADIUS
        for pl in self.floor["plates"]:
            occ = None
            for aid, ax, ay in actors:
                if _dist_sq(ax, ay, pl["x"], pl["y"]) <= r2:
                    occ = aid
                    break
            was = pl["pressed"]
            if occ:
                pl["pressed"] = True
                pl["graceTicks"] = PLATE_GRACE_TICKS
                pl["pressedBy"] = occ
                if not was:
                    self.audio.play("plate_on")
                    self._spawn_ripple(pl["x"], pl["y"], 44.0, (52, 211, 153))
                    if occ == "PLAYER":
                        self._record_event("PLATE", f"HELD {pl['label']}")
            elif pl["graceTicks"] > 0:
                pl["graceTicks"] -= 1
                if pl["graceTicks"] == 0:
                    pl["pressed"] = False
                    pl["pressedBy"] = None
                    if was:
                        self.audio.play("plate_off")
            else:
                pl["pressed"] = False
                pl["pressedBy"] = None

        for d in self.floor["doors"]:
            if d["overridden"]:
                d["open"] = True
                d["satisfiedCount"] = len(d["requires"])
            else:
                cnt = sum(1 for req in d["requires"] if self._is_source_active(req))
                d["satisfiedCount"] = cnt
                d["open"] = cnt >= len(d["requires"])
            target = 1.0 if d["open"] else 0.0
            d["openAnim"] += (target - d["openAnim"]) * 0.24
            if abs(target - d["openAnim"]) < 0.01:
                d["openAnim"] = target

    def _update_terminals_and_lasers(self, inp: dict) -> None:
        ir2 = INTERACT_RANGE * INTERACT_RANGE
        use_held = bool(inp.get("use", False))
        for tm in self.floor["terminals"]:
            if tm["hacked"]:
                continue
            hacking = False
            by_player = False
            if use_held and _dist_sq(self.player["x"], self.player["y"], tm["x"], tm["y"]) <= ir2:
                hacking = True
                by_player = True
            if not hacking:
                for c in self.active_clones:
                    if c["active"] and not c["shattered"] and (c["actionMask"] & ACT_USE):
                        if _dist_sq(c["x"], c["y"], tm["x"], tm["y"]) <= ir2:
                            hacking = True
                            break
            if hacking:
                use_fast = (
                    self.floor_index == 0
                    and tm["id"] == "T1"
                    and self.run_flags.get("vexFastBypass")
                    and not tm["backdoorTriggered"]
                    and not self.run_flags.get("vexPurged")
                )
                dur = FAST_HACK_TICKS if use_fast else HACK_DURATION_TICKS
                tm["progress"] = min(1.0, tm["progress"] + 1.0 / dur)
                if self.tick % 9 == 0:
                    self.audio.play("hack_tick")
                if tm["progress"] >= 1.0:
                    tm["hacked"] = True
                    self.audio.play("hack_done")
                    self._spawn_particles(tm["x"], tm["y"], (52, 211, 153), 18, 130.0)
                    self._spawn_float(tm["x"], tm["y"] - 20, f"{tm['label']} HACKED!", (52, 211, 153))
                    if by_player:
                        self._record_event("HACK", f"HACKED {tm['label']}")
                    if use_fast:
                        self.pending_betrayal_timer = 54
            elif tm["progress"] > 0.0:
                tm["progress"] = max(0.0, tm["progress"] - 0.008)

        for l in self.floor["lasers"]:
            if l["miraOverride"] and not l["forcedRearm"]:
                l["active"] = False
            else:
                l["active"] = not self._is_laser_disabled_by_source(l)

    def _trigger_vex_betrayal(self) -> None:
        self.run_flags["vexBetrayed"] = True
        self.run_flags["vexFastBypass"] = False
        self._set_trust_pill("VEX BETRAYAL!", COL_ALERT)
        self._add_deja_vu(12.0)
        self.audio.play("betrayal")
        self.screen_shake = 0.0 if self.save.data["settings"]["reducedMotion"] else 12.0
        self.glitch_flash = 24
        t1 = next((t for t in self.floor["terminals"] if t["id"] == "T1"), None)
        if t1:
            t1["hacked"] = False
            t1["progress"] = 0.0
            t1["backdoorTriggered"] = True
        for l in self.floor["lasers"]:
            if l["id"] == "L1":
                l["active"] = True
                self._spawn_ripple(l["x"], l["y"], 85.0, COL_ALERT)
        for g in self.floor["guards"]:
            if g["id"] == "G1" and t1:
                g["state"] = "INVESTIGATE"
                g["targetX"], g["targetY"] = t1["x"], t1["y"]
                g["investigateTicks"] = 240
                g["detection"] = max(g["detection"], 0.55)
                g["barkText"] = "Backdoor breach at T1! Investigating!"
                g["barkTicks"] = 170
        self._show_banner("VEX BETRAYAL! BACKDOOR RE-ARMED L1 — RE-HACK T1 CLEANLY OR PURGE AT COMMS!", COL_ALERT, 220)
        self._record_event("BETRAYAL", "VEX BACKDOOR")

    def _update_wires(self) -> None:
        for w in self.floor["wires"]:
            if w["targetId"] == "L1" and self.floor_index == 1 and self.run_flags.get("miraDeal") == "honor" and not self.run_flags.get("miraRetaliated"):
                w["active"] = True
            elif w["targetId"] == "D3" and self.floor_index == 2 and self.run_flags.get("standoffChoice") == "FRAME_VEX":
                w["active"] = True
            else:
                w["active"] = self._is_source_active(w["sourceId"])

    def _update_collectibles(self) -> None:
        vc = self.floor["vaultCore"]
        if not vc["collected"] and _dist_sq(self.player["x"], self.player["y"], vc["x"], vc["y"]) <= 28.0 * 28.0:
            vc["collected"] = True
            self.player["hasVaultCore"] = True
            self.audio.play("loot")
            self._spawn_particles(vc["x"], vc["y"], COL_VAULT_CORE, 26, 175.0)
            self._spawn_ripple(vc["x"], vc["y"], 90.0, COL_VAULT_CORE)
            self._spawn_float(vc["x"], vc["y"] - 20, f"{vc['label']} SECURED!", COL_VAULT_CORE)
            self._show_banner("VAULT CORE SECURED — REACH EXTRACTION PAD!", COL_EXTRACTION, 160)
            self._record_event("LOOT", "VAULT CORE")

        for sh in self.floor["shards"]:
            if sh["collected"]:
                continue
            if _dist_sq(self.player["x"], self.player["y"], sh["x"], sh["y"]) <= 26.0 * 26.0:
                sh["collected"] = True
                self.player["shardsCollected"] += 1
                self.player["shardBonus"] += sh["value"]
                self.audio.play("loot")
                col = COL_SHARD_MIRA if sh.get("isMiraShard") else (COL_SHARD_AMBER if sh["color"] == "amber" else COL_SHARD_CYAN)
                self._spawn_particles(sh["x"], sh["y"], col, 18, 140.0)
                self._spawn_float(sh["x"], sh["y"] - 16, f"+{sh['value']} {sh['label']}", col)
                self._record_event("SHARD", sh["label"])
                if sh.get("isMiraShard"):
                    self._trigger_mira_retaliation()

    def _trigger_mira_retaliation(self) -> None:
        self.run_flags["miraRetaliated"] = True
        self._apply_mindset({"ruthless": 32, "trust": -25})
        self._set_trust_pill("MIRA: RETALIATION!", COL_ALERT)
        self._add_deja_vu(18.0)
        self.audio.play("betrayal")
        self.screen_shake = 0.0 if self.save.data["settings"]["reducedMotion"] else 14.0
        self.glitch_flash = 26
        for l in self.floor["lasers"]:
            if l["id"] == "L1":
                l["miraOverride"] = False
                l["forcedRearm"] = True
                l["active"] = not self._is_laser_disabled_by_source(l)
                self._spawn_ripple(l["x"], l["y"], 100.0, COL_ALERT)
        for g in self.floor["guards"]:
            g["state"] = "INVESTIGATE"
            g["targetX"], g["targetY"] = self.player["x"], self.player["y"]
            g["investigateTicks"] = 280
            g["detection"] = max(g["detection"], 0.7)
            g["barkText"] = "MIRA LOCKDOWN! Converge South Atrium!"
            g["barkTicks"] = 190
        self._show_banner("MIRA RETALIATION! LASER L1 RE-ARMED & SECURITY ALERTED!", COL_ALERT, 220)
        self._record_event("BETRAYAL", "MIRA RETALIATION")

    def _check_hazards(self) -> bool:
        px, py = self.player["x"], self.player["y"]
        for l in self.floor["lasers"]:
            if not l["active"]:
                continue
            dx = abs(px - l["x"])
            dy = abs(py - l["y"])
            hit = (dx < PLAYER_RADIUS + 10.0 and dy < TILE_SIZE * 0.48) if l["orientation"] == "V" else (dy < PLAYER_RADIUS + 10.0 and dx < TILE_SIZE * 0.48)
            if hit:
                self._spawn_particles(px, py, COL_ALERT, 24, 190.0)
                self.audio.play("alert")
                self.trigger_rewind(f"TRIAGE BREACH: LASER {l['label']}", True)
                return True
        for tw in self.floor["tripwires"]:
            if tw["armed"] and _dist_sq(px, py, tw["x"], tw["y"]) <= TRIPWIRE_TRIGGER_RADIUS * TRIPWIRE_TRIGGER_RADIUS:
                self._spawn_particles(tw["x"], tw["y"], COL_ALERT, 28, 220.0)
                self.audio.play("alert")
                self.trigger_rewind("CAUGHT BY CHRONO-TRIPWIRE!", True)
                return True
        return False

    def _trigger_decoy_ping(self, x: float, y: float, source_label: str, color: tuple[int, int, int]) -> None:
        self.audio.play("decoy")
        self._spawn_ripple(x, y, DECOY_ALERT_RADIUS, color)
        self._spawn_float(x, y - 18, f"{source_label}: PING", color)
        self._notify_guards_of_sound(x, y, DECOY_ALERT_RADIUS, True)

    def _notify_guards_of_sound(self, x: float, y: float, radius: float, is_decoy: bool) -> None:
        r2 = radius * radius
        mem2 = DECOY_MEMORY_RADIUS * DECOY_MEMORY_RADIUS
        repeated = is_decoy and self.deja_vu >= DEJA_VU_IGNORE_DECOY_THRESHOLD and any(
            _dist_sq(px, py, x, y) <= mem2 for (px, py) in self.investigated_decoys
        )
        for g in self.floor["guards"]:
            if g["state"] in ("STALLED", "DIVERTED", "ALERT"):
                continue
            if _dist_sq(g["x"], g["y"], x, y) > r2:
                continue
            if repeated:
                g["barkText"] = "Not falling for that spot twice..."
                g["barkTicks"] = 135
                continue
            if is_decoy:
                if not any(_dist_sq(px, py, x, y) <= 1600.0 for (px, py) in self.investigated_decoys):
                    self.investigated_decoys.append((x, y))
                self._add_deja_vu(4.0)
            g["state"] = "INVESTIGATE"
            g["targetX"], g["targetY"] = x, y
            g["investigateTicks"] = 210
            g["barkText"] = "Audio ping! Checking sector..." if is_decoy else "Footsteps?!"
            g["barkTicks"] = 120
            self.audio.play("suspicion")

    # =========================================================================
    # GUARD AI, BFS WAYFINDING, RAYCAST VISION CONES
    # =========================================================================
    def _bfs_next(self, fx: float, fy: float, tx: float, ty: float) -> tuple[float, float]:
        sc = int(_clamp(fx // TILE_SIZE, 0, GRID_COLS - 1))
        sr = int(_clamp(fy // TILE_SIZE, 0, GRID_ROWS - 1))
        tc = int(_clamp(tx // TILE_SIZE, 0, GRID_COLS - 1))
        tr = int(_clamp(ty // TILE_SIZE, 0, GRID_ROWS - 1))
        if sc == tc and sr == tr:
            return (tx, ty)

        start = sr * GRID_COLS + sc
        goal = tr * GRID_COLS + tc
        visited = bytearray(GRID_COLS * GRID_ROWS)
        parent = [-1] * (GRID_COLS * GRID_ROWS)
        q = deque([start])
        visited[start] = 1
        found = False

        while q:
            idx = q.popleft()
            if idx == goal:
                found = True
                break
            c = idx % GRID_COLS
            r = idx // GRID_COLS
            for dc, dr in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nc, nr = c + dc, r + dr
                if 0 <= nc < GRID_COLS and 0 <= nr < GRID_ROWS:
                    nidx = nr * GRID_COLS + nc
                    if not visited[nidx] and not self._is_tile_solid(nc, nr):
                        visited[nidx] = 1
                        parent[nidx] = idx
                        q.append(nidx)

        if not found:
            return (tx, ty)
        cur = goal
        prev = parent[cur]
        while prev != -1 and prev != start:
            cur = prev
            prev = parent[cur]
        return tile_center(cur % GRID_COLS, cur // GRID_COLS)

    def _has_los(self, ax: float, ay: float, bx: float, by: float) -> bool:
        dx, dy = bx - ax, by - ay
        steps = max(1, int(math.ceil(math.hypot(dx, dy) / 8.0)))
        for i in range(1, steps):
            t = i / steps
            if self._is_tile_solid(int((ax + dx * t) // TILE_SIZE), int((ay + dy * t) // TILE_SIZE)):
                return False
        return True

    def _cast_ray(self, ox: float, oy: float, angle: float, max_dist: float) -> tuple[float, float]:
        cos_a, sin_a = math.cos(angle), math.sin(angle)
        d = 0.0
        step = 7.0
        while d < max_dist:
            d += step
            px = ox + cos_a * d
            py = oy + sin_a * d
            if self._is_tile_solid(int(px // TILE_SIZE), int(py // TILE_SIZE)):
                lo, hi = d - step, d
                for _ in range(3):
                    mid = (lo + hi) * 0.5
                    if self._is_tile_solid(int((ox + cos_a * mid) // TILE_SIZE), int((oy + sin_a * mid) // TILE_SIZE)):
                        hi = mid
                    else:
                        lo = mid
                return (ox + cos_a * lo, oy + sin_a * lo)
        return (ox + cos_a * max_dist, oy + sin_a * max_dist)

    def _update_guard_cone(self, g: dict) -> None:
        if g["state"] == "STALLED":
            g["visionPoly"] = []
            return
        rng = GUARD_VISION_RANGE + (20.0 if self.deja_vu >= DEJA_VU_GLANCE_THRESHOLD else 0.0)
        half_fov = math.radians(GUARD_FOV_DEG) * 0.5
        rays = 28
        poly = [(g["x"], g["y"])]
        for i in range(rays + 1):
            ang = g["facing"] - half_fov + (i / rays) * (half_fov * 2.0)
            poly.append(self._cast_ray(g["x"], g["y"], ang, rng))
        g["visionPoly"] = poly

    def _update_all_guard_vision_cones(self) -> None:
        for g in self.floor["guards"]:
            self._update_guard_cone(g)

    def _move_guard_smooth(self, g: dict, tx: float, ty: float, speed: float) -> None:
        dx, dy = tx - g["x"], ty - g["y"]
        d = math.hypot(dx, dy)
        if d < 0.01:
            g["vx"] *= 0.6
            g["vy"] *= 0.6
            return
        want_vx = (dx / d) * speed
        want_vy = (dy / d) * speed
        dvx, dvy = want_vx - g["vx"], want_vy - g["vy"]
        dv = math.hypot(dvx, dvy)
        max_dv = GUARD_ACCEL * FIXED_DT
        if dv <= max_dv:
            g["vx"], g["vy"] = want_vx, want_vy
        else:
            g["vx"] += (dvx / dv) * max_dv
            g["vy"] += (dvy / dv) * max_dv

        g["facing"] = _lerp_angle(g["facing"], math.atan2(dy, dx), 0.14)
        self._move_with_slide(g, g["vx"] * FIXED_DT, g["vy"] * FIXED_DT, GUARD_RADIUS)
        cur_spd = math.hypot(g["vx"], g["vy"])
        g["stride"] += (cur_spd * FIXED_DT) * 0.14
        g["speedNorm"] = min(1.0, cur_spd / GUARD_CHASE_SPEED)

    def _update_guards(self) -> bool:
        high_dv = self.deja_vu >= DEJA_VU_GLANCE_THRESHOLD
        spd_scale = 1.0 + (self.deja_vu / 100.0) * 0.18
        rng = GUARD_VISION_RANGE + (20.0 if high_dv else 0.0)
        half_fov = math.radians(GUARD_FOV_DEG) * 0.5
        detect_rate = 1.15 * (1.35 if high_dv else 1.0) * (0.75 if self.run_flags.get("guardLagActive") else 1.0)

        candidates = [("PLAYER", self.player["x"], self.player["y"], self.player)] + [
            ("CLONE", c["x"], c["y"], c) for c in self.active_clones if c["active"] and not c["shattered"]
        ]

        for g in self.floor["guards"]:
            if g["barkTicks"] > 0:
                g["barkTicks"] -= 1
            if g["state"] == "STALLED":
                g["visionPoly"] = []
                g["speedNorm"] = 0.0
                continue

            spotted = None
            best_d = 1e9
            for ctype, cx, cy, cref in candidates:
                d = math.hypot(cx - g["x"], cy - g["y"])
                if d > rng:
                    continue
                ang_to = math.atan2(cy - g["y"], cx - g["x"])
                if d < 34.0 or _angle_diff(g["facing"], ang_to) <= half_fov:
                    if self._has_los(g["x"], g["y"], cx, cy) and d < best_d:
                        best_d = d
                        spotted = (ctype, cx, cy, cref)

            if spotted:
                ctype, cx, cy, cref = spotted
                prox = 1.0 + max(0.0, 1.0 - best_d / rng) * 1.45
                prev_det = g["detection"]
                g["detection"] = min(1.0, g["detection"] + detect_rate * prox * FIXED_DT)
                g["targetX"], g["targetY"] = cx, cy
                g["targetFacing"] = math.atan2(cy - g["y"], cx - g["x"])
                if prev_det < 0.25 <= g["detection"] and g["state"] != "ALERT":
                    g["state"] = "SUSPICIOUS"
                    g["barkText"] = "Hold it — who is there?!"
                    g["barkTicks"] = 95
                    self.audio.play("suspicion")
                if g["detection"] >= 1.0:
                    if ctype == "CLONE":
                        self._shatter_clone(cref, g)
                    else:
                        if g["state"] != "ALERT":
                            g["state"] = "ALERT"
                            g["barkText"] = "HOSTILE SPOTTED!"
                            g["barkTicks"] = 130
                            self.audio.play("alert")
                        if best_d <= GUARD_CAPTURE_DIST + 14.0:
                            self._spawn_particles(self.player["x"], self.player["y"], COL_ALERT, 24, 185.0)
                            self.trigger_rewind(f"CAPTURED BY {g['name']}!", True)
                            return True
            else:
                g["detection"] = max(0.0, g["detection"] - 0.36 * FIXED_DT)
                if g["state"] == "ALERT" and g["detection"] <= 0.15:
                    g["state"] = "INVESTIGATE"
                    g["investigateTicks"] = 160
                    g["barkText"] = "Lost visual... sweeping area!"
                    g["barkTicks"] = 110
                elif g["state"] == "SUSPICIOUS" and g["detection"] <= 0.05:
                    g["state"] = "PATROL"

            # Movement state
            if g["state"] == "DIVERTED" and g["divertTarget"]:
                dt = g["divertTarget"]
                if math.hypot(dt["x"] - g["x"], dt["y"] - g["y"]) > 10.0:
                    nx, ny = self._bfs_next(g["x"], g["y"], dt["x"], dt["y"])
                    self._move_guard_smooth(g, nx, ny, GUARD_INVESTIGATE_SPEED * spd_scale)
                else:
                    g["vx"] = g["vy"] = g["speedNorm"] = 0.0
                    g["facing"] = _lerp_angle(g["facing"], dt["facing"], 0.09)
            elif g["state"] == "ALERT":
                nx, ny = self._bfs_next(g["x"], g["y"], g["targetX"], g["targetY"])
                self._move_guard_smooth(g, nx, ny, GUARD_CHASE_SPEED * spd_scale)
                if _dist_sq(g["x"], g["y"], self.player["x"], self.player["y"]) <= GUARD_CAPTURE_DIST * GUARD_CAPTURE_DIST:
                    self._spawn_particles(self.player["x"], self.player["y"], COL_ALERT, 24, 185.0)
                    self.trigger_rewind(f"CAPTURED BY {g['name']}!", True)
                    return True
            elif g["state"] == "SUSPICIOUS":
                g["vx"] *= 0.7
                g["vy"] *= 0.7
                g["speedNorm"] *= 0.7
                g["facing"] = _lerp_angle(g["facing"], g["targetFacing"], 0.11)
            elif g["state"] == "INVESTIGATE":
                if math.hypot(g["targetX"] - g["x"], g["targetY"] - g["y"]) > 14.0:
                    nx, ny = self._bfs_next(g["x"], g["y"], g["targetX"], g["targetY"])
                    self._move_guard_smooth(g, nx, ny, GUARD_INVESTIGATE_SPEED * spd_scale)
                else:
                    g["vx"] = g["vy"] = g["speedNorm"] = 0.0
                    g["facing"] = _norm_angle(g["facing"] + math.sin(self.tick * 0.08) * 0.05)
                g["investigateTicks"] -= 1
                if g["investigateTicks"] <= 0:
                    g["state"] = "PATROL"
            else:
                if high_dv and g["glanceTicks"] > 0:
                    g["glanceTicks"] -= 1
                    g["vx"] *= 0.65
                    g["vy"] *= 0.65
                    g["speedNorm"] *= 0.65
                    g["facing"] = _lerp_angle(g["facing"], _norm_angle(g["savedFacing"] + math.pi), 0.16)
                else:
                    if high_dv:
                        g["glanceCooldown"] -= 1
                        if g["glanceCooldown"] <= 0:
                            g["glanceCooldown"] = 360 + ((g["patrolIdx"] * 73) % 140)
                            g["glanceTicks"] = 66
                            g["savedFacing"] = g["facing"]
                            g["barkText"] = "Checking six..."
                            g["barkTicks"] = 85
                    if g["waitTicks"] > 0:
                        g["waitTicks"] -= 1
                        g["vx"] *= 0.7
                        g["vy"] *= 0.7
                        g["speedNorm"] *= 0.7
                    elif g["patrol"]:
                        wx, wy = g["patrol"][g["patrolIdx"]]
                        if math.hypot(wx - g["x"], wy - g["y"]) <= 8.0:
                            g["patrolIdx"] = (g["patrolIdx"] + 1) % len(g["patrol"])
                            g["waitTicks"] = 22
                        else:
                            nx, ny = (wx, wy) if self._has_los(g["x"], g["y"], wx, wy) else self._bfs_next(g["x"], g["y"], wx, wy)
                            self._move_guard_smooth(g, nx, ny, GUARD_PATROL_SPEED * spd_scale)

            self._update_guard_cone(g)
        return False

    def _check_extraction(self) -> bool:
        if not self.player["hasVaultCore"]:
            return False
        ex = self.floor["extraction"]
        if _dist_sq(self.player["x"], self.player["y"], ex["x"], ex["y"]) > 26.0 * 26.0:
            return False

        self._record_event("EXTRACT", "EXTRACTED")
        self.loop_timelines.append({
            "loop": self.loop_number,
            "label": f"LIVE RUN #{self.loop_number}",
            "color": COL_PLAYER,
            "endTick": max(1, self.tick),
            "events": list(self.current_events),
        })
        elapsed = round(self.tick / 60.0, 2)
        score = (
            2000
            + max(0, int(round((60.0 - elapsed) * 45)))
            + max(0, (MAX_LOOPS - self.loop_number) * 400)
            + self.player["shardBonus"]
            + (1500 if self.run_flags.get("standoffChoice") == "SOLO" or self.run_flags.get("miraDeal") == "solo" else 0)
        )
        ending = evaluate_ending(self.mindset, self.run_flags)
        self.save.record_victory(self.floor_index, score, elapsed, ending["id"], self.mindset)
        self.victory_summary = {
            "floorName": self.floor["name"],
            "floorCode": self.floor["code"],
            "elapsedSec": elapsed,
            "loopsUsed": self.loop_number,
            "dejaVu": int(round(self.deja_vu)),
            "shardsCollected": self.player["shardsCollected"],
            "totalShards": len(self.floor["shards"]),
            "score": score,
            "ending": ending,
            "mindsetBars": build_mindset_bars(self.mindset),
            "timelines": list(self.loop_timelines),
            "hasNextFloor": self.floor_index < len(FLOOR_BLUEPRINTS) - 1,
        }
        self.state = STATE_VICTORY
        self.audio.play("victory")
        self._spawn_particles(ex["x"], ex["y"], COL_EXTRACTION, 36, 210.0)
        return True

    def get_remaining_seconds(self) -> float:
        return max(0, LOOP_TICKS - self.tick) / 60.0

    def get_current_objective(self) -> str:
        if not self.floor:
            return ""
        if self.player["hasVaultCore"]:
            if self.floor_index == 1 and any(d["id"] == "D2" and not d["open"] for d in self.floor["doors"]):
                return "HACK T1 TO UNLOCK EXIT D2 -> EXTRACT"
            if self.floor_index == 2 and any(d["id"] == "D3" and not d["open"] for d in self.floor["doors"]):
                return "UNLOCK EXIT D3 (P1 + T1 OR FRAME VEX) -> EXTRACT"
            return "VAULT CORE SECURED -> REACH EXTRACTION PAD"
        d1 = next((d for d in self.floor["doors"] if d["id"] == "D1"), None)
        if d1 and not d1["open"] and self.player["x"] < d1["x"]:
            return "HOLD PLATE P1 + REWIND [R] SO CLONE #1 OPENS D1"
        l1 = next((l for l in self.floor["lasers"] if l["id"] == "L1"), None)
        if l1 and l1["active"]:
            if self.floor_index == 0:
                return "HACK TERMINAL T1 TO DROP VAULT LASER L1"
            if self.floor_index == 1:
                return "HACK T2 (LASER L1) & T1 (EXIT D2) -> GRAB CORE"
            return "HOLD P2 (DROP L2) -> HACK T1 (DROP L1 + D3) -> GRAB CORE"
        return "GRAB GOLDEN VAULT CORE INSIDE VAULT ROOM"
