[한국어](README.md) | English

# Ref. 57260 — 3D Interactive Watch

A web-based 3D interactive pocket watch modeled after the Vacheron Constantin Ref. 57260 (2015, 57 complications, 2,826 parts). Its 1,978 physical parts are linked by gears, cams, levers and springs all the way from four mainsprings (two going, one striking, one alarm) to the hands. The hands and discs are not assigned angles; they turn at the end of gear trains, and the calendar and astronomy calculations in `src/core` serve to check the result. The inside can be inspected through X-ray transparency, an exploded view and a cross-section.

![Front](docs/front.png)

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest, about 900 cases (takes a few minutes)
npm run build    # type check + production build
```

Visit `http://localhost:5173/?showcase=<name>` to see a per-mechanism showcase scene (`keyless`/`calendar`/`chrono`/`astro`/`hebrew`/`repeater`/`sonnerie`/`alarm`; append just `?showcase` with no argument for a parts showcase).

## Key features

- **Timekeeping**: regulator-style hours/minutes/seconds, a tri-axial armillary-cage tourbillon (spherical hairspring, 2.5 Hz Swiss lever escapement), a second time zone and city disc set with the crown, 24-city world time, and a day/night indicator.
- **Gregorian perpetual calendar**: a 24-hour wheel spends the day loading the spring of the midnight cam; at midnight the cam snaps and a finger advances the weekday and date stars. In short months the grande bascule reads the twelve-month cam and a month-end pawl pushes past the missing days. A satellite cam seated in the February step decides leap years. Shows weekday, month, retrograde date, leap-year cycle and ISO 8601 week.
- **Hebrew calendar**: the same midnight cam snaps a second finger arbor. A program ring with 19 years (5777–5795) cut into 13 steps a year, 247 in all, makes it skip the 30th of short months and the empty month of common years. Shows the date, month name, year, month length, 12/13 months, golden number and the date of the next Yom Kippur.
- **Astronomy**: a two-stage sidereal train, a moon-phase reduction train, an annual wheel that turns once a tropical year (three stages), sunrise and sunset cams, the equation of time (kidney cam), a star chart (146 real stars, with a Sun that follows a groove along the ecliptic), the zodiac and the seasons.
- **Chronograph**: each press of the monopusher in the crown steps through start → stop → reset, and the pusher at 11 o'clock stops and releases the split-seconds hand. The pusher rod turns a lever whose hook and pawls advance three column wheels one step at a time. Horizontal clutch, three heart cams with a three-faced hammer, two retrograde seconds hands, 60-minute and 12-hour counters.
- **Westminster chime**: a pin drum (4 quarters, 40 notes), five hammers and a centrifugal governor. Grande/petite sonnerie, night silence (22:00–08:00) and a minute repeater (3 snails, 3 racks, surprise piece, all-or-nothing). Three differentials pass the power of the striking barrel from melody to hours to quarters to minutes.
- **Alarm**: the alarm crown at 4 o'clock winds the spring one way and sets the time the other way. A differential between the current and the set time drops the release lever, and a pin drum turns once, striking the alarm's own gong or the chime. The pins for the alarm gong grow slightly longer from strike to strike, so the alarm swells. The chime follows the sonnerie mode: in grande, a tooth on the drum drops the hour rack through a lever as the melody ends and the striking barrel strikes the hour; in petite, only the melody sounds. Published sources do not say how the original's alarm differs between the two modes, so this is our own reading. The selector at 5 o'clock switches the alarm off by pressing a lever against the governor.
- **Power reserve**: for each barrel (going 60 h, striking 30 h, alarm 24 h) a planetary differential subtracts the unwound angle from the wound angle and turns the hand. The mainsprings tighten and loosen as they wind, and when one runs down, the works it drives stop. Once the striking barrel is fully wound, a star moved by its differential and a lever pull the winding pinion out of mesh, so the crown turns freely.
- **Cross-section (cutaway) view**: stencil caps fill the cut faces with the material color (high quality). The low-quality preset draws both sides without caps.

![Cutaway](docs/cutaway.png)

- **Korean/English language switch**: choose it in the settings behind the gear; the page reloads, and the choice is saved to localStorage. Covers all 511 part descriptions and the dial printing.

## Does it run on its springs alone?

Power reaches 29 of the hands and 11 of the discs (world time, star chart, Hebrew year, month, weekday and month length, ISO weekday, year and leap year, day and night length, second-time-zone day/night, alarm stop) from a mainspring, through parts that actually touch. The other four hands (alarm hour and minute, alarm S/R, sonnerie mode) and five discs (sonnerie mode, night silence, alarm sound, chronograph state, second-time-zone city) are set by turning a crown, moving a selector or pushing the pusher, and that motion reaches them through parts in the same way. Tests hold all of this in place, down to where each display starts.

