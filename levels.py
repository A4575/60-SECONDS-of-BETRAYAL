"""Three handcrafted, immutable, guaranteed-solvable 24x12 heist floor blueprints."""

from __future__ import annotations

import math
from config import GRID_COLS, GRID_ROWS, TILE_SIZE


def tile_center(col: int, row: int) -> tuple[float, float]:
    return ((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE)


FLOOR_BLUEPRINTS = (
    # FLOOR 1: THE TRUST TEST
    {
        "id": 1,
        "code": "SECTOR 01",
        "name": "THE TRUST TEST",
        "subtitle": "VEX Broker Initiation",
        "npcPrimary": "VEX",
        "parTime": 32,
        "map": (
            "########################",
            "#....#..........#......#",
            "#....#...#..#..........#",
            "#....#.................#",
            "#....#...#..#...#......#",
            "#...............########",
            "#....#..........#......#",
            "#....#..##..##..#......#",
            "#....#.................#",
            "#....#..........#......#",
            "#....#..........#......#",
            "########################",
        ),
        "spawn": (2, 2),
        "extraction": (21, 2),
        "vaultCore": {"col": 20, "row": 8, "label": "VAULT CORE"},
        "comms": ({"id": "COMMS_VEX", "col": 3, "row": 3, "npc": "VEX", "label": "COMMS: VEX"},),
        "plates": ({"id": "P1", "col": 3, "row": 7, "label": "P1", "controls": ("D1",)},),
        "doors": ({"id": "D1", "col": 5, "row": 5, "orientation": "V", "label": "D1", "requires": ("P1",)},),
        "terminals": ({"id": "T1", "col": 11, "row": 9, "label": "T1", "controls": ("L1",)},),
        "lasers": ({"id": "L1", "col": 16, "row": 8, "orientation": "V", "label": "L1", "disabledBy": ("T1",)},),
        "shards": (
            {"id": "S1_1", "col": 11, "row": 1, "value": 350, "color": "cyan", "label": "DATA SHARD"},
            {"id": "S1_2", "col": 21, "row": 10, "value": 500, "color": "amber", "label": "CIPHER CORE"},
        ),
        "guards": (
            {
                "id": "G1",
                "name": "SENTINEL G1",
                "col": 7,
                "row": 3,
                "facing": 0.0,
                "patrol": ((7, 3), (14, 3), (14, 8), (7, 8)),
                "bluffPatrol": ((7, 1), (15, 1), (15, 3), (7, 3)),
            },
        ),
        "wires": (
            {"sourceId": "P1", "targetId": "D1", "points": ((3, 7), (3, 5), (5, 5))},
            {"sourceId": "T1", "targetId": "L1", "points": ((11, 9), (15, 9), (15, 8), (16, 8))},
        ),
    },
    # FLOOR 2: THE DOUBLE-CROSS ARCHIVE
    {
        "id": 2,
        "code": "SECTOR 02",
        "name": "THE DOUBLE-CROSS ARCHIVE",
        "subtitle": "MIRA Insider Pact",
        "npcPrimary": "MIRA",
        "parTime": 38,
        "map": (
            "########################",
            "#....#...........#.....#",
            "#....#..#.....#........#",
            "#....#...........#.....#",
            "#.......##...##..#######",
            "#....#...........#.....#",
            "#....#...........#.....#",
            "#....#..##...##........#",
            "#....#...........#.....#",
            "#....#..#.....#..#.....#",
            "#....#...........#.....#",
            "########################",
        ),
        "spawn": (2, 2),
        "extraction": (20, 2),
        "vaultCore": {"col": 20, "row": 7, "label": "ARCHIVE CORE"},
        "comms": ({"id": "COMMS_MIRA", "col": 3, "row": 3, "npc": "MIRA", "label": "COMMS: MIRA"},),
        "plates": ({"id": "P1", "col": 3, "row": 8, "label": "P1", "controls": ("D1",)},),
        "doors": (
            {"id": "D1", "col": 5, "row": 4, "orientation": "V", "label": "D1", "requires": ("P1",)},
            {"id": "D2", "col": 17, "row": 2, "orientation": "V", "label": "D2", "requires": ("T1",)},
        ),
        "terminals": (
            {"id": "T1", "col": 11, "row": 1, "label": "T1", "controls": ("D2",)},
            {"id": "T2", "col": 15, "row": 9, "label": "T2", "controls": ("L1",)},
        ),
        "lasers": ({"id": "L1", "col": 17, "row": 7, "orientation": "V", "label": "L1", "disabledBy": ("T2",)},),
        "shards": (
            {"id": "S2_MIRA", "col": 11, "row": 10, "value": 900, "color": "mira", "isMiraShard": True, "label": "MIRA'S SHARD"},
            {"id": "S2_2", "col": 21, "row": 9, "value": 500, "color": "cyan", "label": "LEDGER SHARD"},
        ),
        "guards": (
            {
                "id": "G1",
                "name": "WARDEN G1",
                "col": 7,
                "row": 3,
                "facing": 0.0,
                "patrol": ((7, 3), (15, 3), (15, 5), (7, 5)),
            },
            {
                "id": "G2",
                "name": "WARDEN G2",
                "col": 15,
                "row": 8,
                "facing": math.pi,
                "patrol": ((15, 8), (7, 8), (7, 6), (15, 6)),
            },
        ),
        "wires": (
            {"sourceId": "P1", "targetId": "D1", "points": ((3, 8), (3, 4), (5, 4))},
            {"sourceId": "T1", "targetId": "D2", "points": ((11, 1), (16, 1), (16, 2), (17, 2))},
            {"sourceId": "T2", "targetId": "L1", "points": ((15, 9), (16, 9), (16, 7), (17, 7))},
        ),
    },
    # FLOOR 3: THE APEX BOARDROOM
    {
        "id": 3,
        "code": "SECTOR 03",
        "name": "THE APEX BOARDROOM",
        "subtitle": "Final Standoff",
        "npcPrimary": "STANDOFF",
        "parTime": 44,
        "map": (
            "########################",
            "#....#....#........#...#",
            "#....#....#..#.#.......#",
            "#..................#...#",
            "#....#....#........#####",
            "#....###.##.##.##..#####",
            "#....#....#.#...#..#####",
            "#....#....#.#...#..#####",
            "#....#....#.#####..#####",
            "#....#....#........#####",
            "#....#....#........#####",
            "########################",
        ),
        "spawn": (2, 2),
        "extraction": (21, 2),
        "vaultCore": {"col": 14, "row": 7, "label": "APEX CORE"},
        "comms": ({"id": "COMMS_STANDOFF", "col": 3, "row": 3, "npc": "STANDOFF", "label": "COMMS: STANDOFF"},),
        "plates": (
            {"id": "P1", "col": 3, "row": 8, "label": "P1", "controls": ("D1", "D3")},
            {"id": "P2", "col": 7, "row": 2, "label": "P2", "controls": ("D2", "L2")},
        ),
        "doors": (
            {"id": "D1", "col": 5, "row": 3, "orientation": "V", "label": "D1", "requires": ("P1",)},
            {"id": "D2", "col": 10, "row": 3, "orientation": "V", "label": "D2", "requires": ("P2",)},
            {"id": "D3", "col": 19, "row": 2, "orientation": "V", "label": "D3", "requires": ("P1", "T1")},
        ),
        "terminals": ({"id": "T1", "col": 8, "row": 9, "label": "T1", "controls": ("L1", "D3")},),
        "lasers": (
            {"id": "L2", "col": 8, "row": 5, "orientation": "H", "label": "L2", "disabledBy": ("P2",)},
            {"id": "L1", "col": 14, "row": 5, "orientation": "H", "label": "L1", "disabledBy": ("T1",)},
        ),
        "shards": (
            {"id": "S3_1", "col": 6, "row": 9, "value": 450, "color": "cyan", "label": "BOARD KEY"},
            {"id": "S3_2", "col": 15, "row": 6, "value": 650, "color": "amber", "label": "APEX LEDGER"},
        ),
        "guards": (
            {
                "id": "G1",
                "name": "APEX G1",
                "col": 11,
                "row": 1,
                "facing": 0.0,
                "patrol": ((11, 1), (17, 1), (17, 4), (11, 4)),
                "divertTarget": (18, 10, math.pi * 0.5),
            },
            {
                "id": "G2",
                "name": "APEX G2",
                "col": 11,
                "row": 9,
                "facing": 0.0,
                "patrol": ((11, 5), (11, 9), (17, 9), (11, 9)),
            },
            {
                "id": "G3",
                "name": "APEX G3",
                "col": 18,
                "row": 2,
                "facing": math.pi * 0.5,
                "patrol": ((18, 2), (18, 8), (17, 8), (17, 2)),
                "stallPos": (18, 8, math.pi * 0.5),
            },
        ),
        "wires": (
            {"sourceId": "P1", "targetId": "D1", "points": ((3, 8), (4, 8), (4, 3), (5, 3))},
            {"sourceId": "P1", "targetId": "D3", "points": ((3, 8), (4, 8), (4, 1), (18, 1), (19, 2))},
            {"sourceId": "P2", "targetId": "D2", "points": ((7, 2), (9, 2), (9, 3), (10, 3))},
            {"sourceId": "P2", "targetId": "L2", "points": ((7, 2), (8, 2), (8, 5))},
            {"sourceId": "T1", "targetId": "L1", "points": ((8, 9), (11, 9), (11, 4), (14, 4), (14, 5))},
            {"sourceId": "T1", "targetId": "D3", "points": ((11, 4), (18, 4), (18, 2), (19, 2))},
        ),
    },
)

for _bp in FLOOR_BLUEPRINTS:
    assert len(_bp["map"]) == GRID_ROWS
    for _row in _bp["map"]:
        assert len(_row) == GRID_COLS


def get_floor_summaries() -> list[dict]:
    return [
        {
            "index": i,
            "id": bp["id"],
            "code": bp["code"],
            "name": bp["name"],
            "subtitle": bp["subtitle"],
            "parTime": bp["parTime"],
            "guardsCount": len(bp["guards"]),
        }
        for i, bp in enumerate(FLOOR_BLUEPRINTS)
    ]


def instantiate_floor(floor_index: int) -> dict:
    bp = FLOOR_BLUEPRINTS[max(0, min(len(FLOOR_BLUEPRINTS) - 1, floor_index))]
    walls = [[1 if ch == "#" else 0 for ch in row] for row in bp["map"]]
    sx, sy = tile_center(*bp["spawn"])
    ex, ey = tile_center(*bp["extraction"])
    vx, vy = tile_center(bp["vaultCore"]["col"], bp["vaultCore"]["row"])

    def _forbid(fset: set[tuple[int, int]], c: int, r: int, rad: int = 1) -> None:
        for dr in range(-rad, rad + 1):
            for dc in range(-rad, rad + 1):
                fset.add((c + dc, r + dr))

    forbidden: set[tuple[int, int]] = set()
    _forbid(forbidden, *bp["spawn"])
    _forbid(forbidden, *bp["extraction"])
    _forbid(forbidden, bp["vaultCore"]["col"], bp["vaultCore"]["row"])
    for group in ("plates", "doors", "terminals", "lasers", "comms"):
        for item in bp[group]:
            _forbid(forbidden, item["col"], item["row"])

    guards = []
    for g in bp["guards"]:
        gx, gy = tile_center(g["col"], g["row"])
        divert = None
        if "divertTarget" in g:
            dc, dr, df = g["divertTarget"]
            dx, dy = tile_center(dc, dr)
            divert = {"x": dx, "y": dy, "facing": df}
        stall = None
        if "stallPos" in g:
            sc, sr, sf = g["stallPos"]
            stx, sty = tile_center(sc, sr)
            stall = {"x": stx, "y": sty, "facing": sf}
        guards.append({
            "id": g["id"],
            "name": g["name"],
            "x": gx,
            "y": gy,
            "prevX": gx,
            "prevY": gy,
            "vx": 0.0,
            "vy": 0.0,
            "facing": g["facing"],
            "prevFacing": g["facing"],
            "targetFacing": g["facing"],
            "stride": 0.0,
            "speedNorm": 0.0,
            "patrol": [tile_center(c, r) for (c, r) in g["patrol"]],
            "bluffPatrol": [tile_center(c, r) for (c, r) in g["bluffPatrol"]] if "bluffPatrol" in g else None,
            "divertTarget": divert,
            "stallPos": stall,
            "patrolIdx": 0,
            "waitTicks": 0,
            "state": "PATROL",
            "detection": 0.0,
            "targetX": gx,
            "targetY": gy,
            "investigateTicks": 0,
            "glanceCooldown": 300 + (g["col"] * 17) % 120,
            "glanceTicks": 0,
            "savedFacing": g["facing"],
            "barkText": "",
            "barkTicks": 0,
            "visionPoly": [],
        })

    return {
        "index": floor_index,
        "id": bp["id"],
        "code": bp["code"],
        "name": bp["name"],
        "subtitle": bp["subtitle"],
        "parTime": bp["parTime"],
        "walls": walls,
        "spawn": (sx, sy),
        "extraction": {"col": bp["extraction"][0], "row": bp["extraction"][1], "x": ex, "y": ey},
        "vaultCore": {**bp["vaultCore"], "x": vx, "y": vy, "collected": False},
        "comms": [{**c, "x": tile_center(c["col"], c["row"])[0], "y": tile_center(c["col"], c["row"])[1], "used": False} for c in bp["comms"]],
        "plates": [{**p, "x": tile_center(p["col"], p["row"])[0], "y": tile_center(p["col"], p["row"])[1], "pressed": False, "graceTicks": 0, "pressedBy": None} for p in bp["plates"]],
        "doors": [{**d, "x": tile_center(d["col"], d["row"])[0], "y": tile_center(d["col"], d["row"])[1], "open": False, "openAnim": 0.0, "overridden": False, "satisfiedCount": 0} for d in bp["doors"]],
        "terminals": [{**t, "x": tile_center(t["col"], t["row"])[0], "y": tile_center(t["col"], t["row"])[1], "hacked": False, "progress": 0.0, "backdoorTriggered": False} for t in bp["terminals"]],
        "lasers": [{**l, "x": tile_center(l["col"], l["row"])[0], "y": tile_center(l["col"], l["row"])[1], "active": True, "miraOverride": False, "forcedRearm": False} for l in bp["lasers"]],
        "shards": [{**s, "x": tile_center(s["col"], s["row"])[0], "y": tile_center(s["col"], s["row"])[1], "collected": False} for s in bp["shards"]],
        "guards": guards,
        "wires": [{"sourceId": w["sourceId"], "targetId": w["targetId"], "points": [tile_center(c, r) for (c, r) in w["points"]], "active": False} for w in bp["wires"]],
        "tripwires": [],
        "forbidden": forbidden,
    }
