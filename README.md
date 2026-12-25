# 60 SECONDS TO BETRAYAL

A zero-dependency, installable **Mobile + PC Progressive Web App (PWA)** Cyber-Noir Time-Loop Stealth Heist & Psychological Mind-Games game built with pure HTML5 Canvas, modern ES Modules JavaScript, CSS3, Web Audio API synthesis, and a stdlib Python Wi-Fi launcher.

---

## Quick Start (Zero npm, Zero Build Step)

### Windows 1-Click Launch
- **Native Python Desktop Game**: Double-click **`PLAY_PYTHON_GAME.bat`** or run `python main.py`
- **Web + Mobile Wi-Fi PWA**: Double-click **`LAUNCH_APP.bat`** or run `python serve_app.py`

The launcher prints both:
- **PC URL**: `http://localhost:8080`
- **Mobile Wi-Fi URL**: `http://<YOUR-LAN-IP>:8080`

### Install on Mobile & PC (Offline PWA)
- **Android / Desktop Chrome / Edge**: Open the URL and tap **`INSTALL APP TO DEVICE`** on the Title Screen (or browser Install icon).
- **iOS Safari**: Open the Mobile Wi-Fi URL in Safari, tap **Share -> Add to Home Screen**.
- Cached by `app/sw.js` for **100% offline play**.

---

## Core Mechanics

1. **60.00-Second Chrono Loops (5 Charges -> Up to 4 Ghost Clones)**
   - Every heist loop runs deterministically at 60Hz (`3600` ticks).
   - Tap **REWIND** or press **`R`** (or get caught by a guard, laser, or tripwire) to trigger a VHS Chrono-Rewind and lock your previous run as a holographic **Ghost Clone (#1–#4)**.
   - Past Ghost Clones replay frame-by-frame simultaneously — holding pressure plates, hacking terminals, tossing decoy pings, and serving as live bait.
2. **Adaptive Deja Vu AI (0–100%)**
   - **`>= 35%`**: Guards periodically glance behind them (`"Checking six..."`) and detect targets faster.
   - **`>= 65%`**: Guards remember and ignore repeated decoy spots (`"Not falling for that spot twice..."`).
   - **Loops 3–5 + `>= 45%`**: Disarmable red-diamond **Chrono-Tripwires** deploy along your most-walked clone corridors (never blocking spawn, extraction, switches, terminals, or doors).
   - Shattering a Ghost Clone spikes Deja Vu **`+15%`**.
3. **Psychological Mindset & Betrayal System (4 Endings)**
   - Read psychological **MINDSET CUE** tells from **VEX** (broker) and **MIRA** (insider security officer) during Briefings and live **Comms Booths**.
   - Unlock all 4 endings (**THE GHOST SYNDICATE**, **COLD MASTERMIND**, **PHANTOM ARCHITECT**, **RUTHLESS OPERATOR**) and review your **Mindset Profile** + **60-Second Timeline Sync Breakdown**.

---

## Controls

| Action | PC Keyboard / Mouse | Mobile Touch Deck |
|---|---|---|
| Move | `W A S D` / Arrow Keys | Left Virtual Joystick (Analog) |
| Sprint | Hold `Shift` | Hold `SPRINT` |
| Hack / Disarm / Comms | Hold or Tap `E` / `Space` | `USE` (lights emerald near interactables) |
| Decoy Ping | `Q` | `DECOY` (live cooldown readout) |
| Chrono-Rewind | `R` | `REWIND` |
| Dialogue Choices | `1`, `2`, `3` or Click | Tap Choice Card |
| Pause & Settings | `P` / `Esc` or Top-Right `\|\|` | `\|\| PAUSE` or Top-Right `\|\|` |

---

## Project Structure

```text
main.py                   # Native Python (pygame-ce / SDL2) game entry point
config.py, storage.py, audio.py, textures.py, levels.py, dialogue.py, engine.py, renderer.py
PLAY_PYTHON_GAME.bat      # 1-click Native Python desktop launcher
serve_app.py              # Zero-dependency secure PWA & Wi-Fi HTTP server
LAUNCH_APP.bat            # 1-click Windows PWA launcher
README.md                 # Documentation
app/                      # Complete Mobile + PC Installable Web PWA
  index.html              # Responsive PWA viewport & touch deck markup
  styles.css              # Portrait Cyber-Deck & Landscape corner-overlay styles
  manifest.webmanifest    # Standalone PWA manifest
  sw.js                   # Offline cache Service Worker
  icons/
    icon-192.png          # Procedurally generated cyber-noir PWA icon
    icon-512.png          # High-res maskable PWA icon
    apple-touch-icon.png  # iOS home screen icon (180x180)
  js/
    config.js             # Constants, palette, FSM states, clone & ending tables
    storage.js            # Schema-validated localStorage + pure-JS SHA-256 hash
    audio.js              # 16 procedural Web Audio API cyber-synth SFX
    textures.js           # Procedural offscreen tiles, 2.5D walls, portraits & blooms
    levels.js             # 3 immutable, guaranteed-solvable 24x12 heist floors
    dialogue.js           # VEX/MIRA briefings, live Comms, Mindset Cues & endings
    engine.js             # Fixed-timestep 60Hz sim, Ghost Clones, collision & AI
    renderer.js           # 1280x720 Cyber-Noir Canvas renderer & UI screens
    main.js               # Accumulator loop, multi-touch gamepad & PWA hooks
```