- **Origin**: each hand and disc is traced back through its train to a barrel or to a control on the case (`tests/singleDrive.test.ts`).
- **Linkage**: every joint of the gear trains is checked for real contact (`tests/linkage.test.ts`), and every arbor is checked to be held at two places and every fixed part to hang on a plate (`tests/structureSupport.test.ts`).
- **Interference**: no parts cut into each other in a full check of 8 poses, nor in sweeps through midnight, striking, the chronograph, the alarm and a whole year (`tests/interferenceBaseline.test.ts`, `tests/motionSweep*.test.ts`). `npm test` covers one of the poses in full; set `INTERFERENCE_FULL=1` to cover all 8.
- **Force**: inertia and torque are integrated from the part shapes to check that, even with the springs nearly run down, the balance swings past 180°, the hammers are lifted all the way and the calendars advance (`tests/energyBudget.test.ts`). Material properties such as stiffness and friction are assumed typical values, collected in `ASSUMED` in `tests/energy/budget.ts`.

The scene is not a physics simulation that integrates forces every instant. Parts are turned to angles solved from the time and the state of wind through gear ratios, cams and contacts; the tests above work out separately whether there is enough force.

The other three (the alarm label, the zodiac boundary marks and the tourbillon 60-second ring) are fixed prints whose value never changes.

## Part count

Physical part count (part meshes plus the actual number of screws, jewels, arbors and other hardware, verified by `tests/partCount.test.ts`):

| Group | Contents | Parts |
|---|---|---:|
| A | Going train, tourbillon, motion works | 253 |
| B | Perpetual calendar | 214 |
| C | Hebrew calendar | 125 |
| D | Astronomy | 216 |
| E | Equation of time | 25 |
| F | Chronograph | 306 |
| G | Chiming (sonnerie/repeater) | 285 |
| H | Alarm | 180 |
| I | Keyless works, power reserve | 155 |
| case | Case exterior | 46 |
| base | Plates, bridges, pillars | 173 |
| **Total** | | **1,978** |

These include 94 jewels, 190 screws and 87 arbors. The real watch has 2,826 parts.

## Controls

Pick a mode in the bar at the top. **Look** shows only the watch, **How it works** looks inside, **Take apart** spreads the watch out in layers, and **Operate** opens the control panel.

- **How it works**: choose the time, the moon phase, the date, the tourbillon, the chronograph, the chimes or the alarm. Only the parts that carry power from the springs to that display stay, with numbered steps in plain words. Click a step or a part to move in on it. "Step by step" walks through the steps; the run button turns the watch at a speed that suits the mechanism and returns to the previous time when switched off. The springs rewind by themselves while it runs. For the chronograph you can press start, stop, reset and split; the chimes and the alarm move the watch to just before they sound, let the real hammers strike, and return to your time and settings when switched off. The slider at the bottom peels away the case, the dials and the plates from the outside in. In Look mode, clicking a hand or the moon and then "How does it move?" opens the same view.
- **Take apart**: 24 layers, from the crystals to the mainspring barrels, come off one by one from the outside in, along the axis of the watch. Move the slider back and it goes together again. Click a layer name or a part to keep only that layer, move in on it and read about it. The watch keeps running while spread out. Choose one of the seven mechanisms at the top to spread out only that mechanism; the numbers before the names follow the power. "Take this apart" in How it works opens the same view.
- **Mouse drag/wheel**: orbit rotation and zoom. **Wheel over the crown**: up winds the going barrels, down winds the striking barrel. Each click pulls the crown out one step. At the first step, up moves the second time zone hour hand an hour at a time and down moves the city disc one city at a time; at the second step the wheel sets the time. One more click pushes the crown back in.
- **View in Operate**: turn to the front, back, side, movement or tourbillon, and see through the case and the dials. Parts light up on hover and show their name and description on click.
- **Cross-section**: switch on "Cut the watch open" under View, then pick left–right, up–down or front–back and the place of the cut. "Fine angles" cuts at a slant. With sharp graphics the cut faces are filled in.
- **Bring out one mechanism**: pick one of nine mechanisms under View and the rest turns translucent. You can also choose whether the plates and bridges stay.
- **Settings (gear)**: in any mode, the gear at the end of the bar changes the volume, the language and the graphics. Light graphics use pixel ratio 1 without post-processing, shadows or surface finishing; sharp graphics use a pixel ratio of up to 2 with post-processing (MSAA, GTAO, bloom), shadows and stencil caps.
- **The rest of Operate**: the buttons at the top switch between the time (speed 1×/60×/3600×, turning the hands, crown position, cities), winding the springs, the chronograph, the chimes and the alarm. The alarm can be set only after opening the secret hatch.

