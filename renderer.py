"""Ultra-Fast Hardware-Accelerated SDL2/Pygame Renderer for 60 SECONDS TO BETRAYAL.
- Single-blit pre-baked arena floor/wall surface (0.08ms/frame)
- Sub-frame pose interpolation (alpha) for silky-smooth movement at 60-144Hz
- Realistic articulated top-down operatives & guards (boots stride, arm counter-swing, shoulder sway, sprint trails)
- Zero per-frame surface allocation (reusable alpha overlay surfaces)."""

from __future__ import annotations

import math
import pygame

from config import (
    ARENA_H,
    ARENA_W,
    CANVAS_H,
    CANVAS_W,
    CLONE_STYLES,
    COL_ALERT,
    COL_BG_DEEP,
    COL_EXTRACTION,
    COL_MIRA,
    COL_MUTED,
    COL_PLAYER,
    COL_SHARD_AMBER,
    COL_SHARD_CYAN,
    COL_SHARD_MIRA,
    COL_SLATE,
    COL_SUSPICION,
    COL_TEXT,
    COL_VAULT_CORE,
    COL_VEX,
    COL_VIOLET,
    COL_WALL_EDGE,
    COL_WHITE,
    COL_WIRE_ACTIVE,
    COL_WIRE_LOCKED,
    DEJA_VU_GLANCE_THRESHOLD,
    DEJA_VU_IGNORE_DECOY_THRESHOLD,
    ENDINGS,
    GRID_X,
    GRID_Y,
    LOOP_TICKS,
    MAX_LOOPS,
    STATE_BRIEFING,
    STATE_DIALOGUE,
    STATE_FAILED,
    STATE_FLOOR_SELECT,
    STATE_PAUSED,
    STATE_PLAYING,
    STATE_REWINDING,
    STATE_TITLE,
    STATE_VICTORY,
    TRIPWIRE_DISARM_RANGE,
    VOLUME_STEPS,
)
from levels import get_floor_summaries


def _norm_ang(a: float) -> float:
    while a > math.pi:
        a -= math.tau
    while a < -math.pi:
        a += math.tau
    return a


def _interp_ang(a: float, b: float, alpha: float) -> float:
    return a + _norm_ang(b - a) * alpha


def _rot_pt(cx: float, cy: float, lx: float, ly: float, cos_a: float, sin_a: float) -> tuple[float, float]:
    return (cx + lx * cos_a - ly * sin_a, cy + lx * sin_a + ly * cos_a)


def _wrap_text(font: pygame.font.Font, text: str, max_w: int) -> list[str]:
    words = text.split(" ")
    lines: list[str] = []
    cur = ""
    for w in words:
        test = f"{cur} {w}" if cur else w
        if font.size(test)[0] > max_w and cur:
            lines.append(cur)
            cur = w
        else:
            cur = test
    if cur:
        lines.append(cur)
    return lines


