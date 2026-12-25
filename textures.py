"""Zero-Asset Procedural Pygame Surface Generator & Luminous Static Floor Baker.
Generates glowing Cyber-Sapphire/Indigo obsidian floors, soft zone ambient spotlights
(Spawn Cyan, Center Indigo, Vault Gold, Extraction Emerald), 2.5D glowing titanium walls,
84x84 holographic portraits, radial additive neon blooms, and soft vignette ONCE at startup."""

from __future__ import annotations

import math
import pygame

from config import ARENA_H, ARENA_W, CANVAS_H, CANVAS_W, GRID_COLS, GRID_ROWS, TILE_SIZE


def _make_floor_variants() -> list[pygame.Surface]:
    """Luminous deep midnight-sapphire carbon tiles — rich glow, never muddy black."""
    variants = []
    for v in range(4):
        surf = pygame.Surface((TILE_SIZE, TILE_SIZE)).convert()
        base = (19, 30, 54) if v % 2 == 0 else (22, 34, 60)
        end = (26, 40, 70)
        for y in range(0, TILE_SIZE, 2):
            t = y / TILE_SIZE
            col = (
                int(base[0] + (end[0] - base[0]) * t),
                int(base[1] + (end[1] - base[1]) * t),
                int(base[2] + (end[2] - base[2]) * t),
            )
            pygame.draw.line(surf, col, (0, y), (TILE_SIZE, y), 2)

        # Subtle glowing micro-carbon diagonal weave
        for i in range(-TILE_SIZE, TILE_SIZE * 2, 6):
            pygame.draw.line(surf, (31, 47, 80), (i, 0), (i + TILE_SIZE, TILE_SIZE), 1)
        for i in range(-TILE_SIZE, TILE_SIZE * 2, 12):
            pygame.draw.line(surf, (15, 24, 44), (i + TILE_SIZE, 0), (i, TILE_SIZE), 1)

        if v == 1:
            for y in (16, 21, 26, 31):
                pygame.draw.rect(surf, (11, 18, 34), (14, y, 20, 2))
            pygame.draw.line(surf, (56, 148, 205), (14, 15), (33, 15), 1)
        elif v == 2:
            pygame.draw.rect(surf, (36, 54, 88), (10, 10, 28, 28), 1)
            pygame.draw.rect(surf, (48, 128, 185), (12, 12, 7, 2))
        elif v == 3:
            pygame.draw.lines(surf, (44, 68, 108), False, [(8, 24), (16, 16), (32, 16), (40, 24)], 1)

        # Crisp luminous bevel seam
        pygame.draw.rect(surf, (10, 17, 32), (0, 0, TILE_SIZE, TILE_SIZE), 1)
        pygame.draw.line(surf, (42, 64, 102), (1, 1), (TILE_SIZE - 2, 1), 1)
        pygame.draw.line(surf, (42, 64, 102), (1, 1), (1, TILE_SIZE - 2), 1)

        # 4 glowing steel corner pins
        for px, py in ((5, 5), (TILE_SIZE - 6, 5), (5, TILE_SIZE - 6), (TILE_SIZE - 6, TILE_SIZE - 6)):
            pygame.draw.circle(surf, (44, 64, 96), (px, py), 2)
            surf.set_at((px - 1, py - 1), (128, 178, 224))

        variants.append(surf)
    return variants


def _make_wall_tile(has_south_floor: bool) -> pygame.Surface:
    """High-contrast luminous 2.5D brushed titanium walls with electric cyan south rim."""
    surf = pygame.Surface((TILE_SIZE, TILE_SIZE)).convert()
    top_h = 34 if has_south_floor else TILE_SIZE

    for y in range(top_h):
        t = y / max(1, top_h)
        r = int(52 - 14 * t)
        g = int(72 - 19 * t)
        b = int(104 - 24 * t)
        if y % 3 == 0:
            r = min(255, r + 7)
            g = min(255, g + 9)
            b = min(255, b + 12)
        pygame.draw.line(surf, (r, g, b), (0, y), (TILE_SIZE, y))

    pygame.draw.rect(surf, (88, 118, 158), (1, 1, TILE_SIZE - 2, top_h - 2), 1)

    for rx, ry in ((6, 6), (TILE_SIZE - 7, 6), (6, top_h - 7), (TILE_SIZE - 7, top_h - 7)):
        pygame.draw.circle(surf, (20, 32, 54), (rx, ry), 2)
        surf.set_at((rx - 1, ry - 1), (148, 186, 226))

    if has_south_floor:
        for y in range(top_h, TILE_SIZE):
            t = (y - top_h) / max(1, TILE_SIZE - top_h)
            col = (int(22 - 10 * t), int(36 - 14 * t), int(64 - 22 * t))
            pygame.draw.line(surf, col, (0, y), (TILE_SIZE, y))
        for x in range(8, TILE_SIZE, 10):
            pygame.draw.rect(surf, (38, 60, 94), (x, top_h + 3, 2, TILE_SIZE - top_h - 5))
        # Bright electric cyan neon rim + soft glow falloff
        pygame.draw.rect(surf, (64, 224, 255), (0, top_h - 1, TILE_SIZE, 2))
        pygame.draw.line(surf, (44, 154, 210), (0, top_h + 1), (TILE_SIZE, top_h + 1))
        pygame.draw.line(surf, (28, 96, 146), (0, top_h + 2), (TILE_SIZE, top_h + 2))
        pygame.draw.line(surf, (22, 62, 102), (0, top_h + 3), (TILE_SIZE, top_h + 3))

    return surf