## Performance (measured 2026-12-31)

Medians on integrated graphics (Intel Arc B390) at 1512×1538, high quality. Parts that share a material are drawn as one `BatchedMesh`.

| View | Draw calls | CPU | Whole frame |
|---|---:|---:|---:|
| Front | 116 | 8.7 ms | 16.8 ms |
| Back | 116 | 8.6 ms | 17.1 ms |
| Movement | 150 | 9.7 ms | 19.2 ms |
| Cross-section | 286 | 12.8 ms | 24.7 ms |

The front view takes 36 calls at low quality. The times depend heavily on the state of the machine: the version with 455 parts took 11.6 ms for the front on December 29, but 15.2 ms when measured again under the same conditions as this table. Turning on the cross-section for the first time pauses for a little over a second while shaders compile. `tests/drawCalls.test.ts` pins the number of meshes left after batching.

## Known limitations

These come from the principles of a mechanical watch.

- **Leap-year exception of 2100**: the February satellite cam follows a pure 4-year cycle, so it shows 2100-02-29.
- **Hebrew calendar range**: outside the 19-year window (2016-10-03 to 2035-10-02) the display is wrong, and the control panel shows a warning.
- **Range of the year disc**: its 20 steps carry only 2016 to 2035, so any other year is shown wrong. The leap-year cycle stays right.
- **The second time zone does not follow daylight saving time**. When it changes, move the hour hand with the crown. The hand only turns forward, so going back an hour means turning it through 23 hours.
- **Day/night of the second time zone** changes at 6 a.m. and 6 p.m., not at the sunrise and sunset of that city.
- **The Sun on the star chart is the mean Sun**, so it stands off the true Sun by the equation of time (up to about 4° of right ascension).
- **The moon phase uses the mean synodic month**, so it differs from the true lunar age by up to ±0.7 days. Sidereal time drifts about 0.02 seconds a day because of the tooth-count ratio.
- **The chronograph is a monopusher**: it cannot resume after a stop or be reset while running. Reset does not release a stopped split hand. The monopusher does nothing while the crown is pulled out.
- **The seconds hand keeps running with the crown pulled out** (there is no balance-stop lever).
- **Just after the alarm time** (within about 1.4 hours), switching the alarm on makes it ring at once. The alarm time can only be moved earlier, so making it 5 minutes later means turning the crown through 23 hours 55 minutes.
- **Turning the sonnerie from silent (S) to N** takes effect up to about 6 minutes later.
- **For the five days around a daylight-saving change** the sunrise and sunset hands are off by up to 30 minutes, because the one-hour step of the cam is stretched into a slope the roller can climb.

The model has limits too.

- The inner drawings of the real watch are not public, so the layout and the works are this project's own design. Some dial positions and the periods of the two inner tourbillon axes are assumptions.
- Cam followers interpolate linearly in a 1024-entry table.

## License

[PolyForm Noncommercial 1.0.0](LICENSE) — modification and redistribution are permitted, but commercial use is prohibited.

## Directory structure

```
src/core/               Pure logic (astronomy, calendars, striking, chronograph, mainspring state)
src/geometry/           Procedural parts (involute gears, mainsprings, tourbillon, escapement, hands, case, etc.)
src/movement/graph/     MechanismGraph — input, gear, cam follower, snail rack, jumper, differential, lever, spring and slip nodes
src/movement/modules/   Layout, shapes and graph registration of each mechanism (calendars, chronograph, astronomy, striking, alarm, keyless works, hand trains, etc.)
src/movement/           Assembly (assembly.ts) and kinematics (kinematics.ts)
src/dials/              Front/back dial structure and printing, and the 59 displays
src/scene/              Renderer, lighting, materials, post-processing, batching
src/interaction/, src/ui/  View modes, picking, crown, cross-section, group solo, control panel
src/explain/            Topics and steps of the How it works mode
src/explode/            Layers, mechanism slices and spacing of the Take apart mode
src/i18n/               Korean and English texts and part descriptions
src/audio/, src/striking/  Gong synthesis and its link to the striking works
tests/interference/, tests/energy/  Interference and support checker, force calculations
```

Tech: Vite + TypeScript (strict) + Three.js (no external 3D assets — everything is code-generated). Detailed design decisions are recorded in `context-notes.md`; progress tracking is in `checklist.md`.
