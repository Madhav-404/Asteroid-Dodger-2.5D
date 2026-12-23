# Crazy Frog Rider 2.5D

Ride an electric-lime hover-bike down a glowing **Neon Synth-Swamp** 2.5D corridor! Dodge hot-magenta and hazard-amber obstacles, snag **Golden Flies** to chain combos, earn **Near-Miss** bonuses, and blast through hazards with **Nitro Boost**.

## Features
- **Neon Synth-Swamp 2.5D Engine:** Custom 3D-to-2D perspective track (`#0B0914` void, `#1A103C` track grid with `#00F0FF` glow lines), dynamic FOV speed warp, speed lines, and hover-bike thruster trails.
- **Stylized Frog Hover-Bike Rider:** Visibly tilts/banks when steering left or right (integrating `character.png` with a built-in neon vector fallback).
- **Golden Flies & Combo Multiplier:** Collect buzzing `#FFB800` golden flies to build up to a **10x** score combo and refill Nitro fuel.
- **Near-Miss Bonus:** Narrowly dodge incoming hazards to trigger **`+50 NEAR MISS!`** floating popups and neon flashes.
- **Power-Ups:**
  - **Bubble Shield** — absorbs 1 hit without losing a heart.
  - **Nitro Boost** — temporary speed surge, speed lines, obstacle-smashing invincibility, and full Nitro refill.
- **Audio:** Lightweight Web Audio API sound effects (collect, near-miss, boost, shield pop, crash) plus looping background music (`music.mp3`) with a mute/unmute toggle in the HUD.
- **Persistence:** Saves your **High Score** and top leaderboard runs in `localStorage`.
- **Desktop + Mobile Ready:** Full responsive layout with touch-and-drag steering and translucent on-screen controls for phones/tablets.

## Controls
### Desktop
- **`WASD` / Arrow Keys (`← ↑ ↓ →`)**: Steer hover-bike
- **`Space`**: Nitro Boost
- **`P` / `Esc`**: Pause / Resume
- **`M`**: Mute / Unmute audio

### Mobile / Touch
- **Drag / Swipe** anywhere on the track to steer smoothly
- Use the translucent on-screen **`◀` / `▶`** and **`NITRO`** buttons (automatically shown on touch devices)

## Run Locally or Deploy
Open `index.html` in a browser (or deploy directly as a static site on Vercel). No build step or frameworks required.
