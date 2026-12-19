**Play live on GitHub Pages:** https://helisz.github.io/Top-Gun-Demo/

# PACIFIC SKIES // Top-Gun-Demo

An *Ace Combat*-inspired arcade 3D air combat web game built with **React 19, TypeScript, Vite 7, and Three.js (WebGL)**. Set in a fictional 2032 Pacific Strait conflict, players can fly either the **J-20X Mighty Dragon** (`PLAAF // Azure Dragon Sq.`) or the **F-22X Raptor II** (`USAF // Thunderhawk Sq.`) against an opposing 3-ship flight led by an ace pilot.

## Features (Phase 0 + Phase 1 MVP)

- **Arcade-Sim 6DOF Flight Physics**: Switch between **Novice** (auto-leveling) and **Expert** (full quaternion 6DOF roll/pitch/yaw) control modes, with afterburner/airbrake, slope energy gain/loss, and soft altitude/boundary recovery.
- **Unified Multi-Device Controls**: Keyboard, Mouse aim-assist, Gamepad API, and mobile touch controls (`nipplejs` virtual joystick + tactical action buttons).
- **Combat & Bot AI**: Forward-cone missile lock-on with tracking missiles, gun lead-indicator reticle, terrain pull-up priority, missile evasion, and lead-pursuit AI.
- **Procedural 3D Visuals & Post-Processing**: Distinct J-20X (canard delta) and F-22X (diamond wing) stealth fighter geometries, Pacific twilight sky dome, ocean grid, layered clouds, explosion/smoke VFX pool, and `postprocessing` + `N8AO` quality tiers (`LOW` / `MED` / `HIGH`).
- **GLTF/GLB Model Pipeline**: Ready-to-use external model loader with automatic fallback to procedural jets.
- **Procedural Web Audio**: Dynamic turbine hum, gunshots, missile launch whoosh, lock-on tones, hit impacts, explosions, and missile alert chirps.
- **Tactical HUD**: Target lock boxes, off-screen direction arrows, gun lead pip, speed/altitude tapes, heading bar, radar, radio subtitles, and hull/missile gauges.

## Controls

| Input | Action |
|---|---|
| `W` `S` / `↑` `↓` | Pitch up / down |
| `A` `D` / `←` `→` | Bank / roll left / right |
| `Q` `E` | Rudder yaw |
| `Shift` | Afterburner boost |
| `C` / `Ctrl` | Airbrake (hold with turn for **High-G Turn**) |
| `Space` / Left Click | Machine gun |
| `F` / `M` / Right Click | Fire homing missile |
| `G` / `B` | Fire Special Weapon (`QAAM` / `AGM`) |
| `X` / `R` | Deploy countermeasure flares |
| `V` | Toggle camera view (Chase / HUD View) |
| `T` / `Tab` | Cycle primary target |
| `P` / `Esc` | Pause menu (Invert Y-Axis, Sensitivity, Camera, Lighting, Graphics, Fullscreen, Audio) |
| Gamepad / Touch | Auto-detected (Left stick steer, triggers throttle, face/shoulder buttons fire/SPW/flare) |

## Tech Stack

- React 19, TypeScript, Vite 7
- Three.js (WebGL) + `postprocessing` + `n8ao`
- Custom GLSL ocean wave & sky dome shaders
- Web Audio API (turbine, airspeed wind rush, weapons, radio chirp, stings)
- `nipplejs` mobile touch joystick
- GLTF/GLB loader (`GLTFLoader`)
- Vitest unit testing

## Development

```bash
npm install
npm run dev
```

## Testing & Build

```bash
npm test          # Run headless Vitest suite
npm run typecheck # TypeScript type check (tsc --noEmit)
npm run build     # Type check + production Vite build
```

## Roadmap

- **Phase 0**: Project scaffolding, fixed-timestep loop, unified input layer, CI build/test ✅
- **Phase 1 (MVP)**: Playable dogfight, procedural jets, VFX, audio, HUD, touch/gamepad support ✅
- **Phase 2**: Invert Y-Axis option, High-G turns, flares, first-person HUD/cockpit camera, closing-rate PN missile guidance & Pause settings ✅
- **Phase 3**: Animated GLSL ocean shader, brightened Day/Sunset lighting presets, enhanced Web Audio mixer (wind rush, radio chirp, victory sting) & optimized J-20 GLB model (landing gear removed, `2.2 MB` Meshopt/WebP) ✅
- **Phase 4**: Multi-mission system (`OP 01` Dogfight, `OP 02` Naval Strike, `OP 03` Sunset Boss), Special Weapons (`QAAM` / `AGM`), S/A/B/C ranking & `localStorage` save data ✅
- **Phase 5**: Adaptive FPS quality guard, Gamepad haptics, mobile safe-area Insets, portrait orientation hint, HUD afterburner/low-hull edge FX & expanded Vitest coverage ✅
