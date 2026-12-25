"""60 SECONDS TO BETRAYAL — Native Python (pygame-ce / SDL2) Entry Point.
Hardware-accelerated VSync display, fixed 60Hz deterministic simulation + smooth
sub-frame interpolation, responsive keyboard/mouse controls, zero lag."""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path

# Ensure sibling modules resolve cleanly regardless of current working directory
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pygame

from audio import CyberAudio
from config import (
    CANVAS_H,
    CANVAS_W,
    FIXED_DT,
    GAME_TITLE,
    MAX_FRAME_DT,
    STATE_BRIEFING,
    STATE_DIALOGUE,
    STATE_FAILED,
    STATE_FLOOR_SELECT,
    STATE_PAUSED,
    STATE_PLAYING,
    STATE_TITLE,
    STATE_VICTORY,
)
from engine import GameEngine
from renderer import GameRenderer
from storage import SaveManager
from textures import TextureAtlas


def create_display(fullscreen: bool) -> pygame.Surface:
    flags = pygame.SCALED | pygame.DOUBLEBUF
    if fullscreen:
        flags |= pygame.FULLSCREEN
    try:
        return pygame.display.set_mode((CANVAS_W, CANVAS_H), flags, vsync=1)
    except pygame.error:
        return pygame.display.set_mode((CANVAS_W, CANVAS_H), flags)


def handle_button(btn: dict, engine: GameEngine, save: SaveManager, audio: CyberAudio, toggle_fs) -> None:
    bid = btn["id"]
    data = btn["data"]
    if bid == "TITLE_START":
        engine.start_floor(0)
    elif bid == "TITLE_FLOORS":
        engine.open_floor_select()
    elif bid == "TITLE_SETTINGS":
        engine.prev_state_before_pause = STATE_TITLE
        engine.state = STATE_PAUSED
        audio.play("ui_confirm")
    elif bid == "FLOOR_BACK":
        engine.go_to_title()
    elif bid.startswith("FLOOR_"):
        engine.start_floor(data["floorIndex"])
    elif bid.startswith("DLG_CHOICE_"):
        engine.select_dialogue_choice(data["choiceIndex"])
    elif bid == "HUD_PAUSE":
        engine.pause_game()
    elif bid == "PAUSE_RESUME":
        engine.resume_game()
    elif bid == "PAUSE_RESTART":
        engine.start_floor(engine.floor_index)
    elif bid == "PAUSE_TITLE":
        engine.go_to_title()
    elif bid == "SET_MUTE":
        nm = not save.data["settings"]["muted"]
        save.update_settings(muted=nm)
        audio.set_muted(nm)
        if not nm:
            audio.play("ui_confirm")
    elif bid.startswith("SET_VOL_"):
        vol = data["volume"]
        save.update_settings(volume=vol, muted=False)
        audio.set_muted(False)
        audio.set_volume(vol)
        audio.play("ui_confirm")
    elif bid == "SET_FULLSCREEN":
        toggle_fs()
        audio.play("ui_confirm")
    elif bid == "SET_COLORBLIND":
        save.update_settings(colorblind=not save.data["settings"]["colorblind"])
        audio.play("ui_confirm")
    elif bid == "SET_REDUCED":
        save.update_settings(reducedMotion=not save.data["settings"]["reducedMotion"])
        audio.play("ui_confirm")
    elif bid == "SET_FPS":
        save.update_settings(showFps=not save.data["settings"]["showFps"])
        audio.play("ui_confirm")
    elif bid == "VIC_NEXT":
        engine.start_floor(engine.floor_index + 1)
    elif bid in ("VIC_REPLAY", "FAIL_RETRY"):
        engine.start_floor(engine.floor_index)
    elif bid in ("VIC_FLOORS", "FAIL_FLOORS"):
        engine.open_floor_select()


