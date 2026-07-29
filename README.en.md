[한국어](README.md) | English

# Ref. 57260 — 3D Interactive Watch

A web-based 3D interactive pocket watch modeled after the Vacheron Constantin Ref. 57260 (2015, 57 complications, 2,826 parts). All 57 displays are driven by real mechanisms — cams, racks, snails, wheels — through a `MechanismGraph`: what you see on screen is the output of a virtual gear train that moves as a pure function of time. The `core` modules (calendar and astronomical calculations) are not used for the displays themselves; they exist only as test oracles that verify the mechanism is correct. The movement and mainsprings can be inspected in detail through X-ray transparency, exploded view, and a clipping cross-section.

![Front](docs/front.png)

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest, 413 cases
npm run build    # type check + production build
```

Visit `http://localhost:5173/?showcase=<name>` to see a per-mechanism showcase scene (`keyless`/`calendar`/`chrono`/`astro`/`hebrew`/`repeater`/`sonnerie`/`alarm`; append just `?showcase` with no argument for a parts showcase).

## Key features

- **Timekeeping**: regulator-style hours/minutes/seconds (12:1 motion-works gear train), a tri-axial armillary-cage tourbillon (spherical balance spring, 2.5 Hz escapement), a second time zone with 24-city world time, and a day/night indicator.
- **Gregorian perpetual calendar**: driven by a 24-hour wheel, date finger, four star wheels (date/weekday/month/ISO week), a grande levée, a 12-month snail, and a 48-month leap-year cam. Tracks weekday, month, retrograde date, the 4-year leap cycle, and ISO 8601 week numbers.
- **Hebrew calendar**: a 19-year Metonic cycle (years 5777–5795) baked into a 235-slot program wheel. Displays the Hebrew date, month name, year, month length (29/30 days), leap months (12/13 months per year), the Golden Number, and a Yom Kippur countdown.
- **Astronomy**: a two-stage sidereal-time gear train, a four-stage precision moon-phase reduction, a three-stage annual wheel (tropical year), and an annual sunrise/sunset cam. Includes a star chart (146 real stars), the equation of time (kidney cam), the 12 zodiac signs, seasons, and equinoxes/solstices.
- **Chronograph**: three heart cams (seconds/minutes/hours) plus a split heart cam, a horizontal clutch, two retrograde racks, a double retrograde rattrapante (split-seconds), 60-minute/12-hour counters, and three interlocked column wheels.
- **Westminster chime**: a pin drum (4 quarters, 40 notes) with 5 lifting levers and a centrifugal governor, grande/petite sonnerie, a minute repeater (3 snails + 3 racks + gathering pallet), night silence (22:00–08:00, 24-hour cam), and a striking power reserve link.
- **Alarm**: a 12-hour setting disc (snail cam) with a release follower, a small hammer train and governor, and a dedicated power reserve.
- **Power reserve**: three planetary differentials (movement/striking/alarm) convert the difference between accumulated winding and unwinding angles into a ring-gear angle, forming the single source of truth for the displayed value. The mainspring spiral visibly tightens and loosens in real time as it winds, and the watch actually stops when the reserve is depleted.
- **Cross-section (cutaway) view**: every part now gets a stencil cap, so a cut cross-section is filled in with its material color (high quality). The low-quality preset falls back to DoubleSide rendering. A watertightness test verifies the cap geometry.

![Cutaway](docs/cutaway.png)

- **Korean/English language switch**: toggle instantly from the LANGUAGE section of the control panel; the choice is saved to localStorage and persists across reloads. Covers all 227 part tooltips and the dial engravings.

## Part count

Physical part count (PartEntry mesh count plus the actual instance counts of the screw/jewel InstancedMeshes, verified by `tests/partCount.test.ts`):

| Group | Contents | Parts |
|---|---|---:|
| A | Going train, tourbillon, motion/keyless works | 69 |
| B | Perpetual calendar | 32 |
| C | Hebrew calendar | 28 |
| D | Astronomy | 44 |
| E | Equation of time | 4 |
| F | Chronograph | 73 |
| G | Chiming (sonnerie/repeater) | 81 |
| H | Alarm | 18 |
| I | Power reserve/winding | 42 |
| case | Case exterior | 7 |
| base | Plates, bridges, 81 screws, 158 jewels | 246 |
| **Total** | | **644** |

