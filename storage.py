"""Hardened JSON persistence with strict schema validation and SHA-256 integrity verification."""

from __future__ import annotations

import hashlib
import hmac
import json
from pathlib import Path

from config import ENDING_IDS, VOLUME_STEPS

SAVE_PATH = Path(__file__).resolve().parent / "save_data.json"
INTEGRITY_SALT = "CHRONO::60S_BETRAYAL::PY::V1::9F3A7C"
SAVE_VERSION = 1


def create_default_save() -> dict:
    return {
        "version": SAVE_VERSION,
        "settings": {
            "muted": False,
            "volume": 0.75,
            "colorblind": False,
            "reducedMotion": False,
            "fullscreen": False,
            "showFps": True,
        },
        "progress": {
            "unlockedFloor": 1,
            "bestScores": [0, 0, 0],
            "bestTimes": [0.0, 0.0, 0.0],
            "endingsUnlocked": [],
            "totalRewinds": 0,
            "totalHeistsWon": 0,
        },
        "mindsetTotals": {
            "trust": 0,
            "paranoia": 0,
            "deception": 0,
            "ruthless": 0,
            "solo": 0,
        },
    }


def _is_int(v, lo: int, hi: int) -> bool:
    return type(v) is int and lo <= v <= hi


def _is_num(v, lo: float, hi: float) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and lo <= float(v) <= hi


def _validate_payload(raw) -> dict | None:
    if not isinstance(raw, dict) or raw.get("version") != SAVE_VERSION:
        return None
    s = raw.get("settings")
    p = raw.get("progress")
    m = raw.get("mindsetTotals")
    if not (isinstance(s, dict) and isinstance(p, dict) and isinstance(m, dict)):
        return None

    if not isinstance(s.get("muted"), bool):
        return None
    if s.get("volume") not in VOLUME_STEPS:
        return None
    if not isinstance(s.get("colorblind"), bool):
        return None
    if not isinstance(s.get("reducedMotion"), bool):
        return None
    if not isinstance(s.get("fullscreen"), bool):
        return None
    if not isinstance(s.get("showFps"), bool):
        return None

    if not _is_int(p.get("unlockedFloor"), 1, 3):
        return None
    scores = p.get("bestScores")
    times = p.get("bestTimes")
    endings = p.get("endingsUnlocked")
    if not (isinstance(scores, list) and len(scores) == 3 and all(_is_int(n, 0, 9999999) for n in scores)):
        return None
    if not (isinstance(times, list) and len(times) == 3 and all(_is_num(n, 0.0, 60.0) for n in times)):
        return None
    if not (
        isinstance(endings, list)
        and len(endings) <= len(ENDING_IDS)
        and all(isinstance(e, str) and e in ENDING_IDS for e in endings)
    ):
        return None
    if not _is_int(p.get("totalRewinds"), 0, 999999):
        return None
    if not _is_int(p.get("totalHeistsWon"), 0, 999999):
        return None

    m_keys = ("trust", "paranoia", "deception", "ruthless", "solo")
    for k in m_keys:
        if not _is_int(m.get(k), -5000, 5000):
            return None

    return {
        "version": SAVE_VERSION,
        "settings": {
            "muted": s["muted"],
            "volume": float(s["volume"]),
            "colorblind": s["colorblind"],
            "reducedMotion": s["reducedMotion"],
            "fullscreen": s["fullscreen"],
            "showFps": s["showFps"],
        },
        "progress": {
            "unlockedFloor": p["unlockedFloor"],
            "bestScores": [int(x) for x in scores],
            "bestTimes": [round(float(x), 2) for x in times],
            "endingsUnlocked": list(dict.fromkeys(endings)),
            "totalRewinds": p["totalRewinds"],
            "totalHeistsWon": p["totalHeistsWon"],
        },
        "mindsetTotals": {k: int(m[k]) for k in m_keys},
    }


def _compute_sig(payload: dict) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256((INTEGRITY_SALT + canonical).encode("utf-8")).hexdigest()


class SaveManager:
    def __init__(self, path: Path = SAVE_PATH):
        self.path = path
        self.was_reset = False
        self.data = self.load()

    def load(self) -> dict:
        try:
            if not self.path.is_file():
                fresh = create_default_save()
                self.save(fresh)
                return fresh
            raw_text = self.path.read_text(encoding="utf-8")
            if len(raw_text) > 16384:
                raise ValueError("Oversized save")
            envelope = json.loads(raw_text)
            if not isinstance(envelope, dict):
                raise ValueError("Malformed save")
            sig = envelope.get("sig")
            payload = _validate_payload(envelope.get("payload"))
            if not isinstance(sig, str) or payload is None:
                raise ValueError("Invalid schema")
            expected = _compute_sig(payload)
            if not hmac.compare_digest(sig, expected):
                raise ValueError("Signature mismatch")
            return payload
        except Exception:
            self.was_reset = True
            fresh = create_default_save()
            self.save(fresh)
            return fresh

    def save(self, next_data: dict | None = None) -> None:
        validated = _validate_payload(next_data if next_data is not None else self.data) or create_default_save()
        self.data = validated
        try:
            envelope = {"payload": validated, "sig": _compute_sig(validated)}
            self.path.write_text(json.dumps(envelope, indent=2), encoding="utf-8")
        except OSError:
            pass

    def update_settings(self, **patch) -> None:
        self.data["settings"].update(patch)
        self.save()

    def record_rewind(self) -> None:
        self.data["progress"]["totalRewinds"] = min(999999, self.data["progress"]["totalRewinds"] + 1)
        self.save()

    def record_victory(self, floor_idx: int, score: int, elapsed_sec: float, ending_id: str, mindset_delta: dict) -> None:
        idx = max(0, min(2, floor_idx))
        p = self.data["progress"]
        p["bestScores"][idx] = max(p["bestScores"][idx], int(round(score)))
        clamped_t = max(0.01, min(60.0, round(float(elapsed_sec), 2)))
        p["bestTimes"][idx] = clamped_t if p["bestTimes"][idx] == 0 else min(p["bestTimes"][idx], clamped_t)
        p["unlockedFloor"] = min(3, max(p["unlockedFloor"], idx + 2))
        if ending_id in ENDING_IDS and ending_id not in p["endingsUnlocked"]:
            p["endingsUnlocked"].append(ending_id)
        p["totalHeistsWon"] = min(999999, p["totalHeistsWon"] + 1)
        m = self.data["mindsetTotals"]
        for k in m:
            m[k] = max(-5000, min(5000, int(m[k] + mindset_delta.get(k, 0))))
        self.save()