def run_smoke_test(screenshot_path: str | None = None) -> int:
    """Headless deterministic gameplay + rendering benchmark to verify zero crashes & ultra-low frame time."""
    os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
    os.environ.setdefault("SDL_AUDIODRIVER", "dummy")
    pygame.init()
    screen = pygame.display.set_mode((CANVAS_W, CANVAS_H))
    save = SaveManager()
    audio = CyberAudio(save.data["settings"])
    tex = TextureAtlas()
    engine = GameEngine(audio, save)
    renderer = GameRenderer(screen, tex)

    # 1. Title -> Floor 1 Briefing -> Audit -> Playing
    renderer.render(engine, 1.0, 60.0)
    engine.start_floor(0)
    assert engine.state == STATE_BRIEFING
    renderer.render(engine, 1.0, 60.0)
    engine.select_dialogue_choice(1)
    assert engine.state == STATE_PLAYING

    # 2. Smooth realistic movement down-right onto Plate P1 (x~168, y~360 from spawn 120,120)
    start_x, start_y = engine.player["x"], engine.player["y"]
    speeds = []
    for i in range(95):
        inp = {"moveX": 0.25 if i < 20 else 0.0, "moveY": 1.0 if i < 82 else 0.0, "sprint": i < 70, "use": False, "decoy": False, "rewindPressed": False}
        engine.step(inp)
        speeds.append((engine.player["vx"] ** 2 + engine.player["vy"] ** 2) ** 0.5)

    assert engine.player["y"] > start_y + 180.0, "Player failed to move smoothly south!"
    assert max(speeds) > 220.0 and speeds[1] < speeds[10], "Acceleration inertia curve failed!"
    d1 = next(d for d in engine.floor["doors"] if d["id"] == "D1")
    p1 = next(p for p in engine.floor["plates"] if p["id"] == "P1")
    print(f"SMOKE_MOVE: start=({start_x:.1f},{start_y:.1f}) -> end=({engine.player['x']:.1f},{engine.player['y']:.1f}) peak_spd={max(speeds):.1f}px/s P1_pressed={p1['pressed']} D1_open={d1['open']}")

    # 3. Trigger Chrono-Rewind -> Loop 2 -> Ghost Clone #1 active
    engine.step({"moveX": 0.0, "moveY": 0.0, "sprint": False, "use": False, "decoy": False, "rewindPressed": True})
    assert engine.state == "REWINDING"
    for _ in range(45):
        engine.step({"moveX": 0.0, "moveY": 0.0, "sprint": False, "use": False, "decoy": False, "rewindPressed": False})
    assert engine.state == STATE_PLAYING and engine.loop_number == 2 and len(engine.active_clones) == 1

    # 4. Benchmark 180 full live frames (simulation + rendering)
    t0 = time.perf_counter()
    for i in range(180):
        engine.step({"moveX": 1.0 if i < 25 else 0.0, "moveY": 0.4 if i < 25 else 0.0, "sprint": True, "use": False, "decoy": (i == 30), "rewindPressed": False})
        renderer.render(engine, 0.5, 60.0)
    elapsed = time.perf_counter() - t0
    avg_ms = (elapsed / 180.0) * 1000.0
    max_fps = 1000.0 / max(0.01, avg_ms)

    if screenshot_path:
        pygame.image.save(screen, screenshot_path)

    print(f"SMOKE_BENCHMARK: 180 frames in {elapsed*1000:.1f}ms -> avg {avg_ms:.2f}ms/frame (~{max_fps:.0f} FPS theoretical headroom)")
    print(f"SMOKE_CLONE: loop={engine.loop_number} dejaVu={engine.deja_vu:.0f}% clone1_pos=({engine.active_clones[0]['x']:.1f},{engine.active_clones[0]['y']:.1f})")
    pygame.quit()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="60 SECONDS TO BETRAYAL — Native Python Edition")
    parser.add_argument("--smoke-test", action="store_true", help="Run headless physics + FPS benchmark and exit")
    parser.add_argument("--screenshot", type=str, default=None, help="Save screenshot during --smoke-test")
    args = parser.parse_args()

    if args.smoke_test:
        return run_smoke_test(args.screenshot)

    pygame.init()
    pygame.display.set_caption(GAME_TITLE)

    # Set window icon from generated PWA icon if present
    icon_path = Path(__file__).resolve().parent / "app" / "icons" / "icon-192.png"
    if icon_path.is_file():
        try:
            pygame.display.set_icon(pygame.image.load(str(icon_path)))
        except Exception:
            pass

    save = SaveManager()
    audio = CyberAudio(save.data["settings"])
    fullscreen = bool(save.data["settings"].get("fullscreen", False))
    screen = create_display(fullscreen)
    textures = TextureAtlas()
    engine = GameEngine(audio, save)
    renderer = GameRenderer(screen, textures)

    def toggle_fullscreen() -> None:
        nonlocal fullscreen, screen
        fullscreen = not fullscreen
        save.update_settings(fullscreen=fullscreen)
        screen = create_display(fullscreen)
        renderer.screen = screen

    clock = pygame.time.Clock()
    accumulator = 0.0
    last_time = time.perf_counter()
    rewind_queued = False
    running = True
    smooth_fps = 60.0

    while running:
        now = time.perf_counter()
        dt = min(MAX_FRAME_DT, max(0.0, now - last_time))
        last_time = now
        if dt > 0.0001:
            smooth_fps = smooth_fps * 0.92 + (1.0 / dt) * 0.08
        accumulator += dt

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
            elif event.type == pygame.MOUSEMOTION:
                hit = renderer.set_hover(*event.pos)
                pygame.mouse.set_cursor(pygame.SYSTEM_CURSOR_HAND if hit else pygame.SYSTEM_CURSOR_ARROW)
            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                hit = renderer.hit_test(*event.pos)
                if hit:
                    handle_button(hit, engine, save, audio, toggle_fullscreen)
            elif event.type == pygame.KEYDOWN:
                k = event.key
                if k == pygame.K_F11:
                    toggle_fullscreen()
                elif k in (pygame.K_p, pygame.K_ESCAPE):
                    if engine.state in (STATE_PLAYING, STATE_DIALOGUE):
                        engine.pause_game()
                    elif engine.state == STATE_PAUSED:
                        engine.resume_game()
                    elif engine.state == STATE_FLOOR_SELECT and k == pygame.K_ESCAPE:
                        engine.go_to_title()
                elif engine.state == STATE_TITLE and k in (pygame.K_RETURN, pygame.K_SPACE):
                    engine.start_floor(0)
                elif engine.state == STATE_FLOOR_SELECT:
                    if k == pygame.K_1:
                        engine.start_floor(0)
                    elif k == pygame.K_2:
                        engine.start_floor(1)
                    elif k == pygame.K_3:
                        engine.start_floor(2)
                elif engine.state in (STATE_BRIEFING, STATE_DIALOGUE):
                    if k == pygame.K_1:
                        engine.select_dialogue_choice(0)
                    elif k == pygame.K_2:
                        engine.select_dialogue_choice(1)
                    elif k == pygame.K_3:
                        engine.select_dialogue_choice(2)
                elif engine.state == STATE_VICTORY and k == pygame.K_RETURN:
                    if engine.victory_summary and engine.victory_summary["hasNextFloor"]:
                        engine.start_floor(engine.floor_index + 1)
                    else:
                        engine.start_floor(engine.floor_index)
                elif engine.state == STATE_FAILED and k in (pygame.K_RETURN, pygame.K_r):
                    engine.start_floor(engine.floor_index)
                elif engine.state == STATE_PLAYING and k == pygame.K_r:
                    rewind_queued = True

        # Poll hardware keyboard state cleanly
        keys = pygame.key.get_pressed()
        mx = float((1 if (keys[pygame.K_d] or keys[pygame.K_RIGHT]) else 0) - (1 if (keys[pygame.K_a] or keys[pygame.K_LEFT]) else 0))
        my = float((1 if (keys[pygame.K_s] or keys[pygame.K_DOWN]) else 0) - (1 if (keys[pygame.K_w] or keys[pygame.K_UP]) else 0))
        if mx != 0.0 and my != 0.0:
            mx *= 0.70710678
            my *= 0.70710678

        sprint = bool(keys[pygame.K_LSHIFT] or keys[pygame.K_RSHIFT])
        use = bool(keys[pygame.K_e] or keys[pygame.K_SPACE])
        decoy = bool(keys[pygame.K_q])

        # Fixed-timestep 60Hz deterministic simulation
        while accumulator >= FIXED_DT:
            engine.step({
                "moveX": mx,
                "moveY": my,
                "sprint": sprint,
                "use": use,
                "decoy": decoy,
                "rewindPressed": rewind_queued,
            })
            rewind_queued = False
            accumulator -= FIXED_DT

        # Sub-frame render interpolation alpha (0..1) -> butter-smooth motion at any Hz!
        alpha = accumulator / FIXED_DT
        renderer.render(engine, alpha, smooth_fps)
        pygame.display.flip()
        clock.tick(120)

    pygame.quit()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
