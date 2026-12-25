"""Zero-Asset Procedural PCM Cyber-Noir Audio Synthesizer (pure Python stdlib + pygame.mixer).
Pre-bakes all 16 crisp cyber-synth SFX into RAM at startup -> ZERO runtime audio lag!"""

from __future__ import annotations

import array
import math
import random
import pygame

from config import VOLUME_STEPS

SAMPLE_RATE = 22050


def _osc(wave: str, phase: float) -> float:
    if wave == "sine":
        return math.sin(phase)
    if wave == "triangle":
        p = (phase / (2.0 * math.pi)) % 1.0
        return 4.0 * abs(p - 0.5) - 1.0
    if wave == "square":
        return 1.0 if math.sin(phase) >= 0.0 else -1.0
    if wave == "saw":
        p = (phase / (2.0 * math.pi)) % 1.0
        return 2.0 * p - 1.0
    return 0.0


def _mix_layers(duration: float, layers: list[dict]) -> pygame.mixer.Sound:
    n = max(1, int(SAMPLE_RATE * duration))
    buf = [0.0] * n
    rng = random.Random(42)

    for layer in layers:
        delay_n = int(SAMPLE_RATE * layer.get("delay", 0.0))
        dur_n = int(SAMPLE_RATE * layer.get("dur", duration))
        wave = layer.get("wave", "sine")
        f0 = float(layer.get("f0", 440.0))
        f1 = float(layer.get("f1", f0))
        gain = float(layer.get("gain", 0.3))
        attack = max(1, int(dur_n * layer.get("attack", 0.08)))
        phase = 0.0
        lp_state = 0.0
        cutoff = float(layer.get("lp", 0.45))

        end_n = min(n, delay_n + dur_n)
        for i in range(delay_n, end_n):
            k = i - delay_n
            frac = k / max(1, dur_n)
            env = (k / attack) if k < attack else ((1.0 - frac) ** 1.6)
            if wave == "noise":
                raw = rng.uniform(-1.0, 1.0)
                lp_state += cutoff * (raw - lp_state)
                sample = lp_state
            else:
                freq = f0 * ((f1 / max(1.0, f0)) ** frac) if f1 != f0 else f0
                phase += 2.0 * math.pi * freq / SAMPLE_RATE
                sample = _osc(wave, phase)
            buf[i] += sample * gain * env

    # Convert mono float buffer to stereo signed 16-bit PCM array
    pcm = array.array("h", [0] * (n * 2))
    for i, v in enumerate(buf):
        s = int(max(-0.98, min(0.98, v)) * 32000)
        pcm[i * 2] = s
        pcm[i * 2 + 1] = s
    return pygame.mixer.Sound(buffer=pcm.tobytes())