This falls within the 600–900 target range (toward the low end). Screws and jewels follow the rule "an upper and lower jewel for every rotating arbor, one screw per lever/jumper pivot," with real coordinates pulled from all 11 mechanism modules and rendered as two InstancedMesh sets (screws/jewels).

## Controls

- **Mouse drag/wheel**: orbit rotation and zoom. **Wheel over the crown**: winding (or time adjustment — toggle by clicking the crown).
- **View**: presets (front/back/side/movement/tourbillon), case/dial opacity (X-ray) sliders, an exploded-view slider, and a description on part click.
- **Cross-section**: "Cutaway ON/OFF" plus direction presets (±X/±Y/±Z) or free cutting via azimuth/elevation/offset sliders. At high quality, a stencil cap (cross-section fill) is drawn on the cut plane.
- **Mechanism group solo**: pick one group (A–I) to render in full detail while ghosting the rest. A "show plates/bridges" checkbox controls whether the base structure is shown alongside it.
- **Quality**: low/high presets (switched via page reload). Low uses pixel ratio 1, no AA, a 0.5× dial canvas, and reduced segment counts; high uses pixel ratio 2, AA, and includes the stencil caps.
- **Time/sound**: speed multiplier (1×/60×/3600×) with real-time sync, and controls for the chronograph, sonnerie, alarm, owner/second-time-zone city, and volume.

## Performance (measured via Chrome MCP, 2026-07-29)

| State | Draw calls | Triangles |
|---|---:|---:|
| Low quality | 891 | 1,050,696 |
| High quality | 891 | 1,061,256 |
| High + cutaway ON (+X, stencil cap) | 938 | 1,138,514 |

The quality preset only changes segment counts, pixel ratio, and AA — the mesh count stays the same, so draw calls are identical. FPS could not be measured reliably this session because of requestAnimationFrame throttling in the browser automation tool (honestly omitted — see the P10 section of `context-notes.md` for details). `tests/drawCalls.test.ts` runs an approximate regression test based on mesh count in a headless environment.

## Known limitations (honestly documented)

These reproduce inherent limitations of mechanical watches themselves — they are not bugs.

- **Year 2100 Gregorian leap-year exception**: the 48-month cam follows a pure 4-year cycle, so it displays 2100-02-29 incorrectly (the same limitation as a real 4-year-cam perpetual calendar).
- **Hebrew calendar program-wheel validity window**: outside the 19-year window (Gregorian 2016-10-03 to 2035-10-02) the display is incorrect. The panel shows a warning.
- **Precision moon phase uses the mean synodic month**: it differs from the true lunar age by up to ±0.7 days (about 4°).
- **Sidereal time**: gear-tooth-count approximation accumulates roughly 0.02 seconds of error per day (about 1/50 of the required precision).
- **Cam follower interpolation**: most use linear interpolation over a 1024-sample (or slot-count) LUT, so there is theoretically a small interpolation error (confirmed at roughly 1/50–1/180 of the required precision in each module).
- **Planetary gear self-rotation**: instead of the exact three-body relative rotation of sun/planet/ring gears, only "sun rotation relative to the carrier" is reflected — a decorative approximation (it has no effect on the power reserve display value itself).

## License

[PolyForm Noncommercial 1.0.0](LICENSE) — modification and redistribution are permitted, but commercial use is prohibited.

## Directory structure

```
src/core/               Pure logic (astronomy, calendar, striking, chronograph, power reserve) — vitest oracles
src/geometry/           Procedural parts (involute gears, parametric mainsprings, tourbillon, escapement, etc.)
src/movement/graph/     MechanismGraph core — 7 node types: Source/Gear/CamFollower/SnailRack/Jumper/Differential/StateLever
src/movement/modules/   11 mechanism modules (motion, keyless, calendar, chronograph, astro, equation, Hebrew calendar, repeater, sonnerie, alarm, power reserve) + hardware.ts (jewel/screw helpers)
src/movement/           Assembly (assembly.ts) and kinematics (kinematics.ts, evaluates 5 graphs)
src/dials/              Front/back dial CanvasTexture, binding 57 displays to mechanism outputs
src/interaction/, src/ui/  View modes, picking, crown, cross-section, group solo, quality presets, language-aware control panel
src/audio/              Westminster 5-note bell synthesis
```

Tech: Vite + TypeScript (strict) + Three.js (no external 3D assets — everything is code-generated). Detailed design decisions are recorded in `context-notes.md`; progress tracking is in `checklist.md`.