def _make_additive_bloom(rgb: tuple[int, int, int], size: int = 128, peak: float = 0.88) -> pygame.Surface:
    surf = pygame.Surface((size, size)).convert()
    surf.fill((0, 0, 0))
    half = size // 2
    r0, g0, b0 = rgb
    steps = 30
    for i in range(steps, 0, -1):
        frac = i / steps
        rad = max(1, int(half * frac))
        intensity = ((1.0 - frac) ** 2.05) * peak
        col = (int(r0 * intensity), int(g0 * intensity), int(b0 * intensity))
        pygame.draw.circle(surf, col, (half, half), rad)
    return surf


def _make_backdrop_glow() -> pygame.Surface:
    """Luminous cyber-indigo outer glow backdrop (1280x720) — 1 blit/frame!"""
    surf = pygame.Surface((CANVAS_W, CANVAS_H)).convert()
    for y in range(0, CANVAS_H, 2):
        t = y / CANVAS_H
        col = (int(11 + 6 * (1 - abs(t - 0.5) * 2)), int(20 + 10 * (1 - abs(t - 0.5) * 2)), int(42 + 16 * (1 - abs(t - 0.5) * 2)))
        pygame.draw.line(surf, col, (0, y), (CANVAS_W, y), 2)

    # Soft atmospheric ambient washes (cyan top-left, violet center, emerald top-right, gold bottom-right)
    washes = (
        (_make_additive_bloom((0, 185, 255), 420, 0.22), (160, 180)),
        (_make_additive_bloom((130, 88, 255), 520, 0.20), (640, 360)),
        (_make_additive_bloom((16, 210, 150), 380, 0.18), (1120, 180)),
        (_make_additive_bloom((255, 196, 86), 380, 0.16), (1080, 560)),
    )
    for bloom, (cx, cy) in washes:
        surf.blit(bloom, (cx - bloom.get_width() // 2, cy - bloom.get_height() // 2), special_flags=pygame.BLEND_RGB_ADD)
    return surf


def _make_vignette() -> pygame.Surface:
    """Lighter cinematic edge vignette so the arena stays bright and inviting."""
    small_w, small_h = 320, 180
    small = pygame.Surface((small_w, small_h), pygame.SRCALPHA)
    cx, cy = small_w * 0.5, small_h * 0.5
    for y in range(small_h):
        dy = (y - cy) / cy
        for x in range(small_w):
            dx = (x - cx) / cx
            d = math.hypot(dx * 0.85, dy)
            if d > 0.72:
                t = min(1.0, (d - 0.72) / 0.58)
                alpha = int((t * t) * 105)
                small.set_at((x, y), (4, 8, 18, alpha))
    return pygame.transform.smoothscale(small, (CANVAS_W, CANVAS_H)).convert_alpha()


def _make_portrait(character: str) -> pygame.Surface:
    size = 84
    surf = pygame.Surface((size, size), pygame.SRCALPHA)
    pals = {
        "VEX": {"p": (249, 115, 22), "s": (250, 204, 21), "bg": (38, 24, 15), "v": (255, 237, 213)},
        "MIRA": {"p": (236, 72, 153), "s": (56, 189, 248), "bg": (36, 20, 40), "v": (56, 189, 248)},
        "CHRONO": {"p": (0, 245, 255), "s": (168, 85, 247), "bg": (12, 36, 54), "v": (0, 245, 255)},
    }
    pal = pals.get(character, pals["CHRONO"])
    p, s, bg, vcol = pal["p"], pal["s"], pal["bg"], pal["v"]

    surf.fill((*bg, 255))
    grid_col = (p[0], p[1], p[2], 42)
    for y in range(10, size, 14):
        pygame.draw.line(surf, grid_col, (0, y), (size, y), 1)
    for x in range(14, size, 18):
        pygame.draw.line(surf, grid_col, (x, 0), (x, size), 1)

    for rad in range(36, 4, -4):
        a = int((1.0 - rad / 36.0) * 78)
        pygame.draw.circle(surf, (*p, a), (42, 36), rad)

    shoulders = [(10, 84), (18, 60), (32, 54), (52, 54), (66, 60), (74, 84)]
    pygame.draw.polygon(surf, (18, 28, 50), shoulders)
    pygame.draw.polygon(surf, p, shoulders, 2)
    pygame.draw.polygon(surf, (34, 48, 72), [(24, 57), (42, 71), (60, 57), (52, 53), (32, 53)])
    pygame.draw.rect(surf, (34, 48, 72), (36, 47, 12, 11))

    if character == "VEX":
        head = [(27, 24), (57, 24), (55, 42), (42, 52), (29, 42)]
        pygame.draw.polygon(surf, (48, 34, 28), head)
        pygame.draw.polygon(surf, p, head, 1)
        pygame.draw.polygon(surf, (14, 19, 34), [(25, 29), (29, 14), (51, 13), (60, 22), (56, 27), (35, 22)])
        pygame.draw.rect(surf, p, (42, 29, 16, 7))
        pygame.draw.rect(surf, vcol, (45, 31, 10, 3))
        pygame.draw.rect(surf, s, (32, 31, 6, 3))
        pygame.draw.line(surf, s, (37, 44), (49, 41), 2)
    elif character == "MIRA":
        head = [(28, 23), (56, 23), (54, 42), (42, 51), (30, 42)]
        pygame.draw.polygon(surf, (42, 30, 46), head)
        pygame.draw.polygon(surf, p, head, 1)
        hair = [(24, 44), (25, 19), (42, 13), (59, 19), (60, 44), (54, 40), (53, 24), (31, 24), (30, 40)]
        pygame.draw.polygon(surf, (18, 28, 48), hair)
        pygame.draw.circle(surf, s, (57, 34), 4, 2)
        pygame.draw.line(surf, s, (55, 37), (46, 44), 2)
        pygame.draw.rect(surf, s, (32, 31, 7, 3))
        pygame.draw.rect(surf, s, (45, 31, 7, 3))
        pygame.draw.lines(surf, s, False, [(36, 73), (42, 68), (48, 73)], 2)
    else:
        helm = [(26, 27), (32, 16), (42, 13), (52, 16), (58, 27), (56, 45), (42, 53), (28, 45)]
        pygame.draw.polygon(surf, (20, 30, 50), helm)
        pygame.draw.polygon(surf, p, helm, 2)
        visor = [(27, 30), (42, 34), (57, 30), (55, 37), (42, 40), (29, 37)]
        pygame.draw.polygon(surf, (0, 245, 255), visor)
        pygame.draw.rect(surf, (255, 255, 255), (32, 32, 8, 2))
        pygame.draw.rect(surf, (255, 255, 255), (46, 32, 6, 2))

    for y in range(0, size, 3):
        pygame.draw.line(surf, (0, 0, 0, 50), (0, y), (size, y), 1)

    pygame.draw.rect(surf, (*p, 165), (1, 1, size - 2, size - 2), 1)
    b = 10
    for pts in (
        [(2, b), (2, 2), (b, 2)],
        [(size - b, 2), (size - 2, 2), (size - 2, b)],
        [(2, size - b), (2, size - 2), (b, size - 2)],
        [(size - b, size - 2), (size - 2, size - 2), (size - 2, size - b)],
    ):
        pygame.draw.lines(surf, p, False, pts, 2)

    return surf.convert_alpha()


class TextureAtlas:
    def __init__(self) -> None:
        self.floors = _make_floor_variants()
        self.wall_plain = _make_wall_tile(False)
        self.wall_south = _make_wall_tile(True)
        self.backdrop_glow = _make_backdrop_glow()
        self.vignette = _make_vignette()
        self.portraits = {
            "VEX": _make_portrait("VEX"),
            "MIRA": _make_portrait("MIRA"),
            "CHRONO": _make_portrait("CHRONO"),
        }
        self.blooms = {
            "cyan": _make_additive_bloom((0, 245, 255), 112),
            "violet": _make_additive_bloom((168, 85, 247), 112),
            "magenta": _make_additive_bloom((236, 72, 153), 112),
            "amber": _make_additive_bloom((249, 115, 22), 112),
            "emerald": _make_additive_bloom((34, 197, 94), 112),
            "gold": _make_additive_bloom((255, 209, 102), 112),
            "crimson": _make_additive_bloom((255, 46, 99), 112),
            "mint": _make_additive_bloom((16, 185, 129), 112),
            "rose": _make_additive_bloom((244, 114, 182), 112),
            "blue": _make_additive_bloom((56, 189, 248), 112),
        }
        self._zone_lights = {
            "cyan": _make_additive_bloom((0, 210, 255), 280, 0.24),
            "indigo": _make_additive_bloom((96, 125, 255), 420, 0.22),
            "gold": _make_additive_bloom((255, 206, 96), 280, 0.26),
            "mint": _make_additive_bloom((16, 225, 155), 250, 0.26),
        }
        self._baked_floor_id: int = -1
        self._baked_floor_surf: pygame.Surface | None = None
        self._title_bg: pygame.Surface | None = None

    def get_title_bg(self) -> pygame.Surface:
        if self._title_bg is None:
            surf = pygame.Surface((CANVAS_W, CANVAS_H)).convert()
            for r in range(16):
                for c in range(28):
                    surf.blit(self.floors[(c + r) & 3], (c * TILE_SIZE, r * TILE_SIZE))
            wash = pygame.Surface((CANVAS_W, CANVAS_H), pygame.SRCALPHA)
            wash.fill((10, 18, 38, 140))
            surf.blit(wash, (0, 0))
            surf.blit(self.backdrop_glow, (0, 0), special_flags=pygame.BLEND_RGB_ADD)
            for i in range(6):
                pygame.draw.line(surf, (24, 72, 108), (0, 90 + i * 110), (CANVAS_W, 90 + i * 110), 1)
            self._title_bg = surf
        return self._title_bg

    def get_baked_floor(self, floor: dict) -> pygame.Surface:
        """Bake luminous floor tiles + ambient zone spotlights + crisp floor zone stencils + 2.5D walls into ONE surface!"""
        fid = floor["id"]
        if self._baked_floor_surf is not None and self._baked_floor_id == fid:
            return self._baked_floor_surf

        surf = pygame.Surface((ARENA_W, ARENA_H)).convert()
        walls = floor["walls"]

        # 1. Draw floor tiles first
        for r in range(GRID_ROWS):
            for c in range(GRID_COLS):
                if walls[r][c] == 0:
                    variant = (c * 7 + r * 13 + fid * 3) & 3
                    surf.blit(self.floors[variant], (c * TILE_SIZE, r * TILE_SIZE))

        # 2. Bake soft ambient room-zone lighting directly onto the floor (ZERO per-frame cost!)
        sx, sy = floor["spawn"]
        vc = floor["vaultCore"]
        ex = floor["extraction"]
        zone_spots = (
            ("cyan", sx + 12, sy + 72),
            ("indigo", ARENA_W * 0.48, ARENA_H * 0.50),
            ("gold", vc["x"], vc["y"]),
            ("mint", ex["x"], ex["y"]),
        )
        for zkey, zx, zy in zone_spots:
            b = self._zone_lights[zkey]
            surf.blit(b, (int(zx - b.get_width() // 2), int(zy - b.get_height() // 2)), special_flags=pygame.BLEND_RGB_ADD)

        # 3. Subtle diegetic room stencil labels on the floor so zones are instantly understandable!
        stencil_font = pygame.font.SysFont("consolas,couriernew", 12, bold=True)
        labels = [
            ("SPAWN BAY", (56, 178, 224), sx + 22, 62),
            ("SECURITY ATRIUM", (128, 152, 224), ARENA_W * 0.48, 62),
            ("VAULT ZONE", (224, 184, 96), vc["x"], vc["y"] + 46),
            ("EXTRACTION", (68, 212, 162), ex["x"], ex["y"] + 44),
        ]
        for txt, col, lx, ly in labels:
            ts = stencil_font.render(txt, True, col)
            ts.set_alpha(125)
            surf.blit(ts, (int(lx - ts.get_width() // 2), int(ly - ts.get_height() // 2)))

        # 4. Draw 2.5D Titanium Walls over floor + cast soft cyan wall-bounce light below south-facing walls
        for r in range(GRID_ROWS):
            for c in range(GRID_COLS):
                if walls[r][c] == 1:
                    px, py = c * TILE_SIZE, r * TILE_SIZE
                    south_floor = (r + 1 < GRID_ROWS) and (walls[r + 1][c] == 0)
                    surf.blit(self.wall_south if south_floor else self.wall_plain, (px, py))
                    if south_floor:
                        # Subtle cyan ambient spill onto floor directly below wall edge
                        spill = pygame.Surface((TILE_SIZE, 10), pygame.SRCALPHA)
                        for sy_i in range(10):
                            pygame.draw.line(spill, (56, 200, 255, max(0, 34 - sy_i * 4)), (0, sy_i), (TILE_SIZE, sy_i))
                        surf.blit(spill, (px, py + TILE_SIZE))

        self._baked_floor_id = fid
        self._baked_floor_surf = surf
        return surf