class CyberAudio:
    def __init__(self, settings: dict):
        self.enabled = False
        self.muted = bool(settings.get("muted", False))
        vol = settings.get("volume", 0.75)
        self.volume = float(vol) if vol in VOLUME_STEPS else 0.75
        self.sounds: dict[str, pygame.mixer.Sound] = {}
        self.last_footstep_ms = 0

        try:
            if not pygame.mixer.get_init():
                pygame.mixer.init(frequency=SAMPLE_RATE, size=-16, channels=2, buffer=512)
            pygame.mixer.set_num_channels(16)
            self._bake_all_sfx()
            self.enabled = True
            self._apply_volume()
        except Exception:
            self.enabled = False

    def _bake_all_sfx(self) -> None:
        self.sounds = {
            "ui_move": _mix_layers(0.055, [{"wave": "triangle", "f0": 840, "f1": 1080, "dur": 0.05, "gain": 0.22}]),
            "ui_confirm": _mix_layers(0.20, [
                {"wave": "sine", "f0": 523.25, "f1": 659.25, "dur": 0.09, "gain": 0.28},
                {"wave": "triangle", "f0": 783.99, "f1": 1046.5, "dur": 0.14, "delay": 0.045, "gain": 0.26},
            ]),
            "ui_cancel": _mix_layers(0.13, [{"wave": "saw", "f0": 360, "f1": 175, "dur": 0.12, "gain": 0.18}]),
            "footstep": _mix_layers(0.06, [
                {"wave": "sine", "f0": 105, "f1": 48, "dur": 0.055, "gain": 0.14},
                {"wave": "noise", "dur": 0.04, "gain": 0.09, "lp": 0.25},
            ]),
            "footstep_sprint": _mix_layers(0.065, [
                {"wave": "sine", "f0": 132, "f1": 54, "dur": 0.06, "gain": 0.22},
                {"wave": "noise", "dur": 0.045, "gain": 0.14, "lp": 0.38},
            ]),
            "plate_on": _mix_layers(0.20, [
                {"wave": "triangle", "f0": 155, "f1": 340, "dur": 0.16, "gain": 0.30},
                {"wave": "sine", "f0": 440, "f1": 660, "dur": 0.14, "delay": 0.04, "gain": 0.22},
            ]),
            "plate_off": _mix_layers(0.16, [{"wave": "triangle", "f0": 310, "f1": 130, "dur": 0.15, "gain": 0.24}]),
            "hack_tick": _mix_layers(0.045, [{"wave": "square", "f0": 1080, "f1": 1240, "dur": 0.04, "gain": 0.14}]),
            "hack_done": _mix_layers(0.45, [
                {"wave": "triangle", "f0": 523.25, "dur": 0.10, "delay": 0.00, "gain": 0.26},
                {"wave": "triangle", "f0": 659.25, "dur": 0.10, "delay": 0.06, "gain": 0.26},
                {"wave": "triangle", "f0": 783.99, "dur": 0.12, "delay": 0.12, "gain": 0.26},
                {"wave": "sine", "f0": 1046.5, "dur": 0.24, "delay": 0.18, "gain": 0.30},
            ]),
            "decoy": _mix_layers(0.38, [
                {"wave": "sine", "f0": 1480, "f1": 1180, "dur": 0.18, "gain": 0.30},
                {"wave": "sine", "f0": 1480, "f1": 980, "dur": 0.22, "delay": 0.14, "gain": 0.18},
            ]),
            "loot": _mix_layers(0.46, [
                {"wave": "sine", "f0": 880, "dur": 0.12, "delay": 0.00, "gain": 0.25},
                {"wave": "sine", "f0": 1108.73, "dur": 0.14, "delay": 0.055, "gain": 0.25},
                {"wave": "sine", "f0": 1318.51, "dur": 0.18, "delay": 0.11, "gain": 0.26},
                {"wave": "triangle", "f0": 1760, "dur": 0.26, "delay": 0.165, "gain": 0.22},
            ]),
            "suspicion": _mix_layers(0.24, [
                {"wave": "triangle", "f0": 270, "f1": 380, "dur": 0.16, "gain": 0.26},
                {"wave": "sine", "f0": 410, "f1": 440, "dur": 0.12, "delay": 0.09, "gain": 0.18},
            ]),
            "alert": _mix_layers(0.38, [
                {"wave": "saw", "f0": 640, "f1": 480, "dur": 0.14, "delay": 0.00, "gain": 0.26},
                {"wave": "saw", "f0": 640, "f1": 460, "dur": 0.18, "delay": 0.17, "gain": 0.26},
            ]),
            "clone_shatter": _mix_layers(0.32, [
                {"wave": "noise", "dur": 0.28, "gain": 0.32, "lp": 0.65},
                {"wave": "saw", "f0": 980, "f1": 140, "dur": 0.26, "gain": 0.25},
                {"wave": "square", "f0": 640, "f1": 220, "dur": 0.16, "delay": 0.05, "gain": 0.16},
            ]),
            "rewind": _mix_layers(0.62, [
                {"wave": "noise", "dur": 0.56, "gain": 0.20, "lp": 0.55},
                {"wave": "saw", "f0": 190, "f1": 960, "dur": 0.28, "delay": 0.0, "gain": 0.22},
                {"wave": "saw", "f0": 960, "f1": 150, "dur": 0.30, "delay": 0.26, "gain": 0.22},
                {"wave": "sine", "f0": 420, "f1": 1240, "dur": 0.18, "delay": 0.12, "gain": 0.16},
            ]),
            "betrayal": _mix_layers(0.58, [
                {"wave": "saw", "f0": 146.83, "f1": 138.59, "dur": 0.52, "gain": 0.30},
                {"wave": "saw", "f0": 155.56, "f1": 130.81, "dur": 0.54, "delay": 0.02, "gain": 0.24},
                {"wave": "noise", "dur": 0.22, "delay": 0.06, "gain": 0.22, "lp": 0.50},
            ]),
            "victory": _mix_layers(0.95, [
                {"wave": "sine", "f0": 220.0, "dur": 0.70, "delay": 0.00, "gain": 0.26},
                {"wave": "triangle", "f0": 440.0, "dur": 0.48, "delay": 0.00, "gain": 0.20},
                {"wave": "triangle", "f0": 523.25, "dur": 0.48, "delay": 0.075, "gain": 0.20},
                {"wave": "triangle", "f0": 659.25, "dur": 0.48, "delay": 0.15, "gain": 0.20},
                {"wave": "triangle", "f0": 783.99, "dur": 0.48, "delay": 0.225, "gain": 0.20},
                {"wave": "triangle", "f0": 987.77, "dur": 0.50, "delay": 0.30, "gain": 0.20},
                {"wave": "sine", "f0": 1318.51, "dur": 0.52, "delay": 0.375, "gain": 0.22},
            ]),
        }

    def _apply_volume(self) -> None:
        if not self.enabled:
            return
        v = 0.0 if self.muted else self.volume
        for snd in self.sounds.values():
            snd.set_volume(v)

    def set_muted(self, muted: bool) -> None:
        self.muted = bool(muted)
        self._apply_volume()

    def set_volume(self, volume: float) -> None:
        self.volume = float(volume) if volume in VOLUME_STEPS else 0.75
        self._apply_volume()

    def play(self, name: str, sprint: bool = False) -> None:
        if not self.enabled or self.muted:
            return
        if name == "footstep":
            now = pygame.time.get_ticks()
            if now - self.last_footstep_ms < (155 if sprint else 245):
                return
            self.last_footstep_ms = now
            key = "footstep_sprint" if sprint else "footstep"
        else:
            key = name
        snd = self.sounds.get(key)
        if snd is not None:
            snd.play()