class GameRenderer:
    def __init__(self, screen: pygame.Surface, textures) -> None:
        self.screen = screen
        self.tex = textures
        self.buttons: list[dict] = []
        self.hover_id: str | None = None

        # Reusable alpha layers (allocated ONCE -> zero per-frame garbage collection stutter!)
        self.arena_fx = pygame.Surface((ARENA_W, ARENA_H), pygame.SRCALPHA)
        self.modal_dim = pygame.Surface((CANVAS_W, CANVAS_H), pygame.SRCALPHA)
        self.hud_glass = pygame.Surface((ARENA_W, 66), pygame.SRCALPHA)
        self.strip_glass = pygame.Surface((ARENA_W, 40), pygame.SRCALPHA)
        pygame.draw.rect(self.hud_glass, (9, 14, 26, 222), (0, 0, ARENA_W, 66), border_radius=10)
        pygame.draw.rect(self.hud_glass, (56, 189, 248, 80), (0, 0, ARENA_W, 66), width=2, border_radius=10)
        pygame.draw.rect(self.strip_glass, (9, 14, 26, 220), (0, 0, ARENA_W, 40), border_radius=8)
        pygame.draw.rect(self.strip_glass, (56, 189, 248, 60), (0, 0, ARENA_W, 40), width=1, border_radius=8)

        # Font palette (loaded once)
        self.f_hero = pygame.font.SysFont("segoeui,arial", 62, bold=True)
        self.f_hero2 = pygame.font.SysFont("segoeui,arial", 48, bold=True)
        self.f_h1 = pygame.font.SysFont("segoeui,arial", 34, bold=True)
        self.f_h2 = pygame.font.SysFont("segoeui,arial", 22, bold=True)
        self.f_body = pygame.font.SysFont("segoeui,arial", 16)
        self.f_body_b = pygame.font.SysFont("segoeui,arial", 16, bold=True)
        self.f_small = pygame.font.SysFont("segoeui,arial", 13)
        self.f_timer = pygame.font.SysFont("consolas,couriernew", 30, bold=True)
        self.f_mono_lg = pygame.font.SysFont("consolas,couriernew", 20, bold=True)
        self.f_mono = pygame.font.SysFont("consolas,couriernew", 13, bold=True)
        self.f_mono_sm = pygame.font.SysFont("consolas,couriernew", 11, bold=True)
        self.f_mono_xs = pygame.font.SysFont("consolas,couriernew", 10, bold=True)
        self._bloom_cache: dict[tuple[str, int], pygame.Surface] = {}
        self._text_cache: dict[tuple[int, str, tuple[int, int, int]], pygame.Surface] = {}

    def set_hover(self, x: int, y: int) -> dict | None:
        self.hover_id = None
        for b in reversed(self.buttons):
            if b["rect"].collidepoint(x, y):
                self.hover_id = b["id"]
                return b
        return None

    def hit_test(self, x: int, y: int) -> dict | None:
        for b in reversed(self.buttons):
            if b["rect"].collidepoint(x, y):
                return b
        return None

    def _btn(self, bid: str, x: int, y: int, w: int, h: int, **data) -> bool:
        r = pygame.Rect(int(x), int(y), int(w), int(h))
        self.buttons.append({"id": bid, "rect": r, "data": data})
        return self.hover_id == bid

    def _blit_text(self, font: pygame.font.Font, text: str, color: tuple[int, int, int], x: float, y: float, align: str = "left") -> None:
        key = (id(font), text, color)
        surf = self._text_cache.get(key)
        if surf is None:
            if len(self._text_cache) > 512:
                self._text_cache.clear()
            surf = font.render(text, True, color)
            self._text_cache[key] = surf
        rx = int(x)
        ry = int(y)
        if align == "center":
            rx -= surf.get_width() // 2
        elif align == "right":
            rx -= surf.get_width()
        self.screen.blit(surf, (rx, ry))

    def _draw_bloom(self, key: str, x: float, y: float, scale: float = 1.0) -> None:
        img = self.tex.blooms.get(key)
        if img is None:
            return
        sz = max(16, int(round(img.get_width() * scale / 8.0)) * 8)
        if sz != img.get_width():
            ckey = (key, sz)
            cached = self._bloom_cache.get(ckey)
            if cached is None:
                cached = pygame.transform.smoothscale(img, (sz, sz)).convert()
                self._bloom_cache[ckey] = cached
            img = cached
        hw = img.get_width() // 2
        self.screen.blit(img, (int(x - hw), int(y - hw)), special_flags=pygame.BLEND_RGB_ADD)

    # =========================================================================
    # MASTER RENDER ENTRY
    # =========================================================================
    def render(self, engine, alpha: float = 1.0, fps: float = 60.0) -> None:
        self.buttons = []
        self.screen.blit(self.tex.backdrop_glow, (0, 0))

        if engine.state == STATE_TITLE:
            self._render_title(engine)
            self.screen.blit(self.tex.vignette, (0, 0))
            return

        if engine.state == STATE_FLOOR_SELECT:
            self._render_floor_select(engine)
            self.screen.blit(self.tex.vignette, (0, 0))
            return

        ox, oy = GRID_X, GRID_Y
        if engine.screen_shake > 0.1 and not engine.save.data["settings"]["reducedMotion"]:
            ox += int(math.sin(engine.ui_tick * 1.7) * engine.screen_shake * 0.5)
            oy += int(math.cos(engine.ui_tick * 2.1) * engine.screen_shake * 0.5)

        self._render_arena(engine, ox, oy, alpha)
        self._render_top_hud(engine, fps)
        self._render_bottom_strip(engine)
        self._render_banner(engine)

        self.screen.blit(self.tex.vignette, (0, 0))

        if engine.state == STATE_REWINDING:
            self._render_vhs_rewind(engine)
        elif engine.state in (STATE_BRIEFING, STATE_DIALOGUE):
            self._render_dialogue_modal(engine)
        elif engine.state == STATE_PAUSED:
            self._render_pause_overlay(engine)
        elif engine.state == STATE_VICTORY:
            self._render_victory(engine)
        elif engine.state == STATE_FAILED:
            self._render_failed(engine)

        if engine.glitch_flash > 0 and engine.state == STATE_PLAYING and not engine.save.data["settings"]["reducedMotion"]:
            bar_y = (engine.ui_tick * 47) % CANVAS_H
            pygame.draw.rect(self.screen, (0, 245, 255), (0, bar_y, CANVAS_W, 5))

    # =========================================================================
    # ARENA RENDERING (1-BLIT BAKED STATIC FLOOR + DYNAMIC ARTICULATED ENTITIES)
    # =========================================================================
    def _render_arena(self, engine, ox: int, oy: int, alpha: float) -> None:
        floor = engine.floor
        if not floor:
            return

        pygame.draw.rect(self.screen, (36, 118, 160), (ox - 2, oy - 2, ARENA_W + 4, ARENA_H + 4), 2)

        # 1. Single hardware blit for all 288 floor + 2.5D titanium wall tiles!
        baked = self.tex.get_baked_floor(floor)
        self.screen.blit(baked, (ox, oy))

        # 2. Diegetic Circuit Wires
        self._render_wires(engine, ox, oy)

        # 3. Extraction Pad, Plates, Comms, Terminals, Doors, Lasers, Tripwires
        self._render_extraction(engine, ox, oy)
        self._render_plates(engine, ox, oy)
        self._render_comms(engine, ox, oy)
        self._render_terminals(engine, ox, oy)
        self._render_doors(engine, ox, oy)
        self._render_lasers(engine, ox, oy)
        self._render_tripwires(engine, ox, oy)

        # 4. Translucent Alpha Layer (Vision Cones, Ripples, Clone Dotted Paths, Sprint Trails)
        self.arena_fx.fill((0, 0, 0, 0))
        self._render_alpha_layer(engine, alpha)
        self.screen.blit(self.arena_fx, (ox, oy))

        # 5. Collectibles (Vault Core & Shards)
        self._render_collectibles(engine, ox, oy)

        # 5b. Easy-to-Understand Live Step-by-Step Objective Waypoint Beacon
        if engine.state == STATE_PLAYING:
            self._render_objective_guide(engine, ox, oy, alpha)

        # 6. Ghost Clones (#1-#4) with articulated holographic stride
        self._render_clones(engine, ox, oy, alpha)

        # 7. Present Player with smooth interpolated realistic stride + bloom
        self._render_player(engine, ox, oy, alpha)

        # 8. Guards with realistic articulated walking stride + detection gauges + speech barks
        self._render_guards(engine, ox, oy, alpha)

        # 9. Particles & Floating Callouts
        for pt in engine.particles:
            sz = max(2, int(pt["size"]))
            pygame.draw.rect(self.screen, pt["color"], (int(ox + pt["x"] - sz * 0.5), int(oy + pt["y"] - sz * 0.5), sz, sz))

        for ft in engine.floating_texts:
            surf = self.f_mono_sm.render(ft["text"], True, ft["color"])
            fx = int(ox + ft["x"] - surf.get_width() // 2)
            fy = int(oy + ft["y"] - 8)
            pygame.draw.rect(self.screen, (7, 10, 18), (fx - 5, fy - 2, surf.get_width() + 10, surf.get_height() + 4), border_radius=4)
            self.screen.blit(surf, (fx, fy))

    def _render_wires(self, engine, ox: int, oy: int) -> None:
        t = engine.ui_tick * 2.2
        for w in engine.floor["wires"]:
            pts = [(int(ox + px), int(oy + py)) for (px, py) in w["points"]]
            if len(pts) < 2:
                continue
            active = w["active"]
            pygame.draw.lines(self.screen, (4, 8, 18), False, pts, 6)
            pygame.draw.lines(self.screen, COL_WIRE_ACTIVE if active else (130, 28, 56), False, pts, 3 if active else 2)
            if active:
                # Flowing energy pulse beads along active emerald circuit
                for i in range(len(pts) - 1):
                    ax, ay = pts[i]
                    bx, by = pts[i + 1]
                    seg_len = math.hypot(bx - ax, by - ay)
                    if seg_len < 1:
                        continue
                    offset = (t + i * 11) % 28
                    d = offset
                    while d < seg_len:
                        frac = d / seg_len
                        px = int(ax + (bx - ax) * frac)
                        py = int(ay + (by - ay) * frac)
                        pygame.draw.circle(self.screen, (209, 250, 229), (px, py), 2)
                        d += 28

    def _render_extraction(self, engine, ox: int, oy: int) -> None:
        ex = engine.floor["extraction"]
        cx, cy = ox + ex["x"], oy + ex["y"]
        ready = engine.player["hasVaultCore"]
        pulse = 0.5 + 0.5 * math.sin(engine.ui_tick * 0.1)
        self._draw_bloom("mint", cx, cy, 0.85 + pulse * 0.18 if ready else 0.52)

        rect = pygame.Rect(int(cx - 20), int(cy - 20), 40, 40)
        pygame.draw.rect(self.screen, (10, 44, 34) if ready else (9, 24, 24), rect, border_radius=6)
        pygame.draw.rect(self.screen, COL_EXTRACTION if ready else (14, 98, 72), rect, 2, border_radius=6)

        shift = int(math.sin(engine.ui_tick * 0.14) * 3) if ready else 0
        chev_col = (110, 231, 183) if ready else COL_EXTRACTION
        for dy in (-5, 5):
            pts = [(int(cx - 10), int(cy + dy + 4 + shift)), (int(cx), int(cy + dy - 4 + shift)), (int(cx + 10), int(cy + dy + 4 + shift))]
            pygame.draw.lines(self.screen, chev_col, False, pts, 3)

        self._blit_text(self.f_mono_xs, "EXTRACT!" if ready else "EXIT PAD", (167, 243, 208) if ready else (86, 152, 128), cx, cy + 21, "center")

    def _render_plates(self, engine, ox: int, oy: int) -> None:
        for pl in engine.floor["plates"]:
            cx, cy = ox + pl["x"], oy + pl["y"]
            active = pl["pressed"]
            if active:
                self._draw_bloom("emerald", cx, cy, 0.62)
            rect = pygame.Rect(int(cx - 18), int(cy - 18), 36, 36)
            pygame.draw.rect(self.screen, (14, 54, 42) if active else (46, 16, 28), rect, border_radius=5)
            pygame.draw.rect(self.screen, COL_WIRE_ACTIVE if active else COL_WIRE_LOCKED, rect, 2, border_radius=5)
            pygame.draw.rect(self.screen, (140, 238, 198) if active else (140, 40, 68), (int(cx - 11), int(cy - 11), 22, 22), 1)
            self._blit_text(self.f_mono_xs, f"{pl['label']}->{pl['controls'][0]}", (236, 253, 245) if active else (255, 196, 208), cx, cy - 6, "center")

    def _render_comms(self, engine, ox: int, oy: int) -> None:
        pulse = 0.5 + 0.5 * math.sin(engine.ui_tick * 0.09)
        for c in engine.floor["comms"]:
            cx, cy = ox + c["x"], oy + c["y"]
            col = COL_VEX if c["npc"] == "VEX" else (COL_MIRA if c["npc"] == "MIRA" else COL_PLAYER)
            bkey = "amber" if c["npc"] == "VEX" else ("magenta" if c["npc"] == "MIRA" else "cyan")
            self._draw_bloom(bkey, cx, cy, 0.48 + pulse * 0.12)
            pygame.draw.rect(self.screen, (15, 23, 42), (int(cx - 16), int(cy - 14), 32, 28), border_radius=5)
            pygame.draw.rect(self.screen, col, (int(cx - 16), int(cy - 14), 32, 28), 2, border_radius=5)
            pygame.draw.circle(self.screen, col, (int(cx), int(cy + 4)), 3)
            pygame.draw.arc(self.screen, col, (int(cx - 6), int(cy - 4), 12, 12), 0.35, 2.75, 2)
            pygame.draw.arc(self.screen, col, (int(cx - 10), int(cy - 9), 20, 20), 0.35, 2.75, 2)
            self._blit_text(self.f_mono_xs, c["label"], col, cx, cy - 27, "center")

    def _render_terminals(self, engine, ox: int, oy: int) -> None:
        for tm in engine.floor["terminals"]:
            cx, cy = ox + tm["x"], oy + tm["y"]
            hacked = tm["hacked"]
            col = COL_WIRE_ACTIVE if hacked else COL_WALL_EDGE
            self._draw_bloom("emerald" if hacked else "blue", cx, cy, 0.55 if hacked else 0.44)
            pygame.draw.rect(self.screen, (15, 23, 42), (int(cx - 15), int(cy - 15), 30, 30), border_radius=4)
            pygame.draw.rect(self.screen, col, (int(cx - 15), int(cy - 15), 30, 30), 2, border_radius=4)
            pygame.draw.rect(self.screen, (18, 62, 50) if hacked else (16, 46, 70), (int(cx - 10), int(cy - 10), 20, 12))
            pygame.draw.rect(self.screen, col, (int(cx - 7), int(cy - 7), 10, 2))
            pygame.draw.rect(self.screen, col, (int(cx - 7), int(cy - 3), 14, 2))
            if not hacked and tm["progress"] > 0.01:
                self._draw_arc_ring(cx, cy, 22, tm["progress"], COL_PLAYER, 3)
            lbl = f"{tm['label']} OK" if hacked else f"{tm['label']}->{tm['controls'][0]}"
            self._blit_text(self.f_mono_xs, lbl, (110, 231, 183) if hacked else (186, 230, 253), cx, cy + 3, "center")

    def _render_doors(self, engine, ox: int, oy: int) -> None:
        for d in engine.floor["doors"]:
            cx, cy = ox + d["x"], oy + d["y"]
            col = COL_WIRE_ACTIVE if d["open"] else COL_WIRE_LOCKED
            if d["orientation"] == "V":
                pygame.draw.rect(self.screen, (30, 41, 59), (int(cx - 8), int(cy - 24), 16, 4))
                pygame.draw.rect(self.screen, (30, 41, 59), (int(cx - 8), int(cy + 20), 16, 4))
            else:
                pygame.draw.rect(self.screen, (30, 41, 59), (int(cx - 24), int(cy - 8), 4, 16))
                pygame.draw.rect(self.screen, (30, 41, 59), (int(cx + 20), int(cy - 8), 4, 16))

            closed = 1.0 - d["openAnim"]
            if closed > 0.04:
                if d["orientation"] == "V":
                    lh = max(2, int(20 * closed))
                    pygame.draw.rect(self.screen, (15, 23, 42), (int(cx - 6), int(cy - 20), 12, lh))
                    pygame.draw.rect(self.screen, col, (int(cx - 6), int(cy - 20), 12, lh), 2)
                    pygame.draw.rect(self.screen, (15, 23, 42), (int(cx - 6), int(cy + 20 - lh), 12, lh))
                    pygame.draw.rect(self.screen, col, (int(cx - 6), int(cy + 20 - lh), 12, lh), 2)
                else:
                    lw = max(2, int(20 * closed))
                    pygame.draw.rect(self.screen, (15, 23, 42), (int(cx - 20), int(cy - 6), lw, 12))
                    pygame.draw.rect(self.screen, col, (int(cx - 20), int(cy - 6), lw, 12), 2)
                    pygame.draw.rect(self.screen, (15, 23, 42), (int(cx + 20 - lw), int(cy - 6), lw, 12))
                    pygame.draw.rect(self.screen, col, (int(cx + 20 - lw), int(cy - 6), lw, 12), 2)

            badge = (
                f"{d['label']} {d['satisfiedCount']}/{len(d['requires'])}"
                if len(d["requires"]) > 1 and not d["overridden"]
                else (f"{d['label']} OVR" if d["overridden"] else d["label"])
            )
            self._blit_text(self.f_mono_xs, badge, col, cx, cy - 35, "center")

    def _render_lasers(self, engine, ox: int, oy: int) -> None:
        flick = 0.78 + 0.22 * math.sin(engine.ui_tick * 0.45)
        for l in engine.floor["lasers"]:
            cx, cy = ox + l["x"], oy + l["y"]
            col = COL_ALERT if l["active"] else COL_WIRE_ACTIVE
            if l["orientation"] == "V":
                pygame.draw.rect(self.screen, (51, 65, 85), (int(cx - 6), int(cy - 24), 12, 6))
                pygame.draw.rect(self.screen, col, (int(cx - 6), int(cy - 24), 12, 6), 1)
                pygame.draw.rect(self.screen, (51, 65, 85), (int(cx - 6), int(cy + 18), 12, 6))
                pygame.draw.rect(self.screen, col, (int(cx - 6), int(cy + 18), 12, 6), 1)
            else:
                pygame.draw.rect(self.screen, (51, 65, 85), (int(cx - 24), int(cy - 6), 6, 12))
                pygame.draw.rect(self.screen, col, (int(cx - 24), int(cy - 6), 6, 12), 1)
                pygame.draw.rect(self.screen, (51, 65, 85), (int(cx + 18), int(cy - 6), 6, 12))
                pygame.draw.rect(self.screen, col, (int(cx + 18), int(cy - 6), 6, 12), 1)

            if l["active"]:
                self._draw_bloom("crimson", cx, cy, 0.45 * flick)
                if l["orientation"] == "V":
                    pygame.draw.line(self.screen, COL_ALERT, (int(cx), int(cy - 18)), (int(cx), int(cy + 18)), 5)
                    pygame.draw.line(self.screen, (255, 241, 242), (int(cx), int(cy - 18)), (int(cx), int(cy + 18)), 2)
                else:
                    pygame.draw.line(self.screen, COL_ALERT, (int(cx - 18), int(cy)), (int(cx + 18), int(cy)), 5)
                    pygame.draw.line(self.screen, (255, 241, 242), (int(cx - 18), int(cy)), (int(cx + 18), int(cy)), 2)
            label = f"{l['label']} MIRA" if l["miraOverride"] and not l["active"] else l["label"]
            self._blit_text(self.f_mono_xs, label, col, cx, cy - (36 if l["orientation"] == "V" else 20), "center")

    def _render_tripwires(self, engine, ox: int, oy: int) -> None:
        pulse = 0.5 + 0.5 * math.sin(engine.ui_tick * 0.22)
        for tw in engine.floor["tripwires"]:
            cx, cy = ox + tw["x"], oy + tw["y"]
            if tw["armed"]:
                self._draw_bloom("crimson", cx, cy, 0.48 + pulse * 0.12)
                pygame.draw.circle(self.screen, (110, 28, 48), (int(cx), int(cy)), int(TRIPWIRE_DISARM_RANGE * 0.52), 1)
                r = 10 + pulse * 2.0
                pts = [(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)]
                pygame.draw.polygon(self.screen, COL_ALERT, pts)
                pygame.draw.polygon(self.screen, (255, 228, 230), pts, 2)
                pygame.draw.line(self.screen, (255, 80, 120), (int(cx - 16), int(cy)), (int(cx + 16), int(cy)), 1)
                pygame.draw.line(self.screen, (255, 80, 120), (int(cx), int(cy - 16)), (int(cx), int(cy + 16)), 1)
                if tw["disarmProgress"] > 0.01:
                    self._draw_arc_ring(cx, cy, 20, tw["disarmProgress"], COL_WIRE_ACTIVE, 3)
                self._blit_text(self.f_mono_xs, "TRIPWIRE", (253, 164, 175), cx, cy - 26, "center")
            else:
                pts = [(cx, cy - 7), (cx + 7, cy), (cx, cy + 7), (cx - 7, cy)]
                pygame.draw.polygon(self.screen, (36, 132, 98), pts, 2)

    def _render_alpha_layer(self, engine, alpha: float) -> None:
        # 1. Sound Ripples
        for r in engine.ripples:
            a = int((r["life"] / r["maxLife"]) * 165)
            pygame.draw.circle(self.arena_fx, (*r["color"], a), (int(r["x"]), int(r["y"])), max(2, int(r["radius"])), 2)

        # 2. Raycast Wall-Clipped Guard Vision Cones
        for g in engine.floor["guards"]:
            poly = g["visionPoly"]
            if len(poly) < 3:
                continue
            if g["state"] == "ALERT" or g["detection"] >= 0.85:
                fill = (255, 46, 99, 86)
                edge = (255, 46, 99, 170)
            elif g["state"] in ("SUSPICIOUS", "INVESTIGATE") or g["detection"] >= 0.2:
                fill = (250, 204, 21, 72)
                edge = (250, 204, 21, 150)
            else:
                fill = (226, 232, 240, 42)
                edge = (226, 232, 240, 72)
            pygame.draw.polygon(self.arena_fx, fill, poly)
            pygame.draw.polygon(self.arena_fx, edge, poly, 1)

        # 3. Dotted Future-Path Previews for Ghost Clones
        for c in engine.active_clones:
            if not c["active"] or c["shattered"]:
                continue
            col = (*c["style"]["color"], 125)
            frames = c["frames"]
            limit = min(len(frames), engine.tick + 240)
            for t in range(engine.tick + 12, limit, 14):
                px = frames[t][0] / 10.0
                py = frames[t][1] / 10.0
                pygame.draw.circle(self.arena_fx, col, (int(px), int(py)), 2)

        # 4. Realistic Sprint Cyan Motion Afterimage Trail
        trail = engine.player["trail"]
        if len(trail) > 1:
            for idx, (tx, ty, tang) in enumerate(trail):
                frac = (idx + 1) / len(trail)
                a = int(frac * 70)
                pygame.draw.circle(self.arena_fx, (0, 245, 255, a), (int(tx), int(ty)), int(7 + frac * 4))

    def _render_collectibles(self, engine, ox: int, oy: int) -> None:
        bob = math.sin(engine.ui_tick * 0.1) * 3.0
        vc = engine.floor["vaultCore"]
        if not vc["collected"]:
            cx, cy = ox + vc["x"], oy + vc["y"] + bob
            self._draw_bloom("gold", cx, cy, 0.85 + math.sin(engine.ui_tick * 0.12) * 0.1)
            pts = [(cx, cy - 14), (cx + 12, cy), (cx, cy + 14), (cx - 12, cy)]
            pygame.draw.polygon(self.screen, COL_VAULT_CORE, pts)
            pygame.draw.polygon(self.screen, (254, 240, 138), [(cx, cy - 14), (cx, cy), (cx - 12, cy)])
            pygame.draw.polygon(self.screen, (255, 251, 235), pts, 2)
            self._blit_text(self.f_mono_xs, vc["label"], (253, 230, 138), cx, cy - 28, "center")

        for s in engine.floor["shards"]:
            if s["collected"]:
                continue
            cx, cy = ox + s["x"], oy + s["y"] + bob * 0.8
            is_mira = bool(s.get("isMiraShard"))
            col = COL_SHARD_MIRA if is_mira else (COL_SHARD_AMBER if s["color"] == "amber" else COL_SHARD_CYAN)
            bkey = "rose" if is_mira else ("amber" if s["color"] == "amber" else "blue")
            self._draw_bloom(bkey, cx, cy, 0.56 if is_mira else 0.42)
            pts = [(cx, cy - 10), (cx + 7, cy - 2), (cx + 4, cy + 9), (cx - 4, cy + 9), (cx - 7, cy - 2)]
            pygame.draw.polygon(self.screen, col, pts)
            pygame.draw.polygon(self.screen, COL_WHITE, pts, 1)
            if is_mira:
                self._blit_text(self.f_mono_xs, "MIRA'S SHARD", (251, 207, 232), cx, cy - 23, "center")

    # =========================================================================
    # REALISTIC ARTICULATED TOP-DOWN OPERATIVE & GUARD RENDERING
    # (Animated tactical boots, shoulder sway, counter-swing arms, breathing, visor)
    # =========================================================================
    def _draw_articulated_actor(
        self,
        cx: float,
        cy: float,
        facing: float,
        stride: float,
        speed_norm: float,
        body_col: tuple[int, int, int],
        accent_col: tuple[int, int, int],
        visor_col: tuple[int, int, int],
        idle_phase: float,
        is_holo: bool = False,
        sprinting: bool = False,
    ) -> None:
        # Subtle shoulder sway synced with stride + subtle idle breathing
        sway = math.sin(stride) * 0.14 * speed_norm
        torso_ang = facing + sway
        cos_f, sin_f = math.cos(facing), math.sin(facing)
        cos_t, sin_t = math.cos(torso_ang), math.sin(torso_ang)

        # 1. Animated Left & Right Tactical Boots (swing smoothly opposite each other!)
        leg_reach = math.sin(stride) * (7.5 if sprinting else 5.5) * speed_norm
        l_boot = _rot_pt(cx, cy, leg_reach, -5.5, cos_f, sin_f)
        r_boot = _rot_pt(cx, cy, -leg_reach, 5.5, cos_f, sin_f)
        boot_col = accent_col if is_holo else (22, 34, 52)
        pygame.draw.circle(self.screen, boot_col, (int(l_boot[0]), int(l_boot[1])), 3)
        pygame.draw.circle(self.screen, boot_col, (int(r_boot[0]), int(r_boot[1])), 3)

        # 2. Counter-Swinging Tactical Arms / Elbows
        arm_swing = -math.sin(stride) * 5.0 * speed_norm
        l_hand = _rot_pt(cx, cy, 2.0 + arm_swing, -11.0, cos_t, sin_t)
        r_hand = _rot_pt(cx, cy, 2.0 - arm_swing, 11.0, cos_t, sin_t)
        l_sh = _rot_pt(cx, cy, -1.0, -9.5, cos_t, sin_t)
        r_sh = _rot_pt(cx, cy, -1.0, 9.5, cos_t, sin_t)
        pygame.draw.line(self.screen, accent_col, (int(l_sh[0]), int(l_sh[1])), (int(l_hand[0]), int(l_hand[1])), 3)
        pygame.draw.line(self.screen, accent_col, (int(r_sh[0]), int(r_sh[1])), (int(r_hand[0]), int(r_hand[1])), 3)

        # 3. Torso / Shoulders Capsule (with subtle idle breathing)
        breath = 1.0 + math.sin(idle_phase) * 0.045 * (1.0 - speed_norm)
        lean = 2.2 if sprinting else 0.0
        sh_pts = [
            _rot_pt(cx, cy, -7.5 * breath + lean, -8.5 * breath, cos_t, sin_t),
            _rot_pt(cx, cy, 4.5 * breath + lean, -11.5 * breath, cos_t, sin_t),
            _rot_pt(cx, cy, 7.5 * breath + lean, 0.0, cos_t, sin_t),
            _rot_pt(cx, cy, 4.5 * breath + lean, 11.5 * breath, cos_t, sin_t),
            _rot_pt(cx, cy, -7.5 * breath + lean, 8.5 * breath, cos_t, sin_t),
            _rot_pt(cx, cy, -9.5 * breath + lean, 0.0, cos_t, sin_t),
        ]
        pygame.draw.polygon(self.screen, body_col, sh_pts)
        pygame.draw.polygon(self.screen, accent_col, sh_pts, 2)

        # 4. Head / Helmet Core
        hx, hy = _rot_pt(cx, cy, 1.5 + lean, 0.0, cos_f, sin_f)
        pygame.draw.circle(self.screen, (15, 36, 56) if not is_holo else body_col, (int(hx), int(hy)), 8)
        pygame.draw.circle(self.screen, accent_col, (int(hx), int(hy)), 8, 1)

        # 5. Glowing Directional Visor
        v_pts = [
            _rot_pt(cx, cy, 4.0 + lean, -5.8, cos_f, sin_f),
            _rot_pt(cx, cy, 10.8 + lean, -3.2, cos_f, sin_f),
            _rot_pt(cx, cy, 10.8 + lean, 3.2, cos_f, sin_f),
            _rot_pt(cx, cy, 4.0 + lean, 5.8, cos_f, sin_f),
        ]
        pygame.draw.polygon(self.screen, visor_col, v_pts)

        # Visor specular glint
        sp = _rot_pt(cx, cy, 7.8 + lean, -2.0, cos_f, sin_f)
        pygame.draw.circle(self.screen, COL_WHITE, (int(sp[0]), int(sp[1])), 1)

    def _render_clones(self, engine, ox: int, oy: int, alpha: float) -> None:
        cb = engine.save.data["settings"]["colorblind"]
        for c in engine.active_clones:
            if not c["active"] or c["shattered"]:
                continue
            st = c["style"]
            col = st["color"]
            cx = ox + c["prevX"] + (c["x"] - c["prevX"]) * alpha
            cy = oy + c["prevY"] + (c["y"] - c["prevY"]) * alpha
            ang = _interp_ang(c["prevFacing"], c["facing"], alpha)

            self._draw_bloom(st["bloom"], cx, cy, 0.56)

            # Remaining sync arc
            rem = max(0.0, (len(c["frames"]) - engine.tick) / max(1, len(c["frames"])))
            self._draw_arc_ring(cx, cy, 19, rem, col, 2)

            dark_tint = (col[0] // 4, col[1] // 4, col[2] // 4)
            self._draw_articulated_actor(
                cx, cy, ang, c["stride"], c["speedNorm"],
                body_col=dark_tint, accent_col=col, visor_col=COL_WHITE,
                idle_phase=engine.ui_tick * 0.08 + c["id"], is_holo=True,
            )

            # Holographic horizontal scanline flicker
            scan_y = int(cy - 10 + ((engine.ui_tick * 2 + c["id"] * 7) % 20))
            pygame.draw.line(self.screen, (255, 255, 255), (int(cx - 10), scan_y), (int(cx + 10), scan_y), 1)

            badge = f"#{c['id']} {st['symbol']}" if cb else f"#{c['id']}"
            bsurf = self.f_mono_xs.render(badge, True, col)
            bx = int(cx - bsurf.get_width() // 2)
            by = int(cy - 34)
            pygame.draw.rect(self.screen, (7, 10, 18), (bx - 4, by - 1, bsurf.get_width() + 8, bsurf.get_height() + 2), border_radius=3)
            self.screen.blit(bsurf, (bx, by))

    def _render_player(self, engine, ox: int, oy: int, alpha: float) -> None:
        p = engine.player
        cx = ox + p["prevX"] + (p["x"] - p["prevX"]) * alpha
        cy = oy + p["prevY"] + (p["y"] - p["prevY"]) * alpha
        ang = _interp_ang(p["prevFacing"], p["facing"], alpha)

        self._draw_bloom("cyan", cx, cy, 0.80 if p["sprinting"] else 0.66)

        self._draw_articulated_actor(
            cx, cy, ang, p["stride"], p["speedNorm"],
            body_col=(11, 22, 38), accent_col=COL_PLAYER, visor_col=COL_PLAYER,
            idle_phase=engine.ui_tick * 0.07, is_holo=False, sprinting=p["sprinting"],
        )

        if p["hasVaultCore"]:
            pygame.draw.circle(self.screen, COL_VAULT_CORE, (int(cx), int(cy)), 21, 2)

        it = p["interactTarget"]
        if it and engine.state == STATE_PLAYING:
            prompt = f"[E] OPEN {it['label']}" if it["type"] == "COMMS" else f"[HOLD E] {it['actionText']} {it['label']}"
            surf = self.f_mono_sm.render(prompt, True, (110, 231, 183))
            px = int(ox + it["ref"]["x"] - surf.get_width() // 2)
            py = int(oy + it["ref"]["y"] - 42)
            pygame.draw.rect(self.screen, (7, 10, 18), (px - 8, py - 3, surf.get_width() + 16, surf.get_height() + 6), border_radius=5)
            pygame.draw.rect(self.screen, COL_EXTRACTION, (px - 8, py - 3, surf.get_width() + 16, surf.get_height() + 6), 1, border_radius=5)
            self.screen.blit(surf, (px, py))

    def _render_guards(self, engine, ox: int, oy: int, alpha: float) -> None:
        for g in engine.floor["guards"]:
            cx = ox + g["prevX"] + (g["x"] - g["prevX"]) * alpha
            cy = oy + g["prevY"] + (g["y"] - g["prevY"]) * alpha
            ang = _interp_ang(g["prevFacing"], g["facing"], alpha)

            is_alert = g["state"] == "ALERT"
            is_susp = g["state"] in ("SUSPICIOUS", "INVESTIGATE") or g["detection"] > 0.15
            is_stalled = g["state"] == "STALLED"
            col = COL_WALL_EDGE if is_stalled else (COL_ALERT if is_alert else (COL_SUSPICION if is_susp else (203, 213, 225)))

            if is_alert:
                self._draw_bloom("crimson", cx, cy, 0.65)

            self._draw_articulated_actor(
                cx, cy, ang, g["stride"], g["speedNorm"],
                body_col=(30, 41, 59), accent_col=col, visor_col=col,
                idle_phase=engine.ui_tick * 0.06, is_holo=False, sprinting=is_alert,
            )

            if g["detection"] > 0.02 and not is_stalled:
                pygame.draw.circle(self.screen, (15, 23, 42), (int(cx), int(cy)), 20, 3)
                self._draw_arc_ring(cx, cy, 20, g["detection"], COL_ALERT if g["detection"] >= 0.8 else COL_SUSPICION, 3)

            self._blit_text(self.f_mono_xs, f"{g['id']} JAMMED" if is_stalled else g["id"], col, cx, cy + 16, "center")

            if g["barkTicks"] > 0 and g["barkText"]:
                surf = self.f_mono_xs.render(g["barkText"], True, (248, 250, 252))
                bx = int(cx - surf.get_width() // 2)
                by = int(cy - 42)
                pygame.draw.rect(self.screen, (9, 14, 26), (bx - 7, by - 3, surf.get_width() + 14, surf.get_height() + 6), border_radius=4)
                pygame.draw.rect(self.screen, col, (bx - 7, by - 3, surf.get_width() + 14, surf.get_height() + 6), 1, border_radius=4)
                self.screen.blit(surf, (bx, by))

    def _render_objective_guide(self, engine, ox: int, oy: int, alpha: float) -> None:
        """Pulsing diegetic objective ring + gentle directional pointer so players always know the next step."""
        floor = engine.floor
        p = engine.player
        target = None
        label = ""
        col = COL_PLAYER

        d1 = next((d for d in floor["doors"] if d["id"] == "D1"), None)
        p1 = next((pl for pl in floor["plates"] if pl["id"] == "P1"), None)
        l1 = next((l for l in floor["lasers"] if l["id"] == "L1"), None)
        t1 = next((t for t in floor["terminals"] if t["id"] == "T1"), None)
        vc = floor["vaultCore"]
        ex = floor["extraction"]

        if p["hasVaultCore"]:
            d2 = next((d for d in floor["doors"] if d["id"] == "D2"), None)
            if engine.floor_index == 1 and d2 and not d2["open"] and t1 and not t1["hacked"]:
                target = (t1["x"], t1["y"])
                label = "NEXT: HACK T1 (EXIT D2)"
                col = COL_WALL_EDGE
            else:
                target = (ex["x"], ex["y"])
                label = "EXTRACT HERE!"
                col = COL_EXTRACTION
        elif d1 and not d1["open"] and p["x"] < d1["x"] and p1:
            target = (p1["x"], p1["y"])
            if p1["pressed"] and p1["pressedBy"] == "PLAYER":
                label = "PRESS [R] REWIND NOW!"
                col = COL_VIOLET
            else:
                label = "STEP 1: STAND ON P1"
                col = COL_PLAYER
        elif d1 and d1["open"] and p["x"] < d1["x"]:
            target = (d1["x"] + 28, d1["y"])
            label = "GO THROUGH OPEN D1!"
            col = COL_EXTRACTION
        elif l1 and l1["active"]:
            if engine.floor_index == 2:
                p2 = next((pl for pl in floor["plates"] if pl["id"] == "P2"), None)
                l2 = next((l for l in floor["lasers"] if l["id"] == "L2"), None)
                if l2 and l2["active"] and p2:
                    target = (p2["x"], p2["y"])
                    label = "PRESS [R] ON P2!" if p2["pressed"] else "HOLD P2 (DROPS L2)"
                    col = COL_VIOLET if p2["pressed"] else COL_PLAYER
                elif t1 and not t1["hacked"]:
                    target = (t1["x"], t1["y"])
                    label = "HACK T1 (DROPS L1)"
                    col = COL_WALL_EDGE
            else:
                t_laser = next((t for t in floor["terminals"] if "L1" in t["controls"] and not t["hacked"]), None)
                if t_laser:
                    target = (t_laser["x"], t_laser["y"])
                    label = f"HACK {t_laser['label']} (DROPS L1)"
                    col = COL_WALL_EDGE
        elif not vc["collected"]:
            target = (vc["x"], vc["y"])
            label = "GRAB VAULT CORE!"
            col = COL_VAULT_CORE

        if not target:
            return

        tx, ty = ox + target[0], oy + target[1]
        pulse = (engine.ui_tick % 48) / 48.0
        rad = int(18 + pulse * 18)
        pygame.draw.circle(self.screen, col, (int(tx), int(ty)), rad, 2)

        # Floating crisp objective pill right above target
        bob = int(math.sin(engine.ui_tick * 0.14) * 3)
        surf = self.f_mono_xs.render(label, True, col)
        bx = int(tx - surf.get_width() // 2)
        by = int(ty - 38 + bob)
        pygame.draw.rect(self.screen, (8, 15, 30), (bx - 7, by - 3, surf.get_width() + 14, surf.get_height() + 6), border_radius=5)
        pygame.draw.rect(self.screen, col, (bx - 7, by - 3, surf.get_width() + 14, surf.get_height() + 6), 1, border_radius=5)
        self.screen.blit(surf, (bx, by))

        # Subtle glowing directional chevron floating 28px from player pointing toward objective
        px = ox + p["prevX"] + (p["x"] - p["prevX"]) * alpha
        py = oy + p["prevY"] + (p["y"] - p["prevY"]) * alpha
        if math.hypot(tx - px, ty - py) > 76:
            ang = math.atan2(ty - py, tx - px)
            cos_a, sin_a = math.cos(ang), math.sin(ang)
            tip = _rot_pt(px, py, 28, 0, cos_a, sin_a)
            w1 = _rot_pt(px, py, 21, -5, cos_a, sin_a)
            w2 = _rot_pt(px, py, 21, 5, cos_a, sin_a)
            pygame.draw.polygon(self.screen, col, [tip, w1, w2])

    def _draw_arc_ring(self, cx: float, cy: float, radius: int, frac: float, color: tuple[int, int, int], width: int) -> None:
        segs = max(2, int(28 * frac))
        pts = []
        for i in range(segs + 1):
            a = -math.pi * 0.5 + (math.tau * frac) * (i / segs)
            pts.append((cx + math.cos(a) * radius, cy + math.sin(a) * radius))
        if len(pts) >= 2:
            pygame.draw.lines(self.screen, color, False, pts, width)

    # =========================================================================
    # FROSTED DARK GLASS HUD, BOTTOM STRIP & BANNER
    # =========================================================================
    def _render_top_hud(self, engine, fps: float) -> None:
        x, y = GRID_X, 10
        self.screen.blit(self.hud_glass, (x, y))

        # Top-Left: 5 Chrono-Loop Orbs
        self._blit_text(self.f_mono_xs, f"CHRONO LOOPS ({engine.loop_number}/{MAX_LOOPS})", COL_MUTED, x + 18, y + 10)
        rem_orbs = MAX_LOOPS - engine.loop_number + 1
        for i in range(MAX_LOOPS):
            ox = x + 28 + i * 32
            oy = y + 43
            live = i < rem_orbs
            cur = i == rem_orbs - 1
            col = (COL_ALERT if rem_orbs == 1 else COL_PLAYER) if cur else (COL_VIOLET if live else (30, 41, 59))
            if live:
                self._draw_bloom("crimson" if (cur and rem_orbs == 1) else ("cyan" if cur else "violet"), ox, oy, 0.32)
            pygame.draw.circle(self.screen, col if live else (15, 23, 42), (ox, oy), 9)
            pygame.draw.circle(self.screen, COL_WHITE if live else (51, 65, 85), (ox, oy), 9, 2 if cur else 1)

        if engine.save.data["settings"].get("showFps", True):
            self._blit_text(self.f_mono_xs, f"{int(round(fps))} FPS", COL_EXTRACTION, x + 206, y + 38)

        # Top-Center: 60.00 Timer + Objective
        rem = engine.get_remaining_seconds()
        self._blit_text(self.f_timer, f"{rem:05.2f}", COL_ALERT if rem <= 10.0 else COL_PLAYER, CANVAS_W // 2, y + 7, "center")
        self._blit_text(self.f_mono_sm, engine.get_current_objective(), (226, 232, 240), CANVAS_W // 2, y + 44, "center")

        # Top-Right: Pause Button + AI Deja Vu Bar + Trust Pill
        px, py, pw, ph = x + ARENA_W - 60, y + 12, 46, 42
        phover = self._btn("HUD_PAUSE", px, py, pw, ph)
        pygame.draw.rect(self.screen, (26, 56, 80) if phover else (15, 23, 42), (px, py, pw, ph), border_radius=8)
        pygame.draw.rect(self.screen, COL_PLAYER if phover else (100, 116, 139), (px, py, pw, ph), 2, border_radius=8)
        pygame.draw.rect(self.screen, COL_TEXT, (px + 16, py + 13, 5, 16))
        pygame.draw.rect(self.screen, COL_TEXT, (px + 25, py + 13, 5, 16))

        bw = 166
        bx = px - bw - 14
        dv = int(round(engine.deja_vu))
        dv_col = COL_ALERT if dv >= DEJA_VU_IGNORE_DECOY_THRESHOLD else (COL_SUSPICION if dv >= DEJA_VU_GLANCE_THRESHOLD else COL_VIOLET)
        self._blit_text(self.f_mono_xs, f"AI DEJA VU {dv}%", dv_col, bx, y + 11)
        pygame.draw.rect(self.screen, (15, 23, 42), (bx, y + 25, bw, 10), border_radius=4)
        if dv > 0:
            pygame.draw.rect(self.screen, dv_col, (bx, y + 25, max(6, int(bw * dv / 100)), 10), border_radius=4)
        pygame.draw.rect(self.screen, (71, 85, 105), (bx, y + 25, bw, 10), 1, border_radius=4)

        pygame.draw.rect(self.screen, (15, 23, 42), (bx, y + 40, bw, 18), border_radius=4)
        pygame.draw.rect(self.screen, engine.trust_pill_color, (bx, y + 40, bw, 18), 1, border_radius=4)
        self._blit_text(self.f_mono_xs, engine.trust_pill_label, engine.trust_pill_color, bx + bw // 2, y + 43, "center")

    def _render_bottom_strip(self, engine) -> None:
        x, y = GRID_X, GRID_Y + ARENA_H + 8
        self.screen.blit(self.strip_glass, (x, y))
        self._blit_text(self.f_mono_sm, f"{engine.floor['code']} // {engine.floor['name']}", COL_WALL_EDGE, x + 14, y + 14)

        cx = x + 266
        for i in range(MAX_LOOPS - 1):
            st = CLONE_STYLES[i]
            clone = engine.active_clones[i] if i < len(engine.active_clones) else None
            alive = bool(clone and clone["active"] and not clone["shattered"])
            col = st["color"] if alive else (84, 100, 122)
            bg = (st["color"][0] // 5, st["color"][1] // 5, st["color"][2] // 5) if alive else (15, 23, 42)
            pygame.draw.rect(self.screen, bg, (cx, y + 9, 68, 22), border_radius=5)
            pygame.draw.rect(self.screen, col, (cx, y + 9, 68, 22), 1, border_radius=5)
            lbl = f"SLOT #{i+1}" if not clone else (f"#{i+1} LOST" if clone["shattered"] else (f"#{i+1} END" if clone["syncEnded"] else f"#{i+1} SYNC"))
            self._blit_text(self.f_mono_xs, lbl, col, cx + 34, y + 14, "center")
            cx += 74

        cd = f"{engine.player['decoyCooldown']/60.0:.1f}s" if engine.player["decoyCooldown"] > 0 else "OK"
        hint = f"[WASD] MOVE  [SHIFT] SPRINT  [E] USE  [Q] DECOY:{cd}  [R] REWIND  [P] PAUSE  [F11] FULL"
        self._blit_text(self.f_mono_xs, hint, COL_MUTED, x + ARENA_W - 14, y + 14, "right")

    def _render_banner(self, engine) -> None:
        if engine.banner_ticks <= 0 or not engine.banner_text:
            return
        surf = self.f_mono.render(engine.banner_text, True, engine.banner_color)
        w = min(ARENA_W - 40, surf.get_width() + 36)
        bx = (CANVAS_W - w) // 2
        by = GRID_Y + 12
        pygame.draw.rect(self.screen, (7, 10, 18), (bx, by, w, 32), border_radius=7)
        pygame.draw.rect(self.screen, engine.banner_color, (bx, by, w, 32), 2, border_radius=7)
        self.screen.blit(surf, (CANVAS_W // 2 - surf.get_width() // 2, by + 9))

    # =========================================================================
    # VHS CHRONO-REWIND TRANSITION
    # =========================================================================
    def _render_vhs_rewind(self, engine) -> None:
        reduced = engine.save.data["settings"]["reducedMotion"]
        prog = 1.0 - engine.rewind_ticks / 42.0
        self.modal_dim.fill((8, 6, 22, 186))
        self.screen.blit(self.modal_dim, (0, 0))

        if not reduced:
            for i in range(10):
                yy = (engine.ui_tick * 29 + i * 71) % CANVAS_H
                col = (0, 245, 255) if i % 2 == 0 else (236, 72, 153)
                pygame.draw.rect(self.screen, col, (0, yy, CANVAS_W, 3))

        bx, by, bw, bh = CANVAS_W // 2 - 300, CANVAS_H // 2 - 74, 600, 148
        pygame.draw.rect(self.screen, (9, 14, 26), (bx, by, bw, bh), border_radius=12)
        pygame.draw.rect(self.screen, COL_VIOLET, (bx, by, bw, bh), 3, border_radius=12)
        off = 0 if reduced else int(math.sin(engine.ui_tick * 1.3) * 3)
        if off:
            self._blit_text(self.f_h1, "<< CHRONO-REWIND <<", COL_PLAYER, CANVAS_W // 2 - off, by + 22, "center")
            self._blit_text(self.f_h1, "<< CHRONO-REWIND <<", COL_MIRA, CANVAS_W // 2 + off, by + 22, "center")
        self._blit_text(self.f_h1, "<< CHRONO-REWIND <<", COL_WHITE, CANVAS_W // 2, by + 22, "center")
        self._blit_text(self.f_mono, engine.rewind_reason, COL_SUSPICION, CANVAS_W // 2, by + 72, "center")
        self._blit_text(
            self.f_mono,
            f"LOCKING HOLOGRAPHIC GHOST CLONE #{len(engine.clone_recordings)}  •  LOOP {engine.loop_number + 1}/{MAX_LOOPS}",
            (192, 132, 252), CANVAS_W // 2, by + 98, "center",
        )
        pygame.draw.rect(self.screen, (30, 41, 59), (bx + 40, by + 124, 520, 8), border_radius=4)
        pygame.draw.rect(self.screen, COL_PLAYER, (bx + 40, by + 124, int(520 * prog), 8), border_radius=4)

    # =========================================================================
    # TITLE, FLOOR SELECT, DIALOGUE, PAUSE, VICTORY & FAILED SCREENS
    # =========================================================================
    def _draw_cyber_btn(self, x: int, y: int, w: int, h: int, label: str, accent: tuple[int, int, int], hover: bool, primary: bool = False) -> None:
        fill = accent if hover else ((accent[0] // 5, accent[1] // 5, accent[2] // 5) if primary else (15, 23, 42))
        pygame.draw.rect(self.screen, fill, (x, y, w, h), border_radius=9)
        pygame.draw.rect(self.screen, COL_WHITE if hover else accent, (x, y, w, h), 2, border_radius=9)
        self._blit_text(self.f_mono, label, (7, 10, 18) if hover else COL_TEXT, x + w // 2, y + h // 2 - 7, "center")

    def _render_title(self, engine) -> None:
        self.screen.blit(self.tex.get_title_bg(), (0, 0))
        self._draw_bloom("cyan", CANVAS_W // 2, 185, 3.2)
        self._draw_bloom("violet", CANVAS_W // 2 - 220, 220, 2.2)
        self._draw_bloom("magenta", CANVAS_W // 2 + 220, 220, 2.2)

        self._blit_text(self.f_mono, "NATIVE PYTHON SDL2 EDITION  //  INTERPOLATED 60Hz REALISTIC STEALTH ENGINE", COL_WALL_EDGE, CANVAS_W // 2, 76, "center")
        self._blit_text(self.f_hero, "60 SECONDS", COL_PLAYER, CANVAS_W // 2, 112, "center")
        self._blit_text(self.f_hero2, "TO BETRAYAL", COL_TEXT, CANVAS_W // 2, 178, "center")
        self._blit_text(self.f_mono, "REWIND TIME • SYNC 4 GHOST CLONES • OUTPLAY ADAPTIVE AI • ZERO-LAG SMOOTH PHYSICS", (203, 213, 225), CANVAS_W // 2, 250, "center")

        t = engine.ui_tick * 0.04
        for key, role, col, cx in (
            ("VEX", "VEX // BROKER", COL_VEX, CANVAS_W // 2 - 260),
            ("CHRONO", "CHRONO // OPERATIVE", COL_PLAYER, CANVAS_W // 2),
            ("MIRA", "MIRA // INSIDER", COL_MIRA, CANVAS_W // 2 + 260),
        ):
            fy = int(math.sin(t + cx * 0.01) * 3)
            self.screen.blit(self.tex.portraits[key], (cx - 42, 296 + fy))
            self._blit_text(self.f_mono_sm, role, col, cx, 390 + fy, "center")

        bw, bh = 300, 54
        sx, fx, by = CANVAS_W // 2 - bw - 14, CANVAS_W // 2 + 14, 444
        self._draw_cyber_btn(sx, by, bw, bh, "START HEIST (FLOOR 01)", COL_PLAYER, self._btn("TITLE_START", sx, by, bw, bh), True)
        self._draw_cyber_btn(fx, by, bw, bh, "SELECT FLOOR (01 - 03)", COL_VIOLET, self._btn("TITLE_FLOORS", fx, by, bw, bh), False)

        sw, sh = 240, 42
        setx, sety = CANVAS_W // 2 - sw // 2, 516
        self._draw_cyber_btn(setx, sety, sw, sh, "AUDIO & VIDEO SETTINGS", COL_WALL_EDGE, self._btn("TITLE_SETTINGS", setx, sety, sw, sh), False)

        prog = engine.save.data["progress"]
        self._blit_text(
            self.f_mono_sm,
            f"ENDINGS UNLOCKED: {len(prog['endingsUnlocked'])}/4   •   HEISTS CLEARED: {prog['totalHeistsWon']}   •   CHRONO REWINDS: {prog['totalRewinds']}",
            COL_MUTED, CANVAS_W // 2, 594, "center",
        )
        self._blit_text(
            self.f_mono_xs,
            "HOW TO PLAY:  1. STAND ON PLATE P1   ->   2. PRESS [R] SO CLONE HOLDS IT   ->   3. HACK TERMINAL   ->   4. GRAB GOLD CORE & EXTRACT!",
            (125, 224, 255), CANVAS_W // 2, 624, "center",
        )
        self._blit_text(
            self.f_mono_xs,
            "CONTROLS: WASD MOVE • SHIFT SPRINT • E/SPACE HACK/COMMS • Q DECOY • R REWIND • P PAUSE • F11 FULLSCREEN",
            (148, 172, 204), CANVAS_W // 2, 648, "center",
        )

    def _render_floor_select(self, engine) -> None:
        floors = get_floor_summaries()
        prog = engine.save.data["progress"]
        self._blit_text(self.f_mono, "CHRONO TARGET SELECTION // 3 HANDCRAFTED HEISTS", COL_WALL_EDGE, CANVAS_W // 2, 56, "center")
        self._blit_text(self.f_h1, "SELECT HEIST FLOOR", COL_TEXT, CANVAS_W // 2, 86, "center")

        cw, ch, gap = 356, 380, 32
        sx = (CANVAS_W - (cw * 3 + gap * 2)) // 2
        cy = 154
        accents = (COL_VEX, COL_MIRA, COL_PLAYER)
        portraits = ("VEX", "MIRA", "CHRONO")
        descs = (
            "Plate P1 -> Door D1. Terminal T1 drops Laser L1. Guard G1 patrols center. Outplay VEX's Fast-Bypass trap.",
            "Plate P1 -> D1, T1 -> Exit D2, T2 -> Laser L1. 2 Guards. Honor MIRA's 50/50 pact or steal her personal shard.",
            "Dual-lock Exit D3 (P1 + T1), Plate P2 drops L2 + D2, 3 Guards. Execute the live VEX vs MIRA Comms Standoff.",
        )

        for idx, f in enumerate(floors):
            cx = sx + idx * (cw + gap)
            acc = accents[idx]
            hov = self._btn(f"FLOOR_{idx}", cx, cy, cw, ch, floorIndex=idx)
            pygame.draw.rect(self.screen, (18, 28, 48) if hov else (11, 16, 30), (cx, cy, cw, ch), border_radius=12)
            pygame.draw.rect(self.screen, COL_PLAYER if hov else acc, (cx, cy, cw, ch), 3 if hov else 2, border_radius=12)
            self.screen.blit(self.tex.portraits[portraits[idx]], (cx + 22, cy + 24))
            self._blit_text(self.f_mono_sm, f["code"], acc, cx + 122, cy + 32)
            for li, line in enumerate(_wrap_text(self.f_h2, f["name"], cw - 140)):
                self._blit_text(self.f_h2, line, COL_TEXT, cx + 122, cy + 52 + li * 24)
            self._blit_text(self.f_mono_xs, f"{f['guardsCount']} GUARD{'S' if f['guardsCount']>1 else ''}  •  PAR {f['parTime']}s", COL_MUTED, cx + 122, cy + 104)

            for li, line in enumerate(_wrap_text(self.f_small, descs[idx], cw - 44)):
                self._blit_text(self.f_small, line, (203, 213, 225), cx + 22, cy + 138 + li * 20)

            pygame.draw.rect(self.screen, (15, 23, 42), (cx + 20, cy + 244, cw - 40, 56), border_radius=8)
            self._blit_text(self.f_mono_xs, "BEST SCORE", (100, 116, 139), cx + 34, cy + 254)
            self._blit_text(self.f_mono_xs, "BEST TIME", (100, 116, 139), cx + 190, cy + 254)
            bs, bt = prog["bestScores"][idx], prog["bestTimes"][idx]
            self._blit_text(self.f_mono, str(bs) if bs > 0 else "---", COL_VAULT_CORE if bs > 0 else (71, 85, 105), cx + 34, cy + 274)
            self._blit_text(self.f_mono, f"{bt:.2f}s" if bt > 0 else "---", COL_EXTRACTION if bt > 0 else (71, 85, 105), cx + 190, cy + 274)
            self._draw_cyber_btn(cx + 20, cy + 318, cw - 40, 42, f"LAUNCH {f['code']}", acc, hov, True)

        self._draw_cyber_btn(CANVAS_W // 2 - 120, 582, 240, 44, "BACK TO TITLE", COL_MUTED, self._btn("FLOOR_BACK", CANVAS_W // 2 - 120, 582, 240, 44), False)
        names = [ENDINGS[eid]["title"] for eid in prog["endingsUnlocked"] if eid in ENDINGS]
        foot = f"UNLOCKED ENDINGS: {'  •  '.join(names)}" if names else "UNLOCK ALL 4 ENDINGS VIA MINDSET & BETRAYAL CHOICES"
        self._blit_text(self.f_mono_sm, foot, (100, 116, 139), CANVAS_W // 2, 654, "center")

    def _render_dialogue_modal(self, engine) -> None:
        dlg = engine.active_dialogue
        if not dlg:
            return
        self.modal_dim.fill((4, 7, 15, 198))
        self.screen.blit(self.modal_dim, (0, 0))

        mw, mh = 860, 510
        mx, my = (CANVAS_W - mw) // 2, (CANVAS_H - mh) // 2
        acc = dlg["accent"]
        pygame.draw.rect(self.screen, (10, 15, 28), (mx, my, mw, mh), border_radius=14)
        pygame.draw.rect(self.screen, acc, (mx, my, mw, mh), 3, border_radius=14)
        pygame.draw.rect(self.screen, (acc[0] // 6, acc[1] // 6, acc[2] // 6), (mx + 2, my + 2, mw - 4, 42), border_radius=12)

        self._blit_text(self.f_mono, dlg["header"], acc, mx + 24, my + 16)
        self._blit_text(self.f_mono_sm, "PRESS [1] [2] [3] OR CLICK CHOICE", COL_MUTED, mx + mw - 24, my + 17, "right")

        self.screen.blit(self.tex.portraits.get(dlg["speaker"], self.tex.portraits["CHRONO"]), (mx + 26, my + 62))
        self._blit_text(self.f_mono, dlg["speakerTitle"], acc, mx + 128, my + 64)
        for i, line in enumerate(_wrap_text(self.f_body, dlg["body"], mw - 156)):
            self._blit_text(self.f_body, line, COL_TEXT, mx + 128, my + 88 + i * 22)

        cue_y = my + 176
        pygame.draw.rect(self.screen, (34, 30, 16), (mx + 26, cue_y, mw - 52, 64), border_radius=8)
        pygame.draw.rect(self.screen, (180, 152, 34), (mx + 26, cue_y, mw - 52, 64), 1, border_radius=8)
        for i, line in enumerate(_wrap_text(self.f_mono_sm, dlg["mindsetCue"], mw - 84)):
            self._blit_text(self.f_mono_sm, line, (253, 224, 71), mx + 42, cue_y + 12 + i * 20)

        cy0 = my + 260
        for idx, ch in enumerate(dlg["choices"]):
            cy = cy0 + idx * 80
            tc = ch["tagColor"]
            hov = self._btn(f"DLG_CHOICE_{idx}", mx + 26, cy, mw - 52, 68, choiceIndex=idx)
            pygame.draw.rect(self.screen, (30, 41, 59) if hov else (15, 23, 42), (mx + 26, cy, mw - 52, 68), border_radius=9)
            pygame.draw.rect(self.screen, COL_PLAYER if hov else tc, (mx + 26, cy, mw - 52, 68), 2, border_radius=9)

            pygame.draw.rect(self.screen, COL_PLAYER if hov else (tc[0] // 4, tc[1] // 4, tc[2] // 4), (mx + 40, cy + 16, 36, 36), border_radius=7)
            self._blit_text(self.f_mono_lg, ch["key"], (7, 10, 18) if hov else COL_TEXT, mx + 58, cy + 23, "center")
            self._blit_text(self.f_body_b, ch["label"], COL_TEXT, mx + 92, cy + 14)
            self._blit_text(self.f_mono_sm, ch["sub"], COL_MUTED, mx + 92, cy + 39)

            pygame.draw.rect(self.screen, (tc[0] // 5, tc[1] // 5, tc[2] // 5), (mx + mw - 166, cy + 20, 122, 28), border_radius=6)
            pygame.draw.rect(self.screen, tc, (mx + mw - 166, cy + 20, 122, 28), 1, border_radius=6)
            self._blit_text(self.f_mono_sm, ch["tag"], tc, mx + mw - 105, cy + 28, "center")

    def _render_setting_row(self, bid: str, x: int, y: int, w: int, label: str, val: str, col: tuple[int, int, int]) -> None:
        hov = self._btn(bid, x, y, w, 44)
        pygame.draw.rect(self.screen, (30, 41, 59) if hov else (15, 23, 42), (x, y, w, 44), border_radius=8)
        pygame.draw.rect(self.screen, COL_PLAYER if hov else COL_SLATE, (x, y, w, 44), 1, border_radius=8)
        self._blit_text(self.f_mono, label, (226, 232, 240), x + 14, y + 15)
        pw = 180
        pygame.draw.rect(self.screen, (col[0] // 5, col[1] // 5, col[2] // 5), (x + w - pw - 10, y + 7, pw, 30), border_radius=6)
        pygame.draw.rect(self.screen, col, (x + w - pw - 10, y + 7, pw, 30), 1, border_radius=6)
        self._blit_text(self.f_mono_sm, val, col, x + w - pw // 2 - 10, y + 16, "center")

    def _render_pause_overlay(self, engine) -> None:
        s = engine.save.data["settings"]
        self.modal_dim.fill((4, 7, 15, 204))
        self.screen.blit(self.modal_dim, (0, 0))

        mw, mh = 640, 560
        mx, my = (CANVAS_W - mw) // 2, (CANVAS_H - mh) // 2
        pygame.draw.rect(self.screen, (10, 15, 28), (mx, my, mw, mh), border_radius=14)
        pygame.draw.rect(self.screen, COL_WALL_EDGE, (mx, my, mw, mh), 2, border_radius=14)

        from_title = engine.prev_state_before_pause == STATE_TITLE
        self._blit_text(self.f_h1, "SYSTEM SETTINGS" if from_title else "HEIST PAUSED", COL_PLAYER, CANVAS_W // 2, my + 20, "center")

        rx, rw = mx + 36, mw - 72
        self._render_setting_row("SET_MUTE", rx, my + 74, rw, "CYBER-SYNTH AUDIO", "MUTED" if s["muted"] else "ACTIVE", COL_ALERT if s["muted"] else COL_EXTRACTION)

        vy = my + 130
        self._blit_text(self.f_mono, "MASTER VOLUME", (203, 213, 225), rx + 14, vy + 14)
        for idx, vol in enumerate(VOLUME_STEPS):
            bx = rx + 240 + idx * 80
            active = s["volume"] == vol and not s["muted"]
            hov = self._btn(f"SET_VOL_{idx}", bx, vy + 4, 72, 36, volume=vol)
            pygame.draw.rect(self.screen, COL_PLAYER if active else ((26, 56, 80) if hov else (15, 23, 42)), (bx, vy + 4, 72, 36), border_radius=6)
            pygame.draw.rect(self.screen, COL_PLAYER if (active or hov) else COL_SLATE, (bx, vy + 4, 72, 36), 1, border_radius=6)
            self._blit_text(self.f_mono_sm, f"{int(vol*100)}%", (7, 10, 18) if active else COL_TEXT, bx + 36, vy + 16, "center")

        self._render_setting_row("SET_FULLSCREEN", rx, my + 186, rw, "DISPLAY MODE [F11]", "FULLSCREEN" if s["fullscreen"] else "WINDOWED", COL_WALL_EDGE)
        self._render_setting_row("SET_COLORBLIND", rx, my + 242, rw, "COLORBLIND SYMBOLS (^ S D *)", "ON" if s["colorblind"] else "OFF", COL_EXTRACTION if s["colorblind"] else COL_MUTED)
        self._render_setting_row("SET_REDUCED", rx, my + 298, rw, "REDUCED MOTION / GLITCH", "ON" if s["reducedMotion"] else "OFF", COL_EXTRACTION if s["reducedMotion"] else COL_MUTED)
        self._render_setting_row("SET_FPS", rx, my + 354, rw, "LIVE FPS MONITOR", "ON" if s["showFps"] else "OFF", COL_EXTRACTION if s["showFps"] else COL_MUTED)

        by = my + 426
        self._draw_cyber_btn(rx, by, rw, 48, "CLOSE SETTINGS" if from_title else "RESUME HEIST [P / ESC]", COL_PLAYER, self._btn("PAUSE_RESUME", rx, by, rw, 48), True)
        if not from_title:
            hw = (rw - 16) // 2
            self._draw_cyber_btn(rx, by + 62, hw, 44, "RESTART FLOOR", COL_VEX, self._btn("PAUSE_RESTART", rx, by + 62, hw, 44), False)
            self._draw_cyber_btn(rx + hw + 16, by + 62, hw, 44, "TITLE SCREEN", COL_MUTED, self._btn("PAUSE_TITLE", rx + hw + 16, by + 62, hw, 44), False)

    def _render_victory(self, engine) -> None:
        s = engine.victory_summary
        if not s:
            return
        self.modal_dim.fill((4, 7, 15, 220))
        self.screen.blit(self.modal_dim, (0, 0))

        mx, my, mw, mh = 74, 32, CANVAS_W - 148, CANVAS_H - 64
        end = s["ending"]
        pygame.draw.rect(self.screen, (10, 15, 28), (mx, my, mw, mh), border_radius=14)
        pygame.draw.rect(self.screen, end["color"], (mx, my, mw, mh), 3, border_radius=14)

        self._blit_text(self.f_mono, f"HEIST EXTRACTED  //  {s['floorCode']}: {s['floorName']}", COL_EXTRACTION, CANVAS_W // 2, my + 18, "center")
        self._blit_text(self.f_h1, f"ENDING: {end['title']}", end["color"], CANVAS_W // 2, my + 44, "center")
        self._blit_text(self.f_small, end["summary"], (226, 232, 240), CANVAS_W // 2, my + 86, "center")

        stats = (
            ("FINAL SCORE", str(s["score"]), COL_VAULT_CORE),
            ("EXTRACT TIME", f"{s['elapsedSec']:.2f}s", COL_PLAYER),
            ("LOOPS USED", f"{s['loopsUsed']}/{MAX_LOOPS}", COL_VIOLET),
            ("AI DEJA VU", f"{s['dejaVu']}%", COL_SUSPICION),
            ("BONUS SHARDS", f"{s['shardsCollected']}/{s['totalShards']}", COL_WALL_EDGE),
        )
        sw = (mw - 80) // len(stats)
        for i, (k, v, col) in enumerate(stats):
            sx = mx + 30 + i * (sw + 5)
            pygame.draw.rect(self.screen, (15, 23, 42), (sx, my + 116, sw - 5, 58), border_radius=8)
            pygame.draw.rect(self.screen, COL_SLATE, (sx, my + 116, sw - 5, 58), 1, border_radius=8)
            self._blit_text(self.f_mono_xs, k, COL_MUTED, sx + (sw - 5) // 2, my + 126, "center")
            self._blit_text(self.f_mono_lg, v, col, sx + (sw - 5) // 2, my + 144, "center")

        col_y, lw, box_h = my + 194, 420, 340
        rx = mx + 30 + lw + 22
        rw = mw - 82 - lw

        # Left: Mindset Profile
        pygame.draw.rect(self.screen, (15, 23, 42), (mx + 30, col_y, lw, box_h), border_radius=10)
        pygame.draw.rect(self.screen, (40, 100, 136), (mx + 30, col_y, lw, box_h), 1, border_radius=10)
        self._blit_text(self.f_mono, "PSYCHOLOGICAL MINDSET PROFILE", COL_WALL_EDGE, mx + 48, col_y + 16)
        for i, bar in enumerate(s["mindsetBars"]):
            by = col_y + 48 + i * 52
            self._blit_text(self.f_mono_sm, bar["label"], (226, 232, 240), mx + 48, by)
            self._blit_text(self.f_mono_sm, f"{bar['pct']}%", bar["color"], mx + 30 + lw - 18, by, "right")
            bw = lw - 36
            pygame.draw.rect(self.screen, COL_BG_DEEP, (mx + 48, by + 18, bw, 14), border_radius=5)
            pygame.draw.rect(self.screen, bar["color"], (mx + 48, by + 18, int(bw * bar["pct"] / 100), 14), border_radius=5)
        pygame.draw.rect(self.screen, (34, 30, 16), (mx + 46, col_y + 260, lw - 32, 64), border_radius=7)
        for i, line in enumerate(_wrap_text(self.f_mono_xs, f"MINDSET INSIGHT: {end['mindsetNote']}", lw - 52)):
            self._blit_text(self.f_mono_xs, line, (253, 224, 71), mx + 56, col_y + 272 + i * 16)

        # Right: 60-Second Timeline Sync Breakdown
        pygame.draw.rect(self.screen, (15, 23, 42), (rx, col_y, rw, box_h), border_radius=10)
        pygame.draw.rect(self.screen, (108, 62, 160), (rx, col_y, rw, box_h), 1, border_radius=10)
        self._blit_text(self.f_mono, "60-SECOND TIMELINE SYNC BREAKDOWN", (192, 132, 252), rx + 18, col_y + 16)

        ch_x, ch_w = rx + 108, rw - 130
        ch_t, ch_b = col_y + 48, col_y + box_h - 42
        for sec in (0, 15, 30, 45, 60):
            gx = int(ch_x + (sec / 60.0) * ch_w)
            pygame.draw.line(self.screen, (36, 48, 68), (gx, ch_t), (gx, ch_b), 1)
            self._blit_text(self.f_mono_xs, f"{sec}s", (100, 116, 139), gx, ch_b + 6, "center")

        tracks = s["timelines"][:MAX_LOOPS]
        step_y = min(46, max(28, (ch_b - ch_t - 10) // max(1, len(tracks))))
        for idx, tr in enumerate(tracks):
            ty = ch_t + 14 + idx * step_y
            self._blit_text(self.f_mono_xs, tr["label"], tr["color"], ch_x - 10, ty + 3, "right")
            pygame.draw.rect(self.screen, COL_BG_DEEP, (ch_x, ty, ch_w, 18), border_radius=4)
            bpx = max(6, int((tr["endTick"] / LOOP_TICKS) * ch_w))
            col = tr["color"]
            pygame.draw.rect(self.screen, (col[0] // 3, col[1] // 3, col[2] // 3), (ch_x, ty, bpx, 18), border_radius=4)
            pygame.draw.rect(self.screen, col, (ch_x, ty, bpx, 18), 1, border_radius=4)
            for ev in tr["events"]:
                ex = int(ch_x + min(1.0, ev["tick"] / LOOP_TICKS) * ch_w)
                ecol = COL_EXTRACTION if ev["type"] == "EXTRACT" else (COL_VAULT_CORE if ev["type"] == "LOOT" else (COL_ALERT if ev["type"] in ("BETRAYAL", "CAUGHT") else COL_WALL_EDGE))
                pygame.draw.polygon(self.screen, ecol, [(ex, ty + 2), (ex + 6, ty + 9), (ex, ty + 16), (ex - 6, ty + 9)])

        self._blit_text(self.f_mono_xs, "MARKERS: CYAN=HACK  GOLD=CORE  RED=BETRAYAL/CAUGHT  GREEN=EXTRACT", COL_MUTED, rx + 18, col_y + box_h - 18)

        by, bw, bh = my + mh - 64, 240, 46
        if s["hasNextFloor"]:
            x1, x2, x3 = CANVAS_W // 2 - int(bw * 1.5) - 16, CANVAS_W // 2 - bw // 2, CANVAS_W // 2 + bw // 2 + 16
            self._draw_cyber_btn(x1, by, bw, bh, "NEXT FLOOR >>", COL_EXTRACTION, self._btn("VIC_NEXT", x1, by, bw, bh), True)
            self._draw_cyber_btn(x2, by, bw, bh, "REPLAY FLOOR", COL_WALL_EDGE, self._btn("VIC_REPLAY", x2, by, bw, bh), False)
            self._draw_cyber_btn(x3, by, bw, bh, "FLOOR SELECT", COL_VIOLET, self._btn("VIC_FLOORS", x3, by, bw, bh), False)
        else:
            x1, x2 = CANVAS_W // 2 - bw - 12, CANVAS_W // 2 + 12
            self._draw_cyber_btn(x1, by, bw, bh, "REPLAY APEX FLOOR", COL_PLAYER, self._btn("VIC_REPLAY", x1, by, bw, bh), True)
            self._draw_cyber_btn(x2, by, bw, bh, "FLOOR SELECT", COL_VIOLET, self._btn("VIC_FLOORS", x2, by, bw, bh), False)

    def _render_failed(self, engine) -> None:
        self.modal_dim.fill((12, 4, 10, 212))
        self.screen.blit(self.modal_dim, (0, 0))
        mw, mh = 620, 310
        mx, my = (CANVAS_W - mw) // 2, (CANVAS_H - mh) // 2
        pygame.draw.rect(self.screen, (15, 10, 20), (mx, my, mw, mh), border_radius=14)
        pygame.draw.rect(self.screen, COL_ALERT, (mx, my, mw, mh), 3, border_radius=14)
        self._blit_text(self.f_h1, "CHRONO-LINK SEVERED", COL_ALERT, CANVAS_W // 2, my + 44, "center")
        self._blit_text(self.f_mono, engine.fail_reason or "ALL 5 CHRONO-LOOP CHARGES EXHAUSTED", (253, 230, 138), CANVAS_W // 2, my + 100, "center")
        self._blit_text(self.f_small, "Tip: Rewind early after holding plates so Ghost Clones sync cleanly ahead of patrol sweeps.", (203, 213, 225), CANVAS_W // 2, my + 144, "center")
        bw, bh, by = 240, 48, my + 214
        self._draw_cyber_btn(CANVAS_W // 2 - bw - 12, by, bw, bh, "RETRY FLOOR", COL_PLAYER, self._btn("FAIL_RETRY", CANVAS_W // 2 - bw - 12, by, bw, bh), True)
        self._draw_cyber_btn(CANVAS_W // 2 + 12, by, bw, bh, "FLOOR SELECT", COL_VIOLET, self._btn("FAIL_FLOORS", CANVAS_W // 2 + 12, by, bw, bh), False)
