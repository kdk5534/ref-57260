// 부품 id별 영어 이름·설명 카탈로그 (nameKo/description 소스는 12개 모듈 파일, 여기서는 번역만 관리)

export interface PartTranslation {
  name: string;
  description: string;
}

export const PARTS_EN: Record<string, PartTranslation> = {
  // ── src/movement/assembly.ts ──────────────────────────────────────────
  frontPlate: {
    name: 'Front main plate',
    description: 'The front support plate of the movement. Large skeleton cutouts expose the gears and barrels.',
  },
  backPlate: {
    name: 'Back main plate',
    description: 'The rear support plate of the movement. A large lower aperture exposes the triple-axis tourbillon.',
  },
  centerTube: {
    name: 'Center tube',
    description: 'A fixed tube pressed into the middle of the front plate. The center arbor runs inside it up to the minute hand, while the date star and the month advance finger turn on the outside.',
  },
  barrelA: {
    name: 'Movement barrel 1',
    description: 'The left barrel of the twin-barrel pair. The mainspring winding and unwinding is visible through the windows of the openworked cover. Full wind lasts 60 hours.',
  },
  barrelB: {
    name: 'Movement barrel 2',
    description: 'The right barrel of the twin-barrel pair. The two barrels drive the center pinion in parallel to deliver torque evenly.',
  },
  strikingBarrel: {
    name: 'Striking barrel',
    description: "A barrel dedicated to the sonnerie/repeater striking train. It stores 30 hours' worth of chiming power at full wind.",
  },
  alarmBarrel: {
    name: 'Alarm barrel',
    description: 'A barrel dedicated to the alarm train. At 24 hours of full-wind capacity, it is the smallest of the three barrels.',
  },
  centerWheel: {
    name: 'Center wheel',
    description: 'The reference gear that turns exactly once per hour. It carries torque from the twin barrels to the third wheel and grips the center arbor by friction, so the arbor alone slips when the time is set.',
  },
  centerPinion: {
    name: 'Center pinion',
    description: 'A 10-tooth pinion coaxial with the center wheel. It meshes with both barrel great wheels at once.',
  },
  barrelWheelA: {
    name: 'Barrel great wheel 1',
    description: 'The 26-tooth great wheel on the floor of the left barrel. It drives the center pinion, passing power into the train.',
  },
  barrelWheelB: {
    name: 'Barrel great wheel 2',
    description: 'The 26-tooth great wheel on the floor of the right barrel. The barrel turns once every 2.6 hours or so.',
  },
  thirdPinion: {
    name: 'Third pinion',
    description: 'A 6-tooth pinion meshing with the center wheel. It steps up the speed 5x.',
  },
  thirdWheel: {
    name: 'Third wheel',
    description: 'A 28-tooth wheel coaxial with the third pinion. It turns 5 times per hour, driving the fourth pinion.',
  },
  fourthPinion: {
    name: 'Fourth pinion',
    description: 'A 7-tooth pinion meshing with the third wheel. It steps up the speed another 4x.',
  },
  fourthWheel: {
    name: 'Fourth wheel',
    description: 'A 24-tooth wheel coaxial with the fourth pinion. Its long arbor rises to the front of the tourbillon cage, where it turns 20 times per hour and drives the tourbillon pinion.',
  },
  tourbillonPinion: {
    name: 'Tourbillon pinion',
    description: 'The final 8-tooth pinion of the train. It turns exactly once per minute, fitted on the arbor plugged into the front pole of the outer cage so the cage turns with it.',
  },
  barrelBridge: {
    name: 'Barrel bridge',
    description: 'A bridge that clamps the upper pivots of the twin barrels arbors. Finished with a curved outline and anglage bevels.',
  },
  trainBridge: {
    name: 'Train bridge',
    description: 'A bridge that holds the rear pivots of the center, third, and fourth wheels together. Three jewels are set into it.',
  },
  tourbillonCock: {
    name: 'Tourbillon bridge',
    description: 'A bridge whose jewels carry the front pivot of the triple-axis tourbillon cage and the front pivot of the fourth wheel. The fixed crown wheel that turns the middle cage hangs from its underside.',
  },
  tourbillonRearCock: {
    name: 'Tourbillon rear cock',
    description: 'A slender cock spanning the tourbillon window of the back plate; its jewel carries the rear pivot of the cage. Its two feet are screwed to the outer face of the plate.',
  },
  centerBridge: {
    name: 'Center wheel bridge',
    description: 'A bridge that holds the front pivot of the third wheel in a jewel and lets the center arbor pass through a hole on its way up to the front striking layer. It sits between the two barrel drums, just above the great wheels.',
  },
  strikingBridge: {
    name: 'Striking bridge',
    description: 'A bridge covering the striking barrel. The barrel arbor passes through its bore to the great wheel above, the starting point of the striking train that leads to the gongs.',
  },
  chronoBridge: {
    name: 'Chronograph bridge',
    description: 'A bridge holding the three column wheels and the rattrapante lever. It distributes the operating actions of the double retrograde chronograph.',
  },
  astroBridge: {
    name: 'Astronomical bridge',
    description: 'A bridge covering the underside of the astronomical layer on the back (five wheel slices). Its jewels carry the dial-side pivots of ten astronomical arbors and the moon transfer arbor, whose other pivots are set in the back plate. Pillars stand in five gaps between the wheels and hold it to the back plate with screws.',
  },
  chronoWheelBridge: {
    name: 'Chronograph wheel bridge',
    description: 'A bridge that carries the upper pivot of the chronograph center in a jewel, and the arbors of the minute and hour counters and the two retrograde pinions in plain bores. The two retrograde racks, the split-seconds clamps and the isolator lever also hang from its underside.',
  },
  alarmTrainBridge: {
    name: 'Alarm train bridge',
    description: "A slender bridge whose jewels carry the front pivots of the four alarm train arbors. It rests on three pillars raised on the alarm bridge. An arm passing between two hammer arbors toward 6 o'clock holds the three drum idlers and the alarm drum arbor.",
  },
  sonnerieBridge: {
    name: 'Sonnerie bridge',
    description: 'A bridge that steadies the great wheel arbor rising from the striking barrel in a bore and carries the arbor of the intermediate wheel. It rests on four pillars raised on the striking bridge, and two idlers stand on the arm that reaches under the tourbillon.',
  },
  keylessBridge: {
    name: 'Keyless bridge',
    description: 'A bridge from which the setting idler, the crown position lever and the setting lever hang. It is fixed to the front plate by three pillars on the dial side of the stem.',
  },
  hammerBridge: {
    name: 'Hammer bridge',
    description: 'A bridge that steadies the upper ends of all five upright hammer arbors at once and carries the lower ends of the hour, quarter and minute strike arbors in jewels. Its underside also holds the upper end of the alarm hammer and the root of the alarm gong. It hangs from the underside of the repeater plate on three pillars.',
  },
  sonnerieLeverBridge: {
    name: 'Governor bridge',
    description: 'A band-shaped bridge that curves around the fly drive wheel. The arbor of the governor that holds the striking rate stands on its upper face.',
  },
  repeaterPlate: {
    name: 'Repeater plate',
    description: 'The plate that carries the snails, racks and pallets of the repeater. The fixed studs the wheels turn on and the lever pivot posts are all set in it, and it hangs from the front plate on five pillars.',
  },
  sonnerieTopBridge: {
    name: 'Sonnerie front bridge',
    description: 'A bridge from which the fixed stud of the fly hangs and in which the arbor of the mode pinion turns. The pivot of the month jumper is fixed to it as well.',
  },
  alarmBridge: {
    name: 'Alarm bridge',
    description: 'A bridge whose bore carries the alarm barrel arbor and from which the alarm barrel click hangs. Three arbors of the alarm hammer train stand on its upper face. Its two feet, outside the drum, are screwed down.',
  },
  dayWheel: {
    name: 'Day wheel',
    description: 'A 27-tooth wheel coaxial with the 7-tooth day-of-week star. The date finger pushes it one step each midnight, and the gear train passes that step on to the day-of-week hand on the back.',
  },
  monthWheel: {
    name: 'Month wheel',
    description: 'An 18-tooth wheel coaxial with the 12-step month star. It drives the gear train to the month hand on the back, and the same arbor carries the twelve-month cam.',
  },
  hebrewWheel: {
    name: 'Hebrew calendar wheel',
    description: "A 53-tooth wheel fixed to the end of the Hebrew date star's arbor, turning according to the Hebrew calendar's month lengths (29/30 days). It drives the gear train to the Hebrew date hand at 6 o'clock.",
  },
  moonDisc: {
    name: 'Moon phase disc',
    description: "A 0.14 mm blued-steel disc seated in a recess on the underside of the front dial plate. Two gold moons inlaid 180 degrees apart show through the two cut-through windows of the 12 o'clock sub-dial, and it turns half a revolution per 29.53-day synodic month to complete one cycle.",
  },
  tourbillon: {
    name: 'Tourbillon outer cage',
    description: 'The outer cage of the triple-axis armillary tourbillon. Two Maltese crosses joined by four equatorial bridges form a spherical frame that is one with the tourbillon pinion and turns once every 60 s.',
  },
  tourbillonFixedWheel: {
    name: 'Fixed crown wheel',
    description: 'A 32-tooth crown wheel hung from the underside of the tourbillon bridge; it does not turn. As the outer cage rotates, the 16-leaf pinion of the middle cage rolls on it and turns the middle cage once every 30 s (the 30 s figure is an assumption).',
  },
  tourbillonMiddleCage: {
    name: 'Tourbillon middle cage',
    description: 'A gimbal ring carried by two jewels in the equatorial bridges of the outer cage. It turns once every 30 s (assumed) on an axis perpendicular to the outer cage, and carries the pivots of the inner cage and the fixed fourth wheel.',
  },
  tourbillonInnerCage: {
    name: 'Tourbillon inner cage',
    description: 'The carriage that holds the escapement. Its upper and lower frames are joined by three pillars, and its 16-leaf pinion rolls on the 32-tooth crown wheel of the outer cage, turning it once every 15 s.',
  },
  balanceWheel: {
    name: 'Balance wheel',
    description: 'A variable-inertia balance with six gold timing screws on its rim. It beats 18,000 times per hour (2.5 Hz), and the impulse jewel set in the roller table under the staff trades impulses with the pallet fork.',
  },
  hairspring: {
    name: 'Spherical hairspring',
    description: 'A hairspring wound into the shape of a ball. Its inner end is held by the collet on the staff and its outer end by the stud on the cage frame, and it contracts and expands without shifting its centre in any position.',
  },
  escapeWheel: {
    name: 'Escape wheel',
    description: 'An escape wheel with 15 club teeth. The 10-leaf pinion on its arbor rolls on the 25-tooth fourth wheel fixed to the middle cage, turning it once every 6 s and advancing 12° per beat.',
  },
  palletFork: {
    name: 'Pallet fork',
    description: 'A Swiss lever that alternately locks and releases the escape wheel with two diamond pallet stones. The horns of the fork catch the impulse jewel to pass the impulse to the balance, and the guard pin works with the safety roller to prevent overbanking.',
  },
  gongs: {
    name: '5 chime gongs',
    description: "Five circular gongs running around the movement's perimeter. They sound the five notes of the Westminster chime.",
  },
  hammer0: {
    name: 'Lowest-note hammer',
    description: 'The hammer that strikes the lowest-note gong from the inside. A tail fixed on its upright arbor is raised slowly by the cam on the hour arbor; once it is let go, a spring throws the head at the wire.',
  },
  hammerSpring0: {
    name: 'Lowest-note hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong. The cams and pins store the force of the mainspring in this blade and release it all at once.',
  },
  hammerCheck0: {
    name: 'Lowest-note hammer check spring',
    description: 'A blade spring that catches the heel the moment the hammer has struck and lifts it off the wire, so that the hammer never rests on the gong and chokes its ring.',
  },
  hammer1: {
    name: 'Note 1 hammer',
    description: 'The hammer that strikes the note 1 gong from the inside. Tails fixed on its upright arbor are raised slowly by the pin drum, the alarm drum and the cams on the quarter and minute arbors; once they are let go, a spring throws the head at the wire.',
  },
  hammerSpring1: {
    name: 'Note 1 hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong. The cams and pins store the force of the mainspring in this blade and release it all at once.',
  },
  hammerCheck1: {
    name: 'Note 1 hammer check spring',
    description: 'A blade spring that catches the heel the moment the hammer has struck and lifts it off the wire, so that the hammer never rests on the gong and chokes its ring.',
  },
  hammer2: {
    name: 'Note 2 hammer',
    description: 'The hammer that strikes the note 2 gong from the inside. Tails fixed on its upright arbor are raised slowly by the pin drum and the alarm drum; once they are let go, a spring throws the head at the wire.',
  },
  hammerSpring2: {
    name: 'Note 2 hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong. The cams and pins store the force of the mainspring in this blade and release it all at once.',
  },
  hammerCheck2: {
    name: 'Note 2 hammer check spring',
    description: 'A blade spring that catches the heel the moment the hammer has struck and lifts it off the wire, so that the hammer never rests on the gong and chokes its ring.',
  },
  hammer3: {
    name: 'Note 3 hammer',
    description: 'The hammer that strikes the note 3 gong from the inside. Tails fixed on its upright arbor are raised slowly by the pin drum, the alarm drum and the cam on the quarter arbor; once they are let go, a spring throws the head at the wire.',
  },
  hammerSpring3: {
    name: 'Note 3 hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong. The cams and pins store the force of the mainspring in this blade and release it all at once.',
  },
  hammerCheck3: {
    name: 'Note 3 hammer check spring',
    description: 'A blade spring that catches the heel the moment the hammer has struck and lifts it off the wire, so that the hammer never rests on the gong and chokes its ring.',
  },
  hammer4: {
    name: 'Note 4 hammer',
    description: 'The hammer that strikes the note 4 gong from the inside. Tails fixed on its upright arbor are raised slowly by the pin drum and the alarm drum; once they are let go, a spring throws the head at the wire.',
  },
  hammerSpring4: {
    name: 'Note 4 hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong. The cams and pins store the force of the mainspring in this blade and release it all at once.',
  },
  hammerCheck4: {
    name: 'Note 4 hammer check spring',
    description: 'A blade spring that catches the heel the moment the hammer has struck and lifts it off the wire, so that the hammer never rests on the gong and chokes its ring.',
  },
  columnWheel0: {
    name: 'Start/stop column wheel',
    description: 'A 4-column wheel that distributes chronograph start and stop. Each press of the crown pusher makes the hook pull its ratchet one step (30 degrees), and only in the running step of three does a pillar stand under the levers. A wheel hung beneath it also turns the state disc on the front dial.',
  },
  columnWheel1: {
    name: 'Split column wheel',
    description: "A 6-column wheel responsible for locking and releasing the rattrapante (split) hand. Each press of the 11 o'clock pusher makes its pawl push the wheel one step (30 degrees), so pillars and gaps alternate.",
  },
  columnWheel2: {
    name: 'Reset column wheel',
    description: "A 4-column wheel responsible for the chronograph's reset. It always steps together with the start/stop wheel, and only in the zero step of three does a gap come round, dropping the hammer on the heart cams and keeping it there.",
  },
  caseBand: {
    name: 'Case band',
    description: 'A 98 mm diameter white gold pocket watch case band. Its section is a rounded pebble curve; inner steps seat the movement and the dials, and the control recesses and holes are cut into it.',
  },
  frontBezel: {
    name: 'Front bezel',
    description: 'A bezel that grips the flange of the front sapphire crystal in its inner groove. Its skirt snaps into a groove in the case band.',
  },
  backBezel: {
    name: 'Back bezel',
    description: "A bezel that grips the back sapphire crystal. Hallmarks (750 · 18K) are engraved inside its bore at 6 o'clock.",
  },
  frontSapphire: {
    name: 'Front sapphire crystal',
    description: 'A 1 mm thick box-and-dome sapphire crystal covering the front dial. Its edge flange sits in the bezel groove.',
  },
  backSapphire: {
    name: 'Back sapphire crystal',
    description: 'A box-and-dome sapphire crystal covering the back dial and the tourbillon aperture.',
  },
  pendant: {
    name: 'Pendant',
    description: 'The neck rising from the band around the crown tube. The bow pivots sit in the ears on either side.',
  },
  crownTube: {
    name: 'Crown tube',
    description: 'A tube fitted into the band hole and the pendant bore. The stem runs inside it, and the crown slides over it between its winding, second time zone and time-setting positions.',
  },
  crown: {
    name: 'Winding crown',
    description: "The fluted crown at the 12 o'clock position. In the winding position it winds the two going barrels one way and the striking barrel the other way. Pulled one step, it moves the second time zone hour hand one way and the city disc the other way; pulled two steps, it sets the time.",
  },
  monopusher: {
    name: 'Monopusher',
    description: 'A pusher coaxial with the crown. Its thin rod runs through the crown and the stem to press the crown lever inside the movement, and each press starts, then stops, then resets the chronograph. While the crown is pulled out the rod does not reach the lever.',
  },
  bow: {
    name: 'Bow',
    description: 'The ring for attaching a chain. Pins at both ends pivot in the ears of the pendant.',
  },
  crownPositionIndicator: {
    name: 'Crown position indicator',
    description: 'The R·C·M plate inside the band window. A stem through the band sits in the fork of the crown position lever, so the plate slides along its channel as the crown is pulled or pushed, showing the current position (R winding, C second time zone, M time setting).',
  },
  rattrapantePusher: {
    name: 'Rattrapante pusher',
    description: "The band pusher at 11 o'clock. A foot reaching down inside the band pushes the split lever, which stops the split seconds hand; pressed again, the hand catches up with the chronograph seconds hand.",
  },
  repeaterBandSlide: {
    name: 'Repeater band slide',
    description: "The slide knob in the band groove between 4 and 5 o'clock. Its stem passes through the band and climbs along the rim of the movement; pushed to its end, the tip drives the repeater slide so the watch strikes the hours, quarters and minutes.",
  },
  sonnerieSelector: {
    name: 'Sonnerie selector',
    description: "A three-position selector at 7 o'clock: S silence, N night silence, C chime. Its stem passes through the band and turns the silence selector ring.",
  },
  strikeModeSelector: {
    name: 'Grande/petite sonnerie selector',
    description: "A two-position selector between 6 and 7 o'clock: G grande sonnerie (hours at every quarter), P petite sonnerie (hours only on the hour). Its stem passes through the band and turns the grande/petite selector ring.",
  },
  alarmSoundSelector: {
    name: 'Alarm sound selector',
    description: "A two-position selector between 5 and 6 o'clock choosing the alarm sound: N single gong or C Westminster chime. Its stem passes through the band and turns the alarm sound ring.",
  },
  alarmSwitch: {
    name: 'Alarm on/off selector',
    description: "A two-position selector at 5 o'clock choosing S silent or R ringing. Its stem runs round inside the band, and the pin at its end turns the on/off lever.",
  },
  alarmCrown: {
    name: 'Alarm winding crown',
    description: "A crown hidden in the band at 4 o'clock. When the alarm hatch is opened it pops out to wind the alarm barrel and set the alarm time.",
  },
  clickBarrelA: {
    name: 'Barrel 1 click',
    description: 'A click (pawl) that engages the ratchet teeth of movement barrel 1. It rides over the teeth only while winding and catches on the way back, so the mainspring cannot unwind.',
  },
  clickBarrelB: {
    name: 'Barrel 2 click',
    description: "A click that engages the ratchet of movement barrel 2. Mounted on the same arbor as the ratchet wheel, it blocks reverse rotation.",
  },
  clickStriking: {
    name: 'Striking barrel click',
    description: "A click that engages the striking barrel's ratchet. It keeps the chiming power from running backward.",
  },
  clickAlarm: {
    name: 'Alarm barrel click',
    description: "A click that engages the alarm barrel's ratchet. The alarm barrel is wound by its own crown at 4 o'clock, but the click mechanism is the same.",
  },

  // ── src/movement/modules/motionWorks.ts ───────────────────────────────
  cannonPinion: {
    name: 'Cannon pinion',
    description: 'A 10-tooth pinion pressed onto the end of the center arbor. It turns once per hour and drives the minute hand through the minute hand post set on top. When the time is set it turns with the center arbor while the center wheel, coupled by friction, stays put.',
  },
  minuteWheel: {
    name: 'Minute wheel',
    description: 'A 30-tooth wheel meshing with the cannon pinion. It reduces the speed to one third here.',
  },
  minutePinion: {
    name: 'Minute pinion',
    description: 'An 8-tooth pinion coaxial with the minute wheel. It drives the hour wheel, reducing the speed to one quarter again.',
  },
  hourWheel: {
    name: 'Hour wheel',
    description: 'A 32-tooth wheel fitted coaxially on the cannon pinion pipe. It turns once every 12 hours and drives the calendar transfer wheel.',
  },

  // ── src/movement/modules/keyless.ts ───────────────────────────────────
  windingStem: {
    name: 'Winding stem',
    description: 'The stem running from the crown through the crown tube into the movement. Turning the crown turns this shaft; pulling it draws the shaft out along its axis in two steps and swings the setting lever.',
  },
  stemCock: {
    name: 'Stem cock',
    description: 'A support hung from the keyless bridge that holds the inner end of the stem in a ring. The crown tube holds the outer end, so the stem turns steadily in two places.',
  },
  windingPinion: {
    name: 'Winding pinion',
    description: 'A pinion that spins freely on the stem. Only in the winding position do the teeth on its end face engage the clutch, passing power to the crown wheel.',
  },
  slidingClutch: {
    name: 'Sliding clutch (castle wheel)',
    description: 'A clutch keyed to the squared stem, turning with it. Pulling the crown makes the yoke push its groove, so it leaves the winding pinion and slides over the setting intermediate wheel.',
  },
  yoke: {
    name: 'Yoke (bascule)',
    description: "A lever whose fingertip rides in the clutch's groove. During the crown's first step the setting lever pushes it and it shifts the clutch along the stem's axis; its upper edge is an arc concentric with that lever, so it stays put during the second step.",
  },
  yokeSpring: {
    name: 'Yoke spring',
    description: 'A leaf spring that presses the yoke toward the winding position. Pushing the crown back in lets this spring return the clutch.',
  },
  settingLever: {
    name: 'Setting lever',
    description: "A lever whose pin engages the groove on the stem's neck. Pulling the crown pivots this lever first, and the beak on its other side pushes the yoke. The arm rising above it turns the crown position lever along with it, and the three notches in its sector hold the crown in its three positions.",
  },
  settingLeverSpring: {
    name: 'Crown detent spring',
    description: "A blade spring whose nose drops into one of the setting lever's three notches. The crown clicks into its winding, second time zone and time-setting positions and does not drift out of them.",
  },
  crownPositionLever: {
    name: 'Crown position lever',
    description: "The setting lever's pin pushes the short fork, and the long fork pushes the stem of the indicator plate in the band. The plate slides to show R, C or M in the window. The pin at the end of its third arm runs in a slot of the setting rocker and swings the rocker on the crown's second step.",
  },
  crownWheel: {
    name: 'Crown wheel',
    description: 'A wheel lying under the stem and meshing at right angles with the winding pinion. It has two rows of teeth, so it drives the movement-side and the striking-side pinions together.',
  },
  intermediateWindingWheel: {
    name: 'Winding intermediate wheel',
    description: 'A large wheel meshing with the ratchet wheels of both movement barrels. A single crown winds the two barrels by the same amount.',
  },
  windingRocker: {
    name: 'Winding rocker',
    description: 'A yoke that swings about the crown wheel axis. It is dragged along with the direction the crown is turned, engaging the pinion that winds the movement barrels one way and the striking barrel the other. When the striking barrel is fully wound, the stop lever pushes its pin and returns it to the middle.',
  },
  goingWindingPinion: {
    name: 'Movement winding pinion',
    description: 'The pinion on the right arm of the winding rocker. It meshes with the intermediate wheel only while the crown is turned to wind the movement barrels.',
  },
  strikingWindingPinion: {
    name: 'Striking winding pinion',
    description: 'The pinion on the left arm of the winding rocker. It meshes with the striking winding wheel only while the crown is turned backward, passing power toward the striking barrel.',
  },
  ratchetWheelA: {
    name: 'Ratchet wheel 1',
    description: "A ratchet wheel fixed to movement barrel 1's arbor. The mainspring of barrel 1 tightens as far as the intermediate wheel turns it.",
  },
  ratchetWheel: {
    name: 'Ratchet wheel 2',
    description: "A ratchet wheel fixed to movement barrel 2's arbor. Being on the same axis as the barrel's own ratchet and click, the mainspring tightens exactly as much as it is wound.",
  },
  strikingWindingWheel1: {
    name: 'Striking winding wheel 1',
    description: "A large wheel turning freely on barrel 1's arbor. It spans the long way from the crown at 12 o'clock to the striking barrel at 8 o'clock.",
  },
  strikingWindingWheel2: {
    name: 'Striking winding wheel 2',
    description: 'A small wheel fixed to an arbor that turns in a bore of the striking bridge. It gives the striking barrel the right winding direction, and the pinion at the top of the arbor reports the amount wound to the power reserve differential.',
  },
  strikingRatchetWheel: {
    name: 'Striking barrel winding wheel',
    description: 'A wheel fastened to the ratchet of the striking barrel with two screws. This barrel is wound by its drum while its arbor drives the striking train, so power is not interrupted when it is wound during a chime.',
  },
  alarmWindingPinion: {
    name: 'Alarm winding pinion',
    description: 'A pinion on the stem of the alarm crown. When the crown pops out the stem only slides inside it, and the mesh stays as it was.',
  },
  alarmWindingWheel: {
    name: 'Alarm winding wheel',
    description: 'A wheel lying over the stem and meshing at right angles with the pinion. Two blade clicks standing on its rim push the winding arbor when the crown is turned to wind, and the alarm setting pipe when it is turned backwards.',
  },
  alarmWindingArbor: {
    name: 'Alarm winding arbor',
    description: 'A long arbor. The click of the winding wheel pushes the ratchet at its upper end, and the pinion at its lower end, beyond both alarm bridges, turns the wheel on the barrel. It does not turn when the crown is turned backwards.',
  },
  alarmRatchetWheel: {
    name: 'Alarm barrel winding wheel',
    description: 'A wheel fastened to the ratchet of the alarm barrel with two screws. Turning the crown turns the drum by the same measure and tightens the alarm mainspring.',
  },
  settingIdler: {
    name: 'Setting intermediate wheel',
    description: 'A wheel lying over the stem. When the crown is pulled and the clutch comes down it meshes at right angles and turns both pinions carried by the setting rocker.',
  },
  settingRocker: {
    name: 'Setting rocker',
    description: "A plate that swings about the axis of the setting intermediate wheel. With the crown pulled one step it engages the pinion leading to the second time zone, and with the crown pulled two steps the pinion that sets the time. Both ends of its slot are arcs about the pin's own pivot, so the rocker is locked in either position.",
  },
  settingTimePinion: {
    name: 'Time-setting pinion',
    description: 'The pinion on the left arm of the setting rocker. It meshes with setting wheel 1 and turns the hands only when the crown is pulled two steps.',
  },
  settingZonePinion: {
    name: 'Second time zone setting pinion',
    description: 'The pinion on the right arm of the setting rocker. With the crown pulled one step it meshes with the wheel on the second time zone transfer shaft.',
  },
  settingWheel1: {
    name: 'Setting wheel 1',
    description: 'The wheel driven by the time-setting pinion. A long arbor links the layer beside the stem to the dial-side motion works layer.',
  },
  settingWheel2: {
    name: 'Setting wheel 2',
    description: 'A wheel linking setting wheel 1 to the minute wheel. Turning the crown in setting mode drives the motion works in reverse through this wheel.',
  },
  clickBarrelASpring: {
    name: 'Barrel 1 click spring',
    description: "A leaf spring pressing the click against the ratchet's teeth. It flexes back each time the click rides over a tooth.",
  },
  clickBarrelBSpring: {
    name: 'Barrel 2 click spring',
    description: "A leaf spring pressing the click against the ratchet's teeth. It flexes back each time the click rides over a tooth.",
  },
  clickStrikingSpring: {
    name: 'Striking barrel click spring',
    description: "A leaf spring pressing the click against the ratchet's teeth. It flexes back each time the click rides over a tooth.",
  },
  clickAlarmSpring: {
    name: 'Alarm barrel click spring',
    description: "A leaf spring pressing the click against the ratchet's teeth. It flexes back each time the click rides over a tooth.",
  },

  // ── src/movement/modules/perpetualCalendar.ts ─────────────────────────
  calendarTransferWheel: {
    name: 'Calendar transfer wheel',
    description: 'An inter-layer transfer wheel that takes power from the motion works hour wheel down into the calendar layer. With 20 teeth above and 10 below, it reduces the 24-hour wheel by exactly 2:1.',
  },
  twentyFourHourWheel: {
    name: '24-hour wheel',
    description: 'A wheel that turns exactly once per day. Its upright pin pushes the midnight cam and keeps winding the spring all day; when the cam leaps ahead at midnight, the pin travels along the empty slot and meets the cam again before dawn.',
  },
  midnightCam: {
    name: 'Midnight cam',
    description: 'A cam the 24-hour wheel turns once a day. Through the day it lifts the roller by 1.8 mm and stores energy in the spring; at midnight the roller passes the crest, the cam leaps through 100° at once, and the wheels on the same pipe turn the finger arbors of the Gregorian and Hebrew calendars.',
  },
  midnightLever: {
    name: 'Midnight lever',
    description: 'A lever that presses the midnight cam with a ruby roller. It rises 18° over the day and drops at midnight, driving the cam forward.',
  },
  midnightSpring: {
    name: 'Midnight spring',
    description: 'A leaf spring that presses the midnight lever onto the cam. The mainspring bends it little by little all day, and at midnight it gives everything back in 0.3 seconds, enough to advance the date, day, month and week together.',
  },
  dateFinger: {
    name: 'Date finger',
    description: 'An advance finger on an arbor geared 1:1 to the midnight cam. Turning 100° at midnight, it pushes the day star first and then the date star, one step each.',
  },
  monthEndPawl: {
    name: 'Month-end pawl',
    description: 'A springy pawl on the date finger\'s arbor, 45° ahead of the finger. While the wall of the shield presses its pin it passes folded; on the last day of the month it clears the wall, opens, and pushes the date star through the days that are left.',
  },
  monthEndShield: {
    name: 'Month-end shield',
    description: 'A plate turning around the finger arbor, carrying a curved wall that presses the pin of the month-end pawl. The grande bascule sets it according to the length of the month, so the point where the wall lets go of the pawl moves between the 28th and the 31st.',
  },
  dateStar: {
    name: '31-tooth date star',
    description: 'A 31-tooth star wheel that carries the date snail. It turns on the center tube, free of the center arbor. The finger pushes it one step each midnight, and at the end of the month the pawl first pushes it through the remaining days.',
  },
  monthEndTooth: {
    name: 'Month-end tooth',
    description: 'A disc turning with the date star, with a single tooth. From the 28th it comes within reach of the month-end pawl, and when the pawl opens it is pushed up to the last step before the 1st.',
  },
  dateSnail: {
    name: 'Date snail cam',
    description: 'A 31-step snail cam fixed to the underside of the date star. It rises one step a day and drops from the 31st to the 1st at once, which sends the retrograde date hand back at the end of the month. The ring below it is high only from the 5th to the 27th and holds the week shield lever aside.',
  },
  dateLever: {
    name: 'Date lever',
    description: 'A lever that reads the height of the date snail with a ruby roller. It is lifted 1.2° a day, and the gear train multiplies this by five to move the retrograde date hand on the back 6° a day.',
  },
  dateLeverSpring: {
    name: 'Date lever return spring',
    description: "A leaf spring that pushes the date lever's tail to hold the roller on the snail. When the lever drops off the 31st step, it supplies the force that returns the hand to the 1st.",
  },
  dateJumper: {
    name: 'Date jumper',
    description: "A jumper seated in the date star's tooth valleys. Once the finger has carried a tooth past its tip, the jumper pulls the star through the other half step, so the date never stops halfway.",
  },
  dateJumperSpring: {
    name: 'Date jumper spring',
    description: 'A leaf spring that presses the date jumper into the tooth valleys.',
  },
  dayStar: {
    name: '7-tooth day star',
    description: 'A 7-tooth star coaxial with the day wheel. The date finger pushes it one step at the same midnight, just before the date.',
  },
  dayJumper: {
    name: 'Day jumper',
    description: 'A jumper that locks the day star into its tooth valleys.',
  },
  dayJumperSpring: {
    name: 'Day jumper spring',
    description: 'A leaf spring that presses the day jumper into place.',
  },
  monthTransferFinger: {
    name: 'Month advance finger',
    description: 'A long finger that turns on the center tube with the date star. When the date completes its 31-step circuit and rolls over to the 1st, it advances the month star one step.',
  },
  monthStar: {
    name: '12-step month wheel',
    description: 'A 12-tooth star coaxial with the month display wheel. It turns once a year, carrying the twelve-month cam with it.',
  },
  monthJumper: {
    name: 'Month jumper',
    description: 'A jumper that locks the month wheel into its tooth valleys.',
  },
  monthJumperSpring: {
    name: 'Month jumper spring',
    description: 'A leaf spring that presses the month jumper into place.',
  },
  monthSnail: {
    name: '12-month snail cam',
    description: 'A stepped cam coaxial with the month wheel. The longer the month, the higher the step; the February step is a round pocket where the February satellite cam sits and sets the height instead. The grande bascule reads this height to set the month-end advance.',
  },
  februaryCam: {
    name: 'February satellite cam',
    description: 'A small cam sitting in the February step of the twelve-month cam and rolling around a fixed sun wheel. It turns three quarters of a turn each year, showing its four sides in rotation; in the year its one high side faces outward, February has 29 days. Being a purely mechanical 4-year cycle, just like the real thing, it gets years divisible by 4 that are not leap years wrong -- such as 2100 -- displaying 2100-02-29.',
  },
  februarySunWheel: {
    name: 'February sun wheel',
    description: 'A 15-tooth wheel fixed to the front plate with two pins. As the month wheel turns, the 20-tooth wheel of the February satellite cam rolls around it and gains three quarters of a turn a year.',
  },
  grandeBascule: {
    name: 'Grande bascule',
    description: 'A large lever that reads the height of the twelve-month cam with a ruby roller. Its other end sits in the slot of the month-end shield and sets the shield according to the length of the month. It is this lever that makes March 1 follow February 28.',
  },
  basculeSpring: {
    name: 'Grande bascule spring',
    description: 'A leaf spring that holds up the arm of the grande bascule and keeps its roller on the twelve-month cam.',
  },
  weekAdvanceFinger: {
    name: 'Week number advance finger',
    description: "A finger attached to the day star's arbor that advances the week-number wheel one step every Monday midnight.",
  },
  weekPawl: {
    name: 'Week pawl',
    description: 'A springy pawl turning 10° behind the week advance finger. When a year ends after 52 weeks, the finger has moved the wheel to 53 and the pawl pushes it one more step to week 1. On Mondays before the turn of the year the shield lever keeps it folded, so week 53 stays.',
  },
  weekStar: {
    name: '53-tooth ISO week wheel',
    description: 'A 53-tooth wheel displaying the ISO 8601 week number. The single tooth on the disc above it meets the week pawl at step 53, so in a year of 52 weeks the wheel moves one step further, to W01.',
  },
  weekLever: {
    name: 'Week shield lever',
    description: 'A lever that reads the ring under the date snail with its nose. From the 5th to the 27th the ring is high and the lever moves its curved wall toward the day arbor, folding the week pawl as it passes; around the end of the month it draws back and lets the pawl work.',
  },
  weekLeverSpring: {
    name: 'Week shield lever spring',
    description: 'A leaf spring that lifts the tail of the week shield lever and keeps its nose on the date ring.',
  },
  weekJumper: {
    name: 'Week number jumper',
    description: 'A jumper that locks the week wheel into its tooth valleys.',
  },
  weekJumperSpring: {
    name: 'Week number jumper spring',
    description: 'A leaf spring that presses the week number jumper into place.',
  },

  // ── src/movement/modules/hebrewCalendar.ts ────────────────────────────
  hebDayFinger: {
    name: 'Hebrew date finger',
    description: 'An advance finger on an arbor geared 1:1 to the midnight cam, so the two leap together. Turning 100° at midnight, it pushes the 30-tooth Hebrew date star one step. The Hebrew day begins at sunset, but as is conventional for real watches, this advances at midnight.',
  },
  hebMonthEndPawl: {
    name: 'Hebrew month-end pawl',
    description: 'A spring pawl turning 26° ahead of the date finger. While the wall of the month-length lever presses its pin it passes folded; on nights when the wall has drawn back it opens and pushes the star past the 30th at the end of a 29-day month and, in a common year, past the Adar I position.',
  },
  hebDateStar: {
    name: '30-tooth Hebrew date star',
    description: 'A 30-tooth star coaxial with the Hebrew calendar wheel. The single tooth of the plate on top of it comes in front of the month-end pawl on the 29th, so a 29-day month skips the 30th and goes straight to the 1st.',
  },
  hebMonthFinger: {
    name: 'Hebrew month finger',
    description: 'A long finger fixed to the arbor of the Hebrew date star. On the night the date goes from the 30th position to the 1st, it pushes the month star one step.',
  },
  hebMonthStar: {
    name: '13-step Hebrew month star',
    description: 'A month star with 13 positions from Tishrei to Elul. The 20-tooth wheel on top of it turns the twin wheel and through it the yearly advances and the program ring.',
  },
  hebTwinWheel: {
    name: 'Hebrew twin wheel',
    description: 'A wheel geared 1:1 to the month star and turning the opposite way, once a year. Two fingers beneath it each push one star a year, the golden number and the Yom Kippur star, and the single tooth on top offers the Adar I position of a common year to the pawl.',
  },
  hebRingIdler: {
    name: 'Hebrew ring idler',
    description: 'A 40-tooth idler turning freely on the golden number arbor. It passes the rotation of the twin wheel on to the ring reduction wheel.',
  },
  hebRingPinion: {
    name: 'Hebrew ring reduction wheel',
    description: 'A 30-tooth wheel and a 21-tooth pinion in one piece. The pinion drives the 266 inner teeth of the program ring, so the ring turns once while the month star turns 19 times.',
  },
  hebProgramWheel: {
    name: 'Hebrew program ring',
    description: 'A large ring divided into 247 positions, 13 for each of 19 years. Always in gear with the month star, it turns one position a month. The notches on its inner rim mark the 29-day months and the Adar I that a common year lacks; the raised stretches of its outer rim mark the 13-month leap years. Outside its window (years 5777-5795) it needs to be reset, just like the real mechanism.',
  },
  hebMonthLengthLever: {
    name: 'Month-length lever',
    description: 'A lever that reads the inner track of the program ring with a ruby roller. In a 30-day month the curved wall at its other end keeps the month-end pawl folded; at a notch the wall draws back and lets the pawl go. The toothed sector on the same body turns the month-length disc, which shows 29 or 30.',
  },
  hebMonthLengthLeverSpring: {
    name: 'Month-length lever spring',
    description: 'A leaf spring that pushes the arm of the month-length lever to hold the roller against the program ring. At a notch it is this force that draws the wall back.',
  },
  hebGoldenStar: {
    name: '19-step golden number star',
    description: "A 19-tooth star that counts the position within the 19-year Metonic cycle. A finger on the twin wheel pushes it one step at every Rosh Hashanah (1 Tishrei). The 38-tooth wheel beneath it turns the year counter, and the wheel at the end of its arbor turns the golden number hand at 3 o'clock.",
  },
  hebYearCounter: {
    name: 'Hebrew year counter',
    description: "A 20-tooth wheel geared to the 38-tooth wheel on the golden number arbor, turning 36° at every Rosh Hashanah. The dial's numeral display, such as year 5786, comes from this counter's accumulated rotation.",
  },
  hebYomKippurCam: {
    name: 'Yom Kippur cam',
    description: "A 19-step star and cam turning on a pipe around the golden number arbor. It moves one step on 1 Heshvan each year, and its radius gives the day in September or October on which the next Yom Kippur falls. The variation from the Hebrew calendar's postponement rules (dechiyot) is cut into this radius.",
  },
  hebYomKippurLever: {
    name: 'Yom Kippur lever',
    description: "A lever that reads the height of the Yom Kippur cam with a ruby roller. The toothed sector at its other end turns a pinion that sends the 6 o'clock hand to that year's date.",
  },
  hebYomKippurLeverSpring: {
    name: 'Yom Kippur lever spring',
    description: 'A leaf spring that supports the arm of the Yom Kippur lever and holds its roller against the cam.',
  },
  hebYomKippurPinion: {
    name: 'Yom Kippur pinion',
    description: "A 10-tooth pinion meshing with the sector of the Yom Kippur lever. The wheel joined to it by a sleeve drives the gear train to the 6 o'clock hand.",
  },
  hebLeapLever: {
    name: 'Hebrew leap-year lever',
    description: 'A lever that reads the outer rim of the program ring with a ruby roller. The toothed sector in one piece with it turns the hand pipe six times as far, to 12 or 13.',
  },
  hebLeapLeverSpring: {
    name: 'Hebrew leap-year lever spring',
    description: 'A leaf spring that holds the roller of the leap-year lever against the program ring.',
  },
  hebDateJumper: {
    name: 'Hebrew date jumper',
    description: 'A jumper pressed into the tooth valleys of the Hebrew date star. Once the push has carried a tooth past the peak, it pulls the star the rest of the way so that it never stops in between.',
  },
  hebDateJumperSpring: {
    name: 'Hebrew date jumper spring',
    description: 'A leaf spring that presses the Hebrew date jumper into the tooth valleys.',
  },
  hebMonthJumper: {
    name: 'Hebrew month jumper',
    description: 'A jumper pressed into the tooth valleys of the Hebrew month star. Once the push has carried a tooth past the peak, it pulls the star the rest of the way so that it never stops in between.',
  },
  hebMonthJumperSpring: {
    name: 'Hebrew month jumper spring',
    description: 'A leaf spring that presses the Hebrew month jumper into the tooth valleys.',
  },
  hebGoldenJumper: {
    name: 'Golden number jumper',
    description: 'A jumper pressed into the tooth valleys of the golden number star. Once the push has carried a tooth past the peak, it pulls the star the rest of the way so that it never stops in between.',
  },
  hebGoldenJumperSpring: {
    name: 'Golden number jumper spring',
    description: 'A leaf spring that presses the golden number jumper into the tooth valleys.',
  },
  hebYomKippurJumper: {
    name: 'Yom Kippur jumper',
    description: 'A jumper pressed into the tooth valleys of the Yom Kippur star. Once the push has carried a tooth past the peak, it pulls the star the rest of the way so that it never stops in between.',
  },
  hebYomKippurJumperSpring: {
    name: 'Yom Kippur jumper spring',
    description: 'A leaf spring that presses the Yom Kippur jumper into the tooth valleys.',
  },

  // ── src/movement/modules/chronograph.ts ───────────────────────────────
  chronoDriveWheel: {
    name: 'Chronograph drive wheel',
    description: 'A 30-tooth wheel carried on the rear pivot of the fourth wheel arbor, extended beyond the train bridge. It steps up the 20-turn-per-hour seconds train 3x through the 10-tooth transmission pinion to give the chronograph center wheel one revolution per minute.',
  },
  chronoTransmissionPinion: {
    name: 'Chronograph transmission pinion',
    description: 'A 10-tooth pinion that meshes with the drive wheel and turns 60 times an hour (once a minute). Transmission wheel 1 is held on the same arbor by friction.',
  },
  chronoTransmissionA: {
    name: 'Chronograph transmission wheel 1',
    description: "A 40-tooth wheel held by friction on the transmission pinion's arbor. When the clutch wheel's teeth arrive out of step with the center wheel's, it slips here by less than half a tooth so the two wheels can mesh.",
  },
  chronoTransmissionC: {
    name: 'Chronograph transmission wheel 2',
    description: "A 40-tooth idler that carries the seconds train's rotation down under the chronograph bridge. Since the tooth counts match, the speed passes through unchanged.",
  },
  chronoTransmissionD: {
    name: 'Chronograph transmission wheel 3',
    description: 'The last idler in the transfer train. It drives the driving wheel that the clutch carrier swings about.',
  },
  chronoDrivingWheel: {
    name: 'Clutch driving wheel',
    description: 'A 46-tooth wheel turning on a stud set in the back plate. The clutch carrier swings about the same stud, so the clutch wheel stays meshed with this wheel wherever the carrier stands.',
  },
  chronoClutchCarrier: {
    name: 'Clutch carrier lever',
    description: "When a pillar of the start/stop column wheel pushes its foot, this lever meshes the clutch wheel at its end with the chronograph center wheel; when a gap comes round, a spring pulls it away. The driving wheel's stud is its pivot.",
  },
  chronoClutchWheel: {
    name: 'Clutch wheel',
    description: 'A 24-tooth wheel turning on a stud at the end of the carrier. On start it meshes with the chronograph center wheel and connects the seconds train; on stop it backs off by 0.5 mm with the carrier and the teeth part.',
  },
  chronoCenterWheel: {
    name: 'Chronograph center wheel',
    description: 'A 40-tooth wheel that counts chronograph seconds. While meshed with the clutch wheel it turns exactly once per minute, and it also turns the minute advance idler beside it.',
  },
  chronoSecondsHeartCam: {
    name: 'Seconds heart cam',
    description: "The heart-shaped cam on the chronograph center arbor. At whatever angle the hammer's flat face presses, the spiral flank is pushed toward zero and the seconds hand returns.",
  },
  chronoMainSnail: {
    name: 'Main retrograde snail',
    description: 'The spiral cam on the chronograph center arbor. It raises the main retrograde rack evenly over one minute, then drops it at once as the wall passes at 60 seconds.',
  },
  chronoSplitCam: {
    name: 'Split coupling cam',
    description: "A spiral cam with a single notch, fixed on the chronograph center arbor. Normally the split wheel's roller sits in the notch and both hands turn together; when the clamps let go, the roller runs down the spiral and brings the split hand forward to the main hand.",
  },
  chronoMainRack: {
    name: 'Main retrograde rack',
    description: "A lever whose beak reads the main retrograde snail. It is raised 15 degrees a minute, turning the pinion 90 degrees with its 60-tooth sector, and when the beak falls off the snail's wall a spring snaps it back to 0 seconds.",
  },
  chronoMainRackPinion: {
    name: 'Main retrograde rack pinion',
    description: "A 10-tooth pinion meshing with the sector of the main retrograde rack. It enlarges the rack's 15 degrees to the 90-degree fan of the chronograph seconds hand.",
  },
  chronoSplitRack: {
    name: 'Split retrograde rack',
    description: "The second retrograde lever, reading the split snail. It is the main rack's twin turned 90 degrees about the center, so the two fans line up exactly.",
  },
  chronoSplitRackPinion: {
    name: 'Split retrograde rack pinion',
    description: 'A 10-tooth pinion meshing with the sector of the split retrograde rack. It moves the split seconds hand across the opposite fan.',
  },
  chronoSplitWheel: {
    name: 'Split wheel',
    description: 'An 84-tooth wheel whose tube turns around the chronograph center arbor. Normally the roller carried on its underside sits in the notch of the coupling cam and it turns with the main wheel; when the clamps grip its rim, only the split hand stops.',
  },
  chronoSplitSnail: {
    name: 'Split retrograde snail',
    description: "The spiral cam on the split wheel's tube. It raises the split retrograde rack just as the main snail does and drops it at 60 seconds.",
  },
  chronoSplitRoller: {
    name: 'Split roller lever',
    description: 'A lever carried on the split wheel that presses the coupling cam with a ruby roller. When the lobe of the isolator ring pushes its tail, the roller lifts clear of the cam.',
  },
  chronoIsolatorRing: {
    name: 'Isolator ring',
    description: "A 90-tooth ring guided by three posts on the split wheel. When the isolator's pawl catches a tooth and turns it, the lobe on its inside lifts the tail of the roller lever. It works the same whatever angle the split wheel has stopped at.",
  },
  chronoRollerSpring: {
    name: 'Roller spring',
    description: 'A blade spring that pushes the tail of the roller lever outward and holds the roller against the coupling cam. Through the spiral, this force brings the split hand up to the main hand.',
  },
  chronoClampLeft: {
    name: 'Split clamp (left)',
    description: "When a gap of the split column wheel releases its foot, a spring lays this clamp's inner edge against the rim of the split wheel. Paired with the opposite clamp, it grips without side-loading the arbor.",
  },
  chronoClampRight: {
    name: 'Split clamp (right)',
    description: 'The clamp that faces the left one across the split wheel. Both must touch together for the split hand to stop without a jolt.',
  },
  chronoIsolator: {
    name: 'Isolator',
    description: 'When the split is engaged, this lever turns the isolator ring with its pawl and lifts the roller off the coupling cam. However long the split is held, the roller does not press on the turning cam, so the seconds train carries no extra load.',
  },
  chronoMinuteIdler: {
    name: 'Minute advance idler',
    description: 'A 40-tooth wheel meshed 1:1 with the center wheel and turning the other way. The finger above it advances the minute counter star one step each minute.',
  },
  chronoMinuteStar: {
    name: 'Minute counter wheel',
    description: 'A 60-tooth star wheel advanced one step a minute by the finger. It is held on its arbor by friction, so on reset the star stays in its jumper while the arbor and hand return to zero.',
  },
  chronoMinuteHeartCam: {
    name: 'Minute counter heart cam',
    description: "The heart cam fixed on the minute counter arbor. The hammer's second face presses it so the minute counter returns to zero too.",
  },
  chronoMinuteJumper: {
    name: 'Minute counter jumper',
    description: "The nose at the end of a blade spring sits in the star's valley. Once the finger has carried the star half a step it completes the rest, and keeps the counter from standing between steps.",
  },
  chronoHourFinger: {
    name: 'Hour counter advance finger',
    description: 'The finger fixed on the minute counter arbor. Each time the minute counter completes a turn (60 minutes) it pushes the 12-tooth hour counter one step -- this is the 60:1 reduction.',
  },
  chronoHourStar: {
    name: '12-hour counter wheel',
    description: "A 12-tooth star wheel. The minute counter's finger pushes it directly, so it turns the other way and the gear train to the hand turns it back. One step is one hour, one revolution twelve.",
  },
  chronoHourHeartCam: {
    name: 'Hour counter heart cam',
    description: "The heart cam fixed on the hour counter arbor. The hammer's third face presses it, so the 12-hour counter returns in the same motion.",
  },
  chronoHourJumper: {
    name: 'Hour counter jumper',
    description: "A blade-spring jumper that presses into the 12-tooth star's valleys so the hour counter hand stands exactly on its marks.",
  },
  chronoResetHammer: {
    name: 'Reset hammer (3-faced)',
    description: 'A three-faced hammer that presses the seconds, minute and hour heart cams together. When a gap of the reset column wheel releases its foot, a spring drops it on the cams and all three counters return to zero; the next pillar lifts it again.',
  },
  chronoBrake: {
    name: 'Brake lever',
    description: 'A blocking lever that presses the rim of the chronograph center wheel on stop. It reads the same column wheel as the clutch carrier, one pillar out of step, so it grips as the clutch parts and lets go as the clutch meshes.',
  },
  chronoCrownLever: {
    name: 'Crown pusher lever',
    description: "A lever that turns when the crown pusher's rod, coming through the stem, presses its upper arm. Its arbor passes through the chronograph bridge to the lower arm, whose hook and pawl step the start/stop wheel and the reset wheel together.",
  },
  chronoStartHook: {
    name: 'Start/stop hook',
    description: 'A long hooked pawl hung on the crown lever. When the lever turns, the beak at its end pulls a ratchet tooth of the start/stop column wheel and turns it one step.',
  },
  chronoResetPawl: {
    name: 'Reset pawl',
    description: 'A pawl hung on the crown lever. At the same moment as the hook it pushes a tooth of the reset column wheel and turns it one step. As the lever returns it rides over the back of the next tooth.',
  },
  chronoSplitLever: {
    name: 'Split pusher lever',
    description: "A lever that turns when the foot of the 11 o'clock rattrapante pusher presses its heel. The pawl at its other end steps the split column wheel.",
  },
  chronoSplitPawl: {
    name: 'Split pawl',
    description: 'A pawl hung on the split lever. Each press of the pusher makes it push a tooth of the split column wheel and turn it one step.',
  },
  chronoStartJumper: {
    name: 'Start/stop wheel jumper',
    description: 'A jumper that sits in the ratchet valleys of the start/stop column wheel and stands the wheel exactly on each step. Once the pawl has carried a tooth tip past it, it completes the rest, and it keeps the wheel from being dragged back as the pawl returns.',
  },
  chronoStartJumperSpring: {
    name: 'Start/stop wheel jumper spring',
    description: 'The blade spring that presses the jumper on the ratchet of the start/stop column wheel.',
  },
  chronoSplitJumper: {
    name: 'Split wheel jumper',
    description: 'A jumper that sits in the ratchet valleys of the split column wheel and stands the wheel exactly on each step. Once the pawl has carried a tooth tip past it, it completes the rest, and it keeps the wheel from being dragged back as the pawl returns.',
  },
  chronoSplitJumperSpring: {
    name: 'Split wheel jumper spring',
    description: 'The blade spring that presses the jumper on the ratchet of the split column wheel.',
  },
  chronoResetJumper: {
    name: 'Reset wheel jumper',
    description: 'A jumper that sits in the ratchet valleys of the reset column wheel and stands the wheel exactly on each step. Once the pawl has carried a tooth tip past it, it completes the rest, and it keeps the wheel from being dragged back as the pawl returns.',
  },
  chronoResetJumperSpring: {
    name: 'Reset wheel jumper spring',
    description: 'The blade spring that presses the jumper on the ratchet of the reset column wheel.',
  },
  chronoCrownLeverSpring: {
    name: 'Crown lever spring',
    description: 'The blade spring that returns the crown lever to its stop pin and lifts the pusher with it.',
  },
  chronoSplitLeverSpring: {
    name: 'Split lever spring',
    description: "The blade spring that returns the split lever to its stop pin and pushes the 11 o'clock pusher back out.",
  },
  chronoStartHookSpring: {
    name: 'Hook spring',
    description: "The blade spring that holds the hook's beak in the ratchet valleys of the start/stop column wheel.",
  },
  chronoResetPawlSpring: {
    name: 'Reset pawl spring',
    description: "The blade spring that holds the reset pawl's beak in the ratchet valleys of the reset column wheel.",
  },
  chronoSplitPawlSpring: {
    name: 'Split pawl spring',
    description: "The blade spring that holds the split pawl's beak in the ratchet valleys of the split column wheel.",
  },
  chronoClutchSpring: {
    name: 'Clutch carrier spring',
    description: 'The blade spring that moves the clutch carrier when a gap of the column wheel comes round, parting the clutch wheel from the center wheel.',
  },
  chronoBrakeSpring: {
    name: 'Brake spring',
    description: 'The blade spring that presses the brake pad on the rim of the center wheel. This force holds the stopped seconds hand.',
  },
  chronoClampLeftSpring: {
    name: 'Clamp spring (left)',
    description: 'The blade spring that pushes the left clamp toward the split wheel.',
  },
  chronoClampRightSpring: {
    name: 'Clamp spring (right)',
    description: 'The blade spring that pushes the right clamp toward the split wheel.',
  },
  chronoIsolatorSpring: {
    name: 'Isolator spring',
    description: 'The blade spring that drops the isolator when a gap of the column wheel comes round, so its pawl turns the ring.',
  },
  chronoHammerSpring: {
    name: 'Reset hammer spring',
    description: 'The stout blade spring that drops the reset hammer on the heart cams. All the force that returns the three counters to zero comes from here.',
  },
  chronoMainRackSpring: {
    name: 'Main retrograde rack spring',
    description: 'The blade spring that holds the beak of the main retrograde rack on its snail and snaps the seconds hand back to 0 when it falls off the wall.',
  },
  chronoSplitRackSpring: {
    name: 'Split retrograde rack spring',
    description: 'The blade spring that holds the beak of the split retrograde rack on its snail and snaps the split hand back to 0 at 60 seconds.',
  },

  // ── src/movement/modules/astro.ts ─────────────────────────────────────
  astroCenterArbor: {
    name: 'Astronomical transfer arbor',
    description: "A transfer arbor that extends the rear pivot of the center wheel's arbor, thinned down, beyond the train bridge jewel. Carries the one-revolution-per-hour drive straight through to the back astronomical layer.",
  },
  astroCenterPinion: {
    name: 'Astronomical drive pinion',
    description: 'A 15-tooth pinion at the end of the astronomical transfer arbor. It drives the whole astronomical layer from the center arbor, turning once per hour, and is turned on the arbor to make up the difference when the time zone changes.',
  },
  astroDayReduction: {
    name: 'Astronomical 24-hour reduction wheel',
    description: 'A reduction stage combining a 90-tooth wheel and a 15-tooth pinion on one arbor. Together with the next 60-tooth wheel it makes an exact 24:1 ratio.',
  },
  astroSolarDayWheel: {
    name: 'Mean solar day wheel',
    description: 'A 60-tooth wheel that turns exactly once per mean solar day. The sidereal time, moon phase, and annual cam trains all branch off from here.',
  },
  astroSiderealPinion1: {
    name: 'Sidereal time 51-tooth wheel',
    description: 'A 51-tooth wheel coaxial with the mean solar day wheel. Together with the following 49/79/82-tooth wheels it produces the sidereal ratio 1.002737680 (error 0.02 s/day).',
  },
  astroSiderealStack: {
    name: 'Sidereal time intermediate wheel',
    description: 'An intermediate stage of the sidereal time train, carrying a 49-tooth wheel and a 79-tooth wheel on one arbor.',
  },
  astroSiderealDayWheel: {
    name: 'Sidereal day wheel',
    description: 'An 82-tooth wheel that turns once per sidereal day (23h 56m 4s). It directly drives the back-side star chart disc and the sidereal-time hour hand.',
  },
  astroSiderealMinutePinion1: {
    name: 'Sidereal minute step-up wheel',
    description: 'A 60-tooth wheel coaxial with the sidereal day wheel. Together with the following 15/90/15-tooth wheels it steps up 24x to drive the sidereal-time minute hand.',
  },
  astroSiderealMinuteStack: {
    name: 'Sidereal minute intermediate wheel',
    description: 'A step-up stage carrying a 15-tooth wheel and a 90-tooth wheel on one arbor.',
  },
  astroSiderealHourWheel: {
    name: 'Sidereal hour wheel',
    description: 'A 15-tooth wheel that turns once per sidereal hour. It drives the minute hand of the back-side sidereal time subdial.',
  },
  astroAnnualPinion1: {
    name: 'Annual reduction pinion 1',
    description: 'A 12-tooth pinion coaxial with the mean solar day wheel. It is the first link of a three-stage reduction continuing through 89/97/99 teeth.',
  },
  astroAnnualStack1: {
    name: 'Annual reduction wheel 1',
    description: 'A reduction stage carrying an 89-tooth wheel and a 13-tooth pinion on one arbor.',
  },
  astroAnnualStack2: {
    name: 'Annual reduction wheel 2',
    description: 'A reduction stage carrying a 97-tooth wheel and a 15-tooth pinion on one arbor.',
  },
  astroAnnualWheel: {
    name: 'Annual wheel',
    description: 'A 99-tooth wheel that turns exactly once per tropical year (365.2422 days). The sunrise/sunset cams and the equation-of-time kidney cam are mounted on this arbor.',
  },
  astroSunriseCam: {
    name: 'Sunrise annual cam',
    description: "An annual cam machined with a year's worth of sunrise times for the owner city's latitude/longitude. Changing the city re-cuts and re-fits the cam, just as on the real watch.",
  },
  astroSunriseFollower: {
    name: 'Sunrise follower lever',
    description: "A lever that reads the sunrise cam's profile with a ruby roller. Its arbor passes out through the astronomical bridge, where a gear train multiplies the angle by six to turn the sunrise hand on the back.",
  },
  astroSunriseSpring: {
    name: 'Sunrise lever return spring',
    description: "A leaf spring that keeps the sunrise lever's roller pressed against the cam surface.",
  },
  astroSunsetCam: {
    name: 'Sunset annual cam',
    description: "An annual cam machined with a year's worth of sunset times for the owner city.",
  },
  astroSunsetFollower: {
    name: 'Sunset follower lever',
    description: "A lever that reads the sunset cam's profile. Its arbor turns in a long bore in the astronomical bridge, and a gear train multiplies the angle by six to turn the sunset hand on the back.",
  },
  astroSunsetSpring: {
    name: 'Sunset lever return spring',
    description: "A leaf spring that keeps the sunset lever's roller pressed against the cam surface.",
  },
  astroMoonPinion1: {
    name: 'Moon phase drive pinion',
    description: 'A 14-tooth pinion coaxial with the mean solar day wheel. Two reductions lead to the moon transfer arbor, and the gear train under the front dial brings the moon disc to one revolution per 59.0611562 days.',
  },
  astroMoonReductionWheel: {
    name: 'Moon phase reduction wheel',
    description: 'A moon-phase reduction stage carrying a 123-tooth wheel and a 13-tooth pinion on one arbor.',
  },
  astroMoonTransferArbor: {
    name: 'Moon phase transfer arbor',
    description: 'A transfer shaft running 31 mm from the back astronomical layer through both main plates to just under the front dial. At radius 27 it is the only vertical path that clears the chime gongs (innermost 28.1), barrels, and bridges.',
  },

  // ── src/movement/modules/handWorks.ts ─────────────────────────────────
  handCock: {
    name: "3 o'clock hand cock",
    description: "A small cock spanning the Hebrew month star and twin wheel. The fixed pin on which the two hand pipes of the 3 o'clock sub-dial turn stands on it.",
  },
  handHourTrain: {
    name: 'Hour hand train',
    description: "A gear train that branches off the calendar transfer arbor, which turns 3.2 times in 24 hours, and runs to the pipe of the hour hand at 12 o'clock. Six idlers bring it to two turns a day.",
  },
  handWorldTrain: {
    name: 'World time train',
    description: 'A gear train carrying one turn a day from the calendar transfer arbor to the pipe of the central world time disc. The last wheel grips the pipe by friction, so when the owner city changes the disc stays on UTC and only the wheel slips.',
  },
  handSecondsTrain: {
    name: 'Seconds hand train',
    description: "The fourth wheel drives a 6-tooth pinion alongside the tourbillon pinion. Its arbor rises to the front plate, and this train passes the one turn per minute on to the pipe of the small seconds at 6 o'clock.",
  },
  handAlarmTrain: {
    name: 'Alarm setting hands train',
    description: "A gear train that carries the turn of the alarm differential ring up to the dial on a through arbor to drive the alarm hour hand at 12 o'clock, then steps it up 12 times to turn the alarm minute hand. The two hands read back exactly the time that was set.",
  },
  handMoonTrain: {
    name: 'Moon phase train',
    description: "A gear train carrying the rotation of the moon transfer arbor, which rises from the back astronomical layer, to 12 o'clock. It splits in two at the end and turns the moon disc once in 59 days and the moon age hand once in 29.5 days.",
  },
  handGoldenTrain: {
    name: 'Golden number train',
    description: "A pair of wheels meshing 1:1 directly from the end of the arbor of the golden number star, which turns once in 19 years, to the inner pipe of the 3 o'clock sub-dial.",
  },
  handHebrewDateTrain: {
    name: 'Hebrew date train',
    description: "A 1:1 gear train from the Hebrew calendar wheel (on the date star's arbor) to the Hebrew date hand at 6 o'clock. The first idler turns separately on the upper part of the world time train's stud.",
  },
  handYomKippurTrain: {
    name: 'Yom Kippur train',
    description: "A gear train that carries the angle of the pinion turned by the Yom Kippur lever to the retrograde hand at 6 o'clock. It multiplies the lever's angle by seven, spreading one day over 2.5°.",
  },
  handChronoHourTransfer: {
    name: 'Chronograph hour train (back)',
    description: "The rear gear train from the arbor of the chronograph 12-hour counter to a through shaft at the edge. It turns the counter's reversed rotation back, and the through shaft passes both plates and brings the rotation to the front.",
  },
  handChronoHourTrain: {
    name: 'Chronograph hour train (front)',
    description: "The front gear train that carries the 12-hour counter's rotation from the through shaft to the pipe of the chronograph hand at 3 o'clock.",
  },
  handSplitTransfer: {
    name: 'Split-seconds train (back)',
    description: 'The rear gear train from the arbor of the split retrograde rack pinion to a through shaft at the edge.',
  },
  handSplitTrain: {
    name: 'Split-seconds train (front)',
    description: 'The front gear train that passes the pinion angle 1:1 from the through shaft to the pipe of the central split retrograde seconds hand. It shares three studs with the chronograph seconds train and turns on the layer below it.',
  },
  handChronoSecondsTransfer: {
    name: 'Chronograph seconds train (back)',
    description: 'The rear gear train from the arbor of the main retrograde rack pinion to a through shaft at the edge.',
  },
  handChronoSecondsTrain: {
    name: 'Chronograph seconds train (front)',
    description: 'The front gear train that passes the pinion angle 1:1 from the through shaft to the pipe of the central chronograph retrograde seconds hand.',
  },
  handChronoMinuteTransfer: {
    name: 'Chronograph minute train (back)',
    description: 'The rear gear train from the arbor of the chronograph 60-minute counter to a through shaft at the edge.',
  },
  handChronoMinuteTrain: {
    name: 'Chronograph minute train (front)',
    description: "The front gear train that carries the 60-minute counter's rotation from the through shaft to the pipe of the chronograph hand at 9 o'clock. Two of its middle idlers turn at the very top of the chronograph seconds train's studs.",
  },
  handWeekdayTransfer: {
    name: 'Day-of-week train (front)',
    description: 'The gear train from the day wheel in the front calendar layer to a through shaft at the edge. The through shaft brings the rotation to the back.',
  },
  handWeekdayTrain: {
    name: 'Day-of-week train (back)',
    description: "A gear train that passes the star's step 1:1 from the through shaft to the pipe of the day-of-week hand on the back. It turns around the two second time zone pipes on the same pivot.",
  },
  handDateTransfer: {
    name: 'Date train (front)',
    description: 'The gear train that multiplies the angle of the lever reading the date snail by three and carries it to a through shaft at the edge.',
  },
  handDateTrain: {
    name: 'Date train (back)',
    description: "The gear train from the through shaft to the pipe of the central retrograde date hand on the back. Together with the front train it turns the lever's 36° into the hand's 180°.",
  },
  handMonthTransfer: {
    name: 'Month train (front)',
    description: 'The gear train from the month wheel in the front calendar layer to a through shaft at the edge.',
  },
  handMonthTrain: {
    name: 'Month train (back)',
    description: "A gear train that passes the star's step 1:1 from the through shaft to the pipe of the month hand on the back.",
  },
  handWeekTransfer: {
    name: 'ISO week train (front)',
    description: 'The gear train from the arbor of the 53-tooth week star in the front calendar layer to a through shaft at the edge.',
  },
  handWeekTrain: {
    name: 'ISO week train (back)',
    description: "A gear train that passes the star's step 1:1 from the through shaft to the pipe of the ISO week hand on the back.",
  },
  handAnnualTrain: {
    name: 'Annual hand train',
    description: 'A 1:1 gear train from the arbor of the annual wheel, which turns once per tropical year, to the pipe of the central annual hand on the back.',
  },
  handStarTrain: {
    name: 'Star disc train',
    description: "A gear train from the arbor of the sidereal day wheel through one idler to the pipe of the central star disc on the back. The disc turns counterclockwise, as the sky does. The last wheel grips the pipe by friction, so only the disc slips when it is set to the owner city's longitude.",
  },
  handSunTrain: {
    name: 'Star chart Sun train',
    description: 'A gear train that branches off the third idler of the second time zone train to the Sun hand of the star chart. The hand turns once per mean solar day, so it falls about four minutes a day behind the star disc and exactly one turn a year. The last wheel grips the pipe by friction.',
  },
  handSiderealMinuteTrain: {
    name: 'Sidereal minute train',
    description: "A gear train from the arbor of the wheel that turns once per sidereal hour to the pipe of the sidereal minute hand at 12 o'clock on the back.",
  },
  handSiderealHourTrain: {
    name: 'Sidereal hour train',
    description: "A gear train that carries one turn per sidereal day from the arbor of the sidereal day wheel to the pipe of the sidereal hour hand at 12 o'clock on the back.",
  },
  handSecondZoneTrain: {
    name: 'Second time zone train',
    description: 'A gear train that halves the rotation of the astronomical reduction wheel arbor, which turns four times a day, for the pipe of the second time zone hour hand, then gears it up 12:1 for the minute hand. The last wheel grips the hour pipe by friction, so only these two hands slip when the crown moves the hour hand.',
  },
  handEquationTrain: {
    name: 'Equation of time train',
    description: "A gear train from the arbor of the kidney cam follower to the pipe of the central equation hand on the back. It turns the lever's ±10° into ±60°.",
  },
  handSunriseTrain: {
    name: 'Sunrise train',
    description: "A gear train from the arbor of the sunrise follower to the pipe of the sunrise hand below. It multiplies the lever's angle by six, so 1° of the lever is 24 minutes.",
  },
  handSunsetTrain: {
    name: 'Sunset train',
    description: "A gear train from the arbor of the sunset follower to the pipe of the sunset hand below. It multiplies the lever's angle by six.",
  },
  handMovementReserveTrain: {
    name: 'Movement reserve train',
    description: "A gear train that takes the angle of the movement differential's carrier up a through shaft to the dial and turns the hand in the sector to the right of 12 o'clock.",
  },
  handStrikingReserveTrain: {
    name: 'Striking reserve train',
    description: "A gear train that slows the striking differential's carrier through two idlers and a through shaft to turn the hand in the 8 o'clock sector.",
  },
  handHebrewMonthTrain: {
    name: 'Hebrew month train',
    description: 'A 14-tooth pinion in mesh with the inner teeth of the Hebrew program ring. Each step of the ring turns it a thirteenth of a revolution, moving the month-name disc on the same pipe on to the next month.',
  },
  handHebrewWeekdayTrain: {
    name: 'Hebrew weekday train',
    description: 'The through shaft that carries the weekday wheel to the back also drives this branch at its dial end. It turns the disc of Hebrew weekday names a seventh of a revolution at midnight.',
  },
  handHebrewLengthTrain: {
    name: 'Hebrew month-length train',
    description: 'A 14-tooth pinion in mesh with the toothed sector of the month-length lever. It enlarges the 4.1° swing of the lever to 30.6° and shifts the disc printed with 29 and 30.',
  },
  handNightSilenceTrain: {
    name: 'Night silence train',
    description: 'The arbor of a pinion in mesh with the inner teeth of the silence selector ring rises above the front plate, where one pair of wheels passes the position of the S-N-C selector to its disc.',
  },
  handChronoStateTrain: {
    name: 'Chronograph state train',
    description: 'A wheel hung below the start/stop column wheel turns a through-arbor by way of one idler. Each push of the crown pusher turns the column wheel by 30°, which the train doubles to 60° to move the disc at the tip of the arbor one step.',
  },
  handDayLengthTrain: {
    name: 'Day length train',
    description: 'A gear train that branches off the sunrise train and runs below the tourbillon aperture to the sunset subdial. It turns the disc on the sunset axis exactly like the sunrise hand, so the difference between the two times appears on the disc scale.',
  },
  handSecondZoneDayTrain: {
    name: 'Second time zone day/night train',
    description: 'A gear train that takes the rotation of the second time zone hour pipe, halves it, and turns the half-day, half-night disc once a day.',
  },
  yearTrain: {
    name: 'Year train',
    description: 'Three idlers that branch off the first idler of the month hand train and carry the rotation to the year finger, which turns once a year.',
  },
  yearFinger: {
    name: 'Year finger',
    description: 'A finger on an arbor that turns once a year with the month hand. It moves 30° each month, and only on the night from December to January does it push a tooth of the year star one step on.',
  },
  yearStar: {
    name: 'Year star, 20 steps',
    description: 'A 20-tooth star that steps once at midnight on January 1. Its integral pipe carries the disc printed with the years and the leap-year cycle.',
  },
  yearJumper: {
    name: 'Year jumper',
    description: 'A jumper pressed into the tooth gaps of the year star. Once the finger pushes a tooth past the tip, it pulls the star the rest of the way so the year stops in the middle of the window.',
  },
  yearJumperSpring: {
    name: 'Year jumper spring',
    description: 'A blade spring that presses the year jumper into the tooth gaps.',
  },
  zoneShaft: {
    name: 'Second time zone transfer shaft',
    description: "A shaft running through the chronograph bridge and the back plate. When the crown is pulled one step, the wheel at its front end meshes with a setting pinion and carries the crown's rotation to the back.",
  },
  zoneTrain: {
    name: 'Second time zone setting train',
    description: 'Two idlers that carry the rotation of the through shaft to the driving wheel of the yoke.',
  },
  zoneDriveWheel: {
    name: 'Second time zone driving wheel',
    description: 'Two wheels sit on one sleeve with the yoke plate held between them. The way it turns sweeps the yoke over and engages one of the two pinions.',
  },
  zoneRocker: {
    name: 'Second time zone yoke',
    description: 'A plate that tilts about the sleeve of the driving wheel. Turning the crown one way engages the hour pinion, the other way the city pinion. When the crown is left alone, the advancing hour hand pushes its pinion away and frees itself.',
  },
  zoneHourPinion: {
    name: 'Second time zone hour pinion',
    description: 'A two-layer pinion turning in a hole in the yoke plate. The upper layer always meshes with the driving wheel; when the lower layer meshes with the wheel on the second time zone hour pipe, it pushes the friction-held hour hand forward an hour at a time.',
  },
  zoneCityPinion: {
    name: 'City pinion',
    description: 'A pinion turning on a post on the yoke. It meshes with the wheel of the city star when the crown is turned the other way.',
  },
  cityStar: {
    name: 'City star',
    description: 'A star with one step for each of the 24 cities, in one piece with the wheel that the city pinion drives. Its pipe carries the disc printed with the city names.',
  },
  cityJumper: {
    name: 'City jumper',
    description: 'Pressed into the tooth gaps of the city star, it stops the city name in the middle of the window when the crown is released.',
  },
  cityJumperSpring: {
    name: 'City jumper spring',
    description: 'A blade spring that presses the city jumper into the tooth gaps.',
  },
  handAlarmSoundTrain: {
    name: 'Alarm sound train',
    description: 'A pinion in mesh with the inner teeth of the alarm sound ring turns a through shaft up to the dial, and a gear train there brings the name of the chosen sound into the window.',
  },
  handAlarmReserveTrain: {
    name: 'Alarm reserve train',
    description: "A gear train that takes the angle of the alarm differential's carrier up a through shaft to the dial and turns the hand in the 4 o'clock sector. The wheel on the hand's pipe also turns the disc that reports an unwound alarm.",
  },
  handSonnerieModeTrain: {
    name: 'Sonnerie mode train',
    description: "A gear train above the front plate that carries the turn of the mode pinion (silent, petite, grande) to the 8 o'clock mode hand.",
  },
  handAlarmOnTrain: {
    name: 'Alarm S/R train',
    description: "A gear train in which the on/off lever's toothed sector drives the through shaft's pinion directly, turning the lever's 7° into the 60° of the 4 o'clock S/R hand.",
  },
  handMonthsInYearTrain: {
    name: 'Hebrew 12/13-month train',
    description: "A hand pipe meshing with the toothed sector of the leap-year lever, which reads the outer rim of the Hebrew program ring, multiplying its angle by six. At the upper right of 12 o'clock it points to 12 or 13, the number of months in the current year.",
  },
  handMinutePost: {
    name: 'Minute hand post',
    description: 'A slender post pressed onto the end of the center arbor. It passes through the middle of the pipes stacked at the center and turns the minute hand on top together with the cannon pinion.',
  },

  // ── src/movement/modules/equation.ts ──────────────────────────────────
  equationKidneyCam: {
    name: 'Equation of time kidney cam',
    description: "A kidney-shaped cam fixed to the annual wheel. It is machined for a full year so that the angle of the follower lever is exactly proportional to that day's equation of time (apparent solar time minus mean solar time).",
  },
  equationFollower: {
    name: 'Equation of time follower lever',
    description: "A lever that reads the kidney cam's radius with a ruby roller. A gear train multiplies its ±10° by six to turn the ±16-minute hand.",
  },
  equationReturnSpring: {
    name: 'Equation of time return spring',
    description: "A leaf spring that keeps the follower's roller pressed against the kidney cam face at all times. It supplies the force that returns the lever as the cam recedes.",
  },

  // ── src/movement/modules/repeater.ts ──────────────────────────────────
  repeaterDriveWheel: {
    name: 'Repeater drive wheel',
    description: 'A 34-tooth wheel press-fitted to the center arbor (one revolution per hour). Being on the same shaft as the cannon pinion, the whole snail series stays exactly in step with the time.',
  },
  repeaterQuarterArborWheel: {
    name: 'Quarter arbor wheel',
    description: 'A 34-tooth wheel meshing 1:1 with the drive wheel, turning once per hour. The quarter snail and minute snail are mounted coaxially on this arbor.',
  },
  repeaterHourIndexPinion: {
    name: 'Hour index pinion',
    description: "A 16-tooth pinion riding loosely on the quarter arbor. Two pins make it one body with the surprise piece, so it follows as the slots in the snails push those pins, and it turns the hour index wheel.",
  },
  repeaterHourIndexWheel: {
    name: 'Hour index wheel',
    description: 'A 16-tooth wheel that turns once per hour. A finger set into it advances the hour snail star one step each hour. When the star jumps it shoves the finger back, sending the pinion and surprise piece ahead.',
  },
  repeaterHourIndexFinger: {
    name: 'Hour index finger',
    description: "An advance finger riveted to the hour index wheel. A little over a minute before the hour it starts pushing a tooth of the 12-tooth star, and six seconds before the hour the jumper passes the tooth tip and the star jumps. The following tooth then strikes the finger's back and sends the surprise piece out.",
  },
  repeaterHourStar: {
    name: 'Hour snail star',
    description: 'A 12-tooth star wheel carrying the hour snail. The index finger pushes it nearly half a step and the jumper pulls it the rest of the way just before the hour. If a dropped rack has not come back up yet, the star waits until it has.',
  },
  repeaterHourStarJumper: {
    name: 'Hour star jumper',
    description: "A jumper that presses into the 12-tooth star's valleys, seating the snail exactly on each step. The moment its beak passes a tooth tip, it pulls the star to the next valley in one go.",
  },
  repeaterHourStarJumperSpring: {
    name: 'Hour star jumper spring',
    description: "A leaf spring that presses the jumper into the star's valleys. The force it stores while the finger pushes the star makes the star jump and carries the night-silence wheel along with it.",
  },
  repeaterHourSnail: {
    name: 'Hour snail',
    description: "A 12-step snail cam. From 1 o'clock (shallowest step) to 12 o'clock (deepest step), the step depth directly gives the number of strikes.",
  },
  repeaterQuarterSnail: {
    name: 'Quarter snail',
    description: 'A 4-step snail cam. Mounted coaxially on the quarter arbor and turning once per hour, it records the number of quarters elapsed (0-3) as step depth.',
  },
  repeaterMinuteSnail: {
    name: 'Minute snail',
    description: 'A snail cam whose 15-step lobe repeats four times per revolution. Coaxial with the quarter snail, it reads the minutes elapsed (0-14) within the current quarter.',
  },
  repeaterSurprisePiece: {
    name: 'Surprise piece',
    description: 'Two plates joined by pins, with the quarter and minute snails between them. When the hour star jumps six seconds before the hour, its force sends the piece 3° ahead, and its lips cover the deep steps where the two snails still show 45 and 14 minutes. Whenever it strikes, the new hour never comes with the old quarter and minutes.',
  },
  repeaterHourRack: {
    name: 'Hour rack',
    description: 'A rack that drops onto the hour snail when actuated, recording the number of strikes. Its 12 teeth are gathered one at a time, per strike, by the gathering pallet.',
  },
  repeaterQuarterRack: {
    name: 'Quarter rack',
    description: 'A rack that drops onto the quarter snail, recording how many times the two-note ding-dong should sound. It has at most 3 teeth. Its beak is a thin blade that bends sideways when the hour passes mid-strike and the wall of the snail pushes it.',
  },
  repeaterMinuteRack: {
    name: 'Minute rack',
    description: 'A rack that drops onto the minute snail, recording the minutes elapsed since the last quarter (0-14). With 14 teeth, it is the finest-pitched rack in the repeater. Its beak is a thin blade that bends sideways when a quarter passes mid-strike and the wall of the snail pushes it.',
  },
  repeaterHourRackSpring: {
    name: 'Hour rack spring',
    description: "A leaf spring that presses the rack against the snail's steps. It keeps contact at all times, even as the rack retreats by however much the gathering pallet has gathered.",
  },
  repeaterQuarterRackSpring: {
    name: 'Quarter rack spring',
    description: "A leaf spring that presses the rack against the snail's steps. It keeps contact at all times, even as the rack retreats by however much the gathering pallet has gathered.",
  },
  repeaterMinuteRackSpring: {
    name: 'Minute rack spring',
    description: "A leaf spring that presses the rack against the snail's steps. It keeps contact at all times, even as the rack retreats by however much the gathering pallet has gathered.",
  },
  repeaterHourPallet: {
    name: 'Hour gathering pallet',
    description: 'A three-armed pallet on the hour arbor of the striking train. It turns 120 degrees per low-note strike and gathers one tooth of the hour rack; when the rack is fully home, an arm catches on its shoulder and the hour arbor is locked.',
  },
  repeaterQuarterPallet: {
    name: 'Quarter gathering pallet',
    description: 'A three-armed pallet that gathers one quarter-rack tooth per ding-dong pair. The star below it is blocked by the rim of the hour rack while that rack is down, so the quarters begin only after all the hours have been struck.',
  },
  repeaterMinutePallet: {
    name: 'Minute gathering pallet',
    description: 'A six-armed pallet that gathers one minute-rack tooth per strike. The two stars below it are released only once both the hour rack and the quarter rack are home.',
  },
  repeaterSlide: {
    name: 'Repeater slide',
    description: "The actuating slide whose tip is pushed by the repeater knob on the case. It carries the all-or-nothing hook round with it, and as its spring returns it, it cocks the trigger again.",
  },
  repeaterTriggerLever: {
    name: 'Repeater trigger lever',
    description: 'A lever held back by the all-or-nothing hook against its spring. The moment it is let go it snaps over and lifts all the rack hooks at once, so the three racks drop together onto their snails.',
  },
  repeaterAllOrNothing: {
    name: 'All-or-nothing piece',
    description: 'A hook that lets the trigger go only once the slide has been pushed past 90% of its travel. Anything less leaves the trigger caught and the repeater silent, so a half-hearted push can never strike the wrong time.',
  },
  repeaterSlideSpring: {
    name: 'Slide spring',
    description: 'A flat spring that brings the slide back when the finger lets go. Its return stroke also cocks the trigger again.',
  },
  repeaterTriggerSpring: {
    name: 'Trigger spring',
    description: 'A flat spring that leans on the caught trigger and, once it is released, throws all the rack hooks open in one stroke.',
  },
  repeaterAllOrNothingSpring: {
    name: 'All-or-nothing spring',
    description: 'A flat spring that keeps the hook pressed toward the catch of the trigger.',
  },

  // ── src/movement/modules/sonnerie.ts ──────────────────────────────────
  sonnerieBarrelWheel: {
    name: 'Striking barrel great wheel',
    description: "A 28-tooth great wheel that the striking barrel's arbor carries above the striking bridge. It is the starting point of the striking power shared by the sonnerie and repeater.",
  },
  sonnerieIntermediateWheel: {
    name: 'Striking train intermediate wheel',
    description: 'An intermediate stage carrying an 8-leaf pinion meshing with the great wheel and two wheels on one arbor. The 24-tooth wheel drives the fly that holds the speed; the 36-tooth wheel above it sends the power around below the tourbillon to the pin drum and the hammer cams.',
  },
  sonneriePinDrum: {
    name: 'Westminster pin drum',
    description: "A cylinder with all 40 notes of the four-quarter melody set as pins. One hour's worth of chiming is exactly one revolution, and as the pins pass they raise and release the hammers' own tails. The ring at its upper end is driven by the first differential.",
  },
  strikeTransferA: {
    name: 'Striking transfer wheel 1',
    description: 'A 43-tooth wheel that takes the power from the intermediate wheel of the striking barrel and carries it along beneath the tourbillon. Every striking function gets its power from the barrel along this path.',
  },
  strikeTransferB: {
    name: 'Striking transfer wheel 2',
    description: "A 26-tooth wheel that runs along the 6 o'clock edge just below the tourbillon and links the neighbouring transfer wheel to the differential input wheel.",
  },
  strikeInputWheel: {
    name: 'Drum differential input wheel',
    description: 'A two-storey wheel that takes the power on its lower 28 teeth and drives the carrier of the pin drum differential with its upper 41 teeth. It turns four and a half times per barrel revolution.',
  },
  strikeDrumCarrier: {
    name: 'Drum differential carrier',
    description: 'A carrier with four planet pinions, driven by the barrel. While the drum is free it turns the drum; once the drum is locked it turns the sun wheel.',
  },
  strikeDrumSun: {
    name: 'Drum differential sun wheel',
    description: 'The wheel that takes over the power of the carrier when the drum has finished the melody and locked, and passes it on to the hour differential. The 10-leaf pinion at its lower end sits between the planets.',
  },
  strikeHourCarrier: {
    name: 'Hour differential carrier',
    description: 'A carrier driven by the power passed on from the drum differential. While the hour rack is down it turns the hour arbor; once that arbor is locked it turns the outer ring.',
  },
  strikeHourRing: {
    name: 'Hour differential ring',
    description: 'The ring that passes the power on towards the quarters after the hour arbor has locked. Its 30 inner teeth mesh with the planets and its 40 outer teeth with the transfer wheel.',
  },
  strikeTransferC: {
    name: 'Hour-quarter transfer wheel',
    description: 'A 20-tooth wheel that hands the rotation from the hour differential ring to the quarter differential carrier.',
  },
  strikeQuarterCarrier: {
    name: 'Quarter differential carrier',
    description: 'A carrier that takes the power once the hours have been struck. While the quarter rack is down it turns the quarter arbor; once that arbor is locked it turns the outer ring.',
  },
  strikeQuarterRing: {
    name: 'Quarter differential ring',
    description: 'The ring that turns the minute pinion once the quarter arbor has locked as well.',
  },
  strikeHourCam: {
    name: 'Hour strike cam',
    description: 'A three-lobed snail cam fixed on the hour arbor. Each lobe slowly raises the tail of the lowest-note hammer and drops it at the cliff.',
  },
  strikeQuarterCam: {
    name: 'Quarter strike cams',
    description: 'Three-lobed cams fixed in two layers on the quarter arbor. The lower cam strikes the ding and the upper one the dong 0.26 seconds later.',
  },
  strikeMinuteCam: {
    name: 'Minute strike cam',
    description: 'A six-lobed cam fixed on the minute arbor. A 15-leaf pinion meshing with the quarter differential ring turns it, and each lobe raises the high-note hammer once.',
  },
  sonnerieDrumFlyWheel: {
    name: 'Fly drive wheel',
    description: 'An 8-leaf pinion meshing with the intermediate wheel and a 60-tooth wheel on one arbor. From here to the governor the speed is stepped up 80 times to hold the striking rate.',
  },
  sonnerieFlyIntermediate: {
    name: 'Fly step-up wheel',
    description: 'A step-up stage carrying a 6-tooth pinion meshing with the drum fly drive wheel and a 48-tooth wheel feeding the governor, on one arbor.',
  },
  sonnerieGovernor: {
    name: 'Centrifugal governor',
    description: 'A centrifugal governor that holds the striking rate steady. As striking begins and speed builds, two weights fly outward under centrifugal force, and air resistance regulates the speed.',
  },
  strikeDrumLock: {
    name: 'Drum locking disc',
    description: 'A disc fixed to the top of the pin drum arbor. After each melody one of its four pins comes to rest against the anchor and stops the drum. Only the pin ahead of the fourth quarter is long, so a drum that has slipped falls back into step on the hour.',
  },
  strikeReleaseCam: {
    name: 'Quarter release cam',
    description: 'A four-step cam on the quarter arbor, turning once an hour. It lifts the anchor over fifteen minutes and drops it off a cliff exactly on the quarter. Only the step at the hour is tall.',
  },
  sonnerieQuarterTrip: {
    name: 'Quarter release anchor',
    description: 'While the cam lifts it, the outer pallet lets a pin go and the inner pallet catches it, holding the drum at the ready. On the quarter it drops, frees the pin and the melody begins. The push of the drum runs through the pivot, so the anchor never slips on its own.',
  },
  strikeAnchorSpring: {
    name: 'Anchor spring',
    description: 'A flat spring that keeps the anchor beak on the release cam and snaps the pallets down at each cliff.',
  },
  sonnerieRackHook: {
    name: 'Sonnerie rack hook',
    description: 'A hook that holds the hour rack. At the end of every melody the cam on the drum lifts its long tail and the rack drops onto the snail; while the rack is gathered the hook catches it again tooth by tooth. The claw on its side is pushed by the chime alarm\'s hour-strike lever.',
  },
  sonnerieRackHookSpring: {
    name: 'Sonnerie rack hook spring',
    description: 'A flat spring that presses the nose of the hook into the hour ratchet and snaps it back at the cliff of the cam.',
  },
  sonneriePetiteHook: {
    name: 'Petite sonnerie hook',
    description: 'A second hook on the hour rack. It opens only on the hour, so petite sonnerie strikes no hours at the quarters; in grande sonnerie a pin on the selector ring pushes its ear and holds it up out of the way.',
  },
  sonneriePetiteHookSpring: {
    name: 'Petite sonnerie hook spring',
    description: 'A flat spring that presses the petite hook into the hour ratchet. It shares one pin with the sonnerie rack hook spring.',
  },
  strikeHookCam: {
    name: 'Hour rack release cam',
    description: 'A two-layer cam on the pin drum arbor. Just after the last note of the melody, before the drum stops, it lifts the tails of the hooks and drops the hour rack. The lower layer has a step for every quarter, the upper one only for the hour.',
  },
  repeaterRackHook: {
    name: 'Quarter and minute rack hook',
    description: 'A hook that holds the quarter and minute racks tooth by tooth as they are gathered. When the repeater trigger pushes its tail it lets both racks go, and a pin on the tail lifts the two hour rack hooks with it.',
  },
  repeaterRackHookSpring: {
    name: 'Quarter and minute rack hook spring',
    description: 'A flat spring that presses the noses of the hook into the quarter and minute ratchets.',
  },
  sonnerieSilenceRing: {
    name: 'Silence selector ring',
    description: 'A segment of a ring that travels around the rim of the movement with the S-N-C selector on the case. Steps on its inner edge push the night lever at S, and block the silence lever at C so the watch strikes as it does by day. Its inner teeth turn the disc that shows the chosen position.',
  },
  sonnerieStrikeRing: {
    name: 'Grande/petite selector ring',
    description: 'A segment of a ring that travels with the G-P selector on the case. At G a pin at its far end holds up the petite hook, so the hours follow every quarter; at P it lets the hook go and the hours strike only on the hour.',
  },
  sonnerieSilenceDetent: {
    name: 'Silence selector detent',
    description: 'A flat spring whose nose drops into one of three notches in the ring and keeps the S-N-C selector in place.',
  },
  sonnerieStrikeDetent: {
    name: 'Grande/petite selector detent',
    description: 'A flat spring whose nose drops into one of two notches in the ring and keeps the G-P selector in place. It shares one pin with the silence selector detent.',
  },
  sonnerieModeLever: {
    name: 'Sonnerie mode lever',
    description: 'A lever that reads the inner edges of both selector rings with a single nose. No step means grande, the low step petite and the high step silent; its toothed segment turns the mode hand pinion in 60-degree steps.',
  },
  sonnerieModeLeverSpring: {
    name: 'Mode lever spring',
    description: 'A flat spring that keeps the nose of the mode lever on the rings.',
  },
  sonnerieModePinion: {
    name: 'Sonnerie mode pinion',
    description: "A 12-tooth pinion in mesh with the toothed segment of the mode lever. Its arbor rises above the front plate and, through a gear train, sets the 8 o'clock mode hand to GS, PS or 0.",
  },
  sonnerieNightPinion: {
    name: 'Night silence pinion',
    description: 'A 12-tooth pinion on the upward extension of the hour snail arbor. On every hour it steps together with the hour star and pushes the 24-hour wheel.',
  },
  sonnerieNightWheel: {
    name: 'Night silence 24-hour wheel',
    description: 'A 24-tooth wheel driven 2:1 by the pinion on the hour snail arbor, stepping 15 degrees an hour and turning once a day. AM and PM are told apart by the tooth at which it was first meshed.',
  },
  sonnerieNightCam: {
    name: 'Night silence cam',
    description: 'A 24-hour cam with a larger radius only across the 10-hour span from 22:00 to 08:00. In this range it pushes the sensing lever over, blocking automatic striking.',
  },
  sonnerieNightLever: {
    name: 'Night silence sensing lever',
    description: 'A lever whose ruby roller reads the height of the 24-hour cam. When the cam pushes it at ten in the evening, or the S step of the selector ring pushes its tail, it tips over and presses the silence lever toward the drum through a coupling spring.',
  },
  sonnerieNightLeverSpring: {
    name: 'Night silence lever return spring',
    description: 'A flat spring that keeps the roller of the sensing lever on the cam. When the cam drops just before eight in the morning it draws both levers back and frees the drum. The anchor pallet is carrying the drum at that moment, so even a light spring can pull the finger out.',
  },
  sonnerieNightCoupling: {
    name: 'Silence coupling spring',
    description: 'A flat spring on the arm of the night lever that pushes the silence lever. While the drum is still turning, or the C step of the selector ring blocks the lever, it bends and waits.',
  },
  sonnerieSilenceLever: {
    name: 'Silence lever',
    description: 'A lever that drops its finger into a notch of the drum locking disc to stop automatic striking. If a melody is under way the finger rides the rim and falls into a notch once the drum stands waiting for the next quarter, so the melody always finishes.',
  },

  // ── src/movement/modules/alarmSetting.ts ──────────────────────────────
  alarmTimePinion: {
    name: 'Alarm time pinion',
    description: 'A pinion on the quarter arbor, which turns once an hour. It sends the present time to the alarm differential.',
  },
  alarmTimeIdlerA: {
    name: 'Alarm time idler 1',
    description: 'One of three idlers that carry the present time from the pinion on the quarter arbor to the sun wheel of the alarm differential, six times slower.',
  },
  alarmTimeIdlerB: {
    name: 'Alarm time idler 2',
    description: 'One of three idlers that carry the present time from the pinion on the quarter arbor to the sun wheel of the alarm differential, six times slower.',
  },
  alarmTimeIdlerC: {
    name: 'Alarm time idler 3',
    description: 'One of three idlers that carry the present time from the pinion on the quarter arbor to the sun wheel of the alarm differential, six times slower.',
  },
  alarmTimeSun: {
    name: 'Alarm differential sun wheel',
    description: 'A wheel that turns four times a day, made in one piece with a 10-tooth sun pinion. It stands for the present time.',
  },
  alarmSettingRing: {
    name: 'Alarm differential ring gear',
    description: 'Its inner teeth surround the four planets, and its outer teeth mesh with both the idler from the crown and the idler that leads to the alarm hands. It turns only as far as the alarm time is set.',
  },
  alarmSettingIdler: {
    name: 'Alarm setting idler',
    description: 'A wheel between the pipe coming up from the crown and the ring of the alarm differential.',
  },
  alarmSettingPipe: {
    name: 'Alarm setting pipe',
    description: 'A pipe turning freely around the alarm winding arbor. When the crown is turned backwards a click pushes the ratchet at its lower end, and the pinion at its upper end sets the alarm time. While winding, the click rides over the teeth and the pipe stays still.',
  },
  alarmSettingBrake: {
    name: 'Alarm setting friction spring',
    description: 'A spring that lightly grips the setting pipe with two legs, so that neither the cam lifting its lever nor a hand winding the mainspring can shift the alarm time.',
  },

  // ── src/movement/modules/alarm.ts, alarmRelease.ts ────────────────────
  alarmReleaseLever: {
    name: 'Alarm release lever',
    description: 'A lever whose long arbor reads the cam at its upper end and holds the alarm drum at its lower end. It drops at the alarm time and frees the drum for one turn; once lifted again, it lets the drum step back to its waiting position for the next day.',
  },
  alarmReleaseCam: {
    name: 'Alarm release cam',
    description: 'The carrier of the four planets is itself the cam. It turns by the present time minus the alarm time, so its cliff passes under the beak of the release lever at the alarm time and drops it, then the cam lifts the lever again over two and a half hours.',
  },
  alarmReleaseSpring: {
    name: 'Alarm release spring',
    description: 'A blade spring that keeps the beak of the release lever on its cam and snatches the waiting pallet away at the cliff, overcoming the friction of the drum on the pallet.',
  },
  alarmDrumStop: {
    name: 'Alarm drum stop disc',
    description: 'A disc on the drum arbor. The single pin standing on it catches on the two pallets of the release lever, and two pins on its hub drive the drum while letting it slide up and down.',
  },
  alarmDrumIdlerA: {
    name: 'Alarm drum idler 1',
    description: 'A 38-tooth idler taking power from the pinion on reduction gear 1 and passing it toward the drum.',
  },
  alarmDrumIdlerB: {
    name: 'Alarm drum idler 2',
    description: 'A 38-tooth idler carrying power to the front of the hammer arbors.',
  },
  alarmDrumIdlerC: {
    name: 'Alarm drum idler 3',
    description: 'A 10-tooth idler running between the arbors of hammers 1 and 2 to turn the drum wheel.',
  },
  alarmDrumWheel: {
    name: 'Alarm drum wheel',
    description: 'A 28-tooth wheel at the lower end of the drum arbor. One turn of the alarm barrel gives the drum almost a turn and a half.',
  },
  alarmDrum: {
    name: 'Alarm pin drum',
    description: 'A cylinder that turns exactly once when the alarm rings, lifting and dropping the hammer tails with its pins. Thirteen pins for the alarm gong and sixteen for the Westminster chime sit at different heights, so raising or lowering the drum selects the sound. The former grow slightly longer from strike to strike, so the alarm swells. A tooth on the upper rim pushes the hour-strike lever when the chime ends.',
  },
  alarmGong: {
    name: 'Alarm gong',
    description: 'A gong of its own, sounded only by the single-gong alarm. It runs halfway around the movement apart from the five chime gongs, its root held in a block hanging from the hammer bridge.',
  },
  alarmHammer: {
    name: 'Alarm hammer',
    description: 'The hammer that strikes the alarm gong from the outside in. A pin of the alarm drum slowly raises its tail and lets go, and a spring throws the head at the wire. The longer the pin, the higher the lift and the harder the blow.',
  },
  alarmHammerSpring: {
    name: 'Alarm hammer spring',
    description: 'A blade spring that pushes the heel of the raised hammer and throws its head at the gong.',
  },
  alarmHammerCheck: {
    name: 'Alarm hammer check spring',
    description: 'A blade spring that catches the heel at the instant of the blow and lifts the hammer off the wire.',
  },
  alarmSoundRing: {
    name: 'Alarm sound ring',
    description: "A sector that turns with the N·C selector on the case. Pushed to C, the wedge at its end slides under the drum's rim and raises the drum to the chime position. The inner teeth at the other end turn the disc that shows the chosen sound.",
  },
  alarmSoundDetent: {
    name: 'Alarm sound detent',
    description: 'A blade spring that drops its nose into one of two notches in the ring to hold the alarm sound selector in place.',
  },
  alarmDrumSpring: {
    name: 'Alarm drum pressure spring',
    description: "A blade spring that presses the drum down so that it settles back to the single-gong position when the selector's wedge withdraws.",
  },
  alarmCallLever: {
    name: 'Alarm hour-strike lever',
    description: 'When the chime alarm finishes its melody, the tooth on the drum pushes the lower arm and the pin on the upper arm opens the sonnerie rack hook. In grande sonnerie the hour rack drops and the striking barrel strikes the hour; in petite sonnerie the second hook holds the rack and only the melody sounds.',
  },
  alarmCallSpring: {
    name: 'Alarm hour-strike spring',
    description: 'A blade spring that keeps the hour-strike lever resting against a pillar of the repeater plate and returns it once the tooth has passed.',
  },
  alarmOnOffLever: {
    name: 'Alarm on/off lever',
    description: "The on/off selector in the case turns this lever by the fork on its tail. At S its flank presses the governor's brake drum and holds the hammer train; at R it lets go. Its toothed sector turns the 4 o'clock S/R hand.",
  },
  alarmOnOffDetent: {
    name: 'Alarm on/off detent',
    description: "A blade spring whose nose drops into one of two notches on the on/off lever, holding lever and selector at S or R. At S the nose rests on the notch's slope and keeps the lever pressed against the brake drum.",
  },
  alarmBarrelWheel: {
    name: 'Alarm barrel great wheel',
    description: "A great wheel that the alarm barrel's arbor carries above the alarm bridge. It turns only while the alarm is sounding.",
  },
  alarmReduction1: {
    name: 'Alarm reduction gear 1',
    description: 'The first reduction stage, carrying on one arbor a pinion meshing with the great wheel, a wheel feeding the governor side and a pinion sending power to the drum.',
  },
  alarmReduction2: {
    name: 'Alarm reduction gear 2',
    description: "The second reduction stage, just before the governor. Together the two reduction gears step up the governor through a much smaller train than the sonnerie's.",
  },
  alarmGovernor: {
    name: 'Alarm small centrifugal governor',
    description: "A small governor at the end of the alarm hammer train. It applies the same principle as the sonnerie governor at a smaller scale, keeping the alarm's striking rate steady. The on/off lever stops it by pressing the drum at the top of its arbor.",
  },

  // ── src/movement/modules/powerReserve.ts ──────────────────────────────
  prMovementSun: {
    name: 'Movement PR sun wheel',
    description: 'A large wheel driven by the winding pinion, in one piece with a 10-leaf sun pinion. It turns only by as much as the mainspring is wound.',
  },
  prMovementRing: {
    name: 'Movement PR ring gear',
    description: "A cup-shaped gear whose 30 inner teeth surround the four planets while its outer teeth take rotation from the barrel's releasing side. It turns only by as much as the mainspring lets down.",
  },
  prMovementCarrier: {
    name: 'Movement PR planet carrier',
    description: 'A wheel carrying the four planets that roll between sun and ring. It turns by the wound angle minus the released angle and passes the remaining power on to the hand.',
  },
  prMovementWindingPinion: {
    name: 'Movement PR winding pinion',
    description: "A pinion fixed to the arbor of barrel 2, turning by as much as the crown has wound. It drives the differential's sun wheel.",
  },
  prMovementOutputPinion: {
    name: 'Movement PR release pinion',
    description: "A pinion on a hub pressed into the bore of barrel 2's great wheel. It sends the turns released by the mainspring through an idler to the ring.",
  },
  prStrikingSun: {
    name: 'Striking PR sun wheel',
    description: 'A large wheel driven by the winding pinion, in one piece with a 10-leaf sun pinion. It turns only by as much as the mainspring is wound.',
  },
  prStrikingRing: {
    name: 'Striking PR ring gear',
    description: "A cup-shaped gear whose 30 inner teeth surround the four planets while its outer teeth take rotation from the barrel's releasing side. It turns only by as much as the mainspring lets down.",
  },
  prStrikingCarrier: {
    name: 'Striking PR planet carrier',
    description: 'A wheel carrying the four planets that roll between sun and ring. It turns by the wound angle minus the released angle and passes the remaining power on to the hand.',
  },
  prStrikingWindingPinion: {
    name: 'Striking PR winding pinion',
    description: 'A pinion on the arbor of striking winding wheel 2, where it comes up through the striking bridge. It turns the sun wheel by as much as the striking mainspring is wound.',
  },
  prStrikingOutputPinion: {
    name: 'Striking PR release pinion',
    description: 'A pinion on the shaft rising from the striking barrel arbor. It turns the ring by as much as the striking mainspring has let down.',
  },
  strikingStopStar: {
    name: 'Striking winding stop star',
    description: 'A 5-point star that counts how far the striking mainspring is wound. A finger on the carrier of the power-reserve differential moves it one step per turn, and only on the last step, fully wound, does the cam in one piece with it raise the lever.',
  },
  strikingStopJumper: {
    name: 'Striking winding stop jumper',
    description: 'A jumper that holds the star at each step. Once the finger has pushed a point past it, it throws the star the rest of the way, so the pinion never stops balanced on the tips of the teeth.',
  },
  strikingStopJumperSpring: {
    name: 'Striking winding stop jumper spring',
    description: 'A blade spring that presses the jumper into the notches of the star.',
  },
  strikingStopLever: {
    name: 'Striking winding stop lever',
    description: 'When the striking barrel is fully wound, the cam of the star raises the tail of this lever and the tip of its long arm pushes the pin of the winding rocker. The rocker swings back to the middle, the striking winding pinion comes out of mesh, and the crown turns freely.',
  },
  strikingStopLeverSpring: {
    name: 'Striking winding stop lever spring',
    description: "A blade spring that keeps the lever's tail on the cam of the star.",
  },
  prAlarmSun: {
    name: 'Alarm PR sun wheel',
    description: 'A large wheel driven by the winding pinion, in one piece with a 10-leaf sun pinion. It turns only by as much as the mainspring is wound.',
  },
  prAlarmRing: {
    name: 'Alarm PR ring gear',
    description: "A cup-shaped gear whose 30 inner teeth surround the four planets while its outer teeth take rotation from the barrel's releasing side. It turns only by as much as the mainspring lets down.",
  },
  prAlarmCarrier: {
    name: 'Alarm PR planet carrier',
    description: 'A wheel carrying the four planets that roll between sun and ring. It turns by the wound angle minus the released angle and passes the remaining power on to the hand.',
  },
  prAlarmWindingPinion: {
    name: 'Alarm PR winding pinion',
    description: 'A pinion on the long arbor of the alarm winding wheel. It turns the sun wheel by as much as the alarm mainspring is wound.',
  },
  prAlarmOutputPinion: {
    name: 'Alarm PR release pinion',
    description: 'A pinion on the alarm barrel arbor, where it comes up through the alarm train bridge. It turns the ring by as much as the alarm mainspring has let down.',
  },
  prMovementIdler: {
    name: 'Movement PR idler',
    description: "An idler in one piece: an 84-tooth wheel driven by barrel 2's release pinion and a 36-tooth pinion meshing with the ring.",
  },
  incablocTop: {
    name: 'Incabloc shock protection (top)',
    description: 'Shock-absorbing support at the top of the tourbillon balance staff. A lyre spring presses the cap jewel to absorb impact from drops.',
  },
  incablocBottom: {
    name: 'Incabloc shock protection (bottom)',
    description: 'Shock-absorbing support at the bottom of the tourbillon balance staff. Symmetric with the top, it protects both ends of the staff.',
  },

  // ── src/dials/dialStructure.ts · src/dials/dialLayout.ts ─────────────────
  frontDialPlate: {
    name: 'Front dial plate',
    description: "A 0.7 mm solid silver dial. The 12, 3, 9 and 6 o'clock sub-dials are sunk one step, the three Hebrew calendar windows are blind windows with chamfered frames, and the two moon-phase windows at 12 o'clock are cut through to the moon disc seated in a recess on the plate's underside. The printing is a high-resolution canvas.",
  },
  frontChapterRing: {
    name: 'Chapter ring',
    description: 'A minute-track ring laid on the edge of the dial, printed with minute marks and Arabic numerals. Its chamfered inner edge shows the layering under raking light.',
  },
  frontRomanNumerals: {
    name: 'Applied Roman numerals',
    description: "18K gold appliques set into the floor of the 12 o'clock hour sub-dial. The twelve numerals are built from 26 separate I, V and X letters (one letter = one part).",
  },
  worldTimeDisc: {
    name: 'World time 24-hour disc',
    description: 'A 24-hour disc that turns once a day in the central recess. Read against the 24 fixed city abbreviations around it to get the time in each city (model-only display).',
  },
  frontMoonAgeHand: {
    name: 'Moon age hand',
    description: "Points to the outer track (0 to 29.5 days) of the 12 o'clock sub-dial. A gear train from the moon transfer arbor of the astronomical works turns it once every 29.5 days.",
  },
  frontAlarmMinuteHand: {
    name: 'Alarm minute hand',
    description: 'Points to the minutes of the alarm time set with the crown. It is geared up 12:1 from the alarm hour hand pipe. A model-only resolution hand not found on the real watch.',
  },
  frontAlarmHourHand: {
    name: 'Alarm hour hand',
    description: 'A yellow-gold alarm hand coaxial with the hour hand. A gear train carries the angle of the alarm differential ring up to it, so it points to the alarm time set with the crown.',
  },
  frontHourHand: {
    name: 'Hour hand',
    description: "The heat-blued steel leaf hour hand of the 12 o'clock regulator hour sub-dial. A gear train branching off the calendar transfer arbor, which the hour wheel drives, turns it twice a day.",
  },
  frontMinuteHand: {
    name: 'Minute hand',
    description: 'The central blued-steel leaf minute hand. It sits on the minute post pressed into the end of the center arbor and turns once an hour with the cannon pinion.',
  },
  frontChronoSecondsHand: {
    name: 'Retrograde chronograph seconds hand',
    description: 'Runs along the left vertical scale (0 to 60 s). The pinion of the main retrograde rack turns this hand through a gear train, and it flies back to 0 when the rack drops off the snail wall at 60 s.',
  },
  frontSplitSecondsHand: {
    name: 'Retrograde split-seconds hand',
    description: 'The rattrapante retrograde hand running along the right vertical scale. The pinion of the split retrograde rack turns this hand through a gear train.',
  },
  frontGoldenNumberHand: {
    name: 'Golden number hand',
    description: "Points to the inner concentric scale (Metonic cycle 1 to 19) of the 3 o'clock sub-dial. The arbor of the golden number star turns this hand through a pair of wheels.",
  },
  frontChronoHourHand: {
    name: 'Chronograph 12-hour hand',
    description: "The polished steel hand of the 3 o'clock 12-hour chronograph register. The arbor of the 12-hour counter turns this hand through a gear train.",
  },
  frontMonthsInYearHand: {
    name: 'Hebrew 12/13-month hand',
    description: "Points to 12 or 13 (leap year), the number of months in the current year, on the fan at the upper right of 12 o'clock. The lever that reads the outer rim of the Hebrew program ring turns this hand.",
  },
  frontChronoMinuteHand: {
    name: 'Chronograph 60-minute hand',
    description: "The hand of the 9 o'clock 60-minute chronograph register. The arbor of the 60-minute counter turns this hand through a gear train.",
  },
  frontYomKippurHand: {
    name: 'Yom Kippur retrograde hand',
    description: "Points to the date of the next Yom Kippur on the fan from 10 September to 20 October in the lower part of the 6 o'clock sub-dial. The lever that reads the Yom Kippur cam turns it through a gear train, and it moves to the following year's date on 1 Heshvan.",
  },
  frontHebrewDateHand: {
    name: 'Hebrew date hand',
    description: "Points to the 1 to 30 scale on the middle ring of the 6 o'clock sub-dial. The wheel fixed to the arbor of the Hebrew date star turns this hand through a gear train.",
  },
  frontSecondsHand: {
    name: 'Small seconds hand',
    description: "The 6 o'clock small seconds hand. The arbor of the 6-tooth pinion driven by the fourth wheel turns it once a minute through a gear train.",
  },
  frontSonnerieModeHand: {
    name: 'Sonnerie mode hand',
    description: "Points to the fan at 8 o'clock (silent, PS, GS). The mode lever that reads the selector rings turns it through a pinion and a gear train.",
  },
  frontStrikingReserveHand: {
    name: 'Striking power reserve hand',
    description: "Points to the remaining striking power on the fan at 8 o'clock. The planetary differential of the striking barrel turns this hand through a gear train.",
  },
  frontAlarmOnHand: {
    name: 'Alarm S/R hand',
    description: "Points to the fan at 4 o'clock (S = off, R = ring). The on/off lever that holds the alarm governor turns this hand through a gear train (the meaning of S/R is an assumption).",
  },
  frontAlarmReserveHand: {
    name: 'Alarm power reserve hand',
    description: "Points to the remaining alarm power on the fan at 4 o'clock. The planetary differential of the alarm barrel turns this hand through a gear train.",
  },
  frontMovementReserveHand: {
    name: 'Movement power reserve hand',
    description: "Points to the remaining going power on the fan at the lower right of 12 o'clock. The carrier of the planetary differential, which subtracts the unwound angle from the wound angle, turns this hand through a gear train (the position is an assumption).",
  },
  backDialPlate: {
    name: 'Back dial plate',
    description: "A 0.7 mm solid silver back dial. Under the upper half-moon sky window a seat for the star chart disc is cut into the underside; it carries the tourbillon aperture at 6 o'clock, the sidereal, month/ISO week, weekday/second time zone, sunrise and sunset sub-dials, and the windows onto the display discs.",
  },
  frontHebrewYearDisc: {
    name: 'Hebrew year disc',
    description: 'Fitted to the same pipe as the golden number hand, it advances one place a year. The years 5777 to 5795, the span of the 19-year program ring, are printed around it, and the current one stands in the lower window of the 3 o\'clock subdial.',
  },
  frontHebrewMonthDisc: {
    name: 'Hebrew month disc',
    description: 'The Hebrew program ring turns this disc a thirteenth of a revolution each month. It carries the names from Tishri to Elul; in a common year the ring moves one extra place and skips Adar I.',
  },
  frontHebrewWeekdayDisc: {
    name: 'Hebrew weekday disc',
    description: 'The weekday wheel turns this disc a seventh of a revolution at midnight. Its window shows the Hebrew name of the day, from Rishon (Sunday) to Shabbat (Saturday).',
  },
  frontHebrewLengthDisc: {
    name: 'Hebrew month-length disc',
    description: 'Turned by the toothed sector of the month-length lever. It shows 29 in the months when the lever drops into a notch of the program ring, and 30 in the others.',
  },
  frontAlarmEmptyDisc: {
    name: 'Alarm stop disc',
    description: 'In mesh with the pipe of the alarm reserve hand. When the alarm mainspring runs down, red lettering comes into the window: the alarm will not sound until it is wound again.',
  },
  frontAlarmSoundDisc: {
    name: 'Alarm sound disc',
    description: 'Turned through a gear train by the alarm sound selector on the case. It shows the chosen sound: PLAIN for the single gong, CARILLON for the Westminster chime.',
  },
  frontNightSilenceDisc: {
    name: 'Night silence disc',
    description: 'Turned through a gear train by the S-N-C selector on the case. It shows the chosen position: SILENCE for always silent, NIGHT for silent at night only, CHIME for always striking.',
  },
  frontChronoStateDisc: {
    name: 'Chronograph state disc',
    description: 'Fitted to the tip of a through-arbor driven by the start/stop column wheel. Each push of the crown pusher turns it one step and brings READY, RUN and STOP into its window in turn.',
  },
  frontSonnerieTextDisc: {
    name: 'Sonnerie mode disc',
    description: 'Fitted to the same pipe as the sonnerie mode hand. When the mode lever moves the hand, the disc turns with it and brings SILENCE, PETITE or GRANDE into its window.',
  },
  backIsoDayDisc: {
    name: 'ISO weekday disc',
    description: 'Fitted to the same pipe as the weekday hand, it turns a seventh of a revolution at midnight. It shows the ISO weekday number, 1 for Monday to 7 for Sunday, in the window below the subdial.',
  },
  starChartDisc: {
    name: 'Star chart disc',
    description: "A sky map sitting in the seat on the underside of the back dial, turning counterclockwise once per sidereal day. Seen through the upper half-moon window. The ecliptic, the Sun's path, is cut into its face as a groove.",
  },
  starChartSunHand: {
    name: 'Star chart Sun hand',
    description: 'A thin hand just in front of the star chart disc, turning once per mean solar day. The long slot in its arm carries the Sun bead along.',
  },
  starChartSun: {
    name: 'Star chart Sun',
    description: "A gold disc held in the slot of the Sun hand. The pin beneath it slides along the ecliptic groove of the star chart disc, so the hand sets its right ascension and the groove its declination. It travels once around the ecliptic each year.",
  },
  backEquationHand: {
    name: 'Equation of time hand',
    description: 'Points to the fan (-16 to +16 min) just above the tourbillon. The lever that reads the kidney cam turns this hand through a gear train.',
  },
  backGregorianDateHand: {
    name: 'Retrograde Gregorian date hand',
    description: "Runs along the date arc on the rim of the sky window (9, 12, 3 o'clock) 6° a day and flies back at the month end. The lever that reads the date snail turns this hand through a gear train.",
  },
  backAnnualHand: {
    name: 'Annual (zodiac) hand',
    description: 'A central yellow-gold hand with a small sun counterweight. Points to the month, zodiac and season rings on the edge. The annual wheel, which turns once a tropical year, drives it through a gear train.',
  },
  backSiderealHourHand: {
    name: 'Sidereal hour hand',
    description: "The hour hand of the 12 o'clock sidereal sub-dial (24 hours). The sidereal day wheel turns it once a sidereal day through a gear train.",
  },
  backSiderealMinuteHand: {
    name: 'Sidereal minute hand',
    description: 'The sidereal minute hand. The sidereal time wheel turns it once a sidereal hour through a gear train.',
  },
  backIsoWeekHand: {
    name: 'ISO week hand',
    description: 'Points to the inner 1 to 53 week scale of the right sub-dial. The arbor of the 53-tooth week star turns this hand through a gear train that crosses from the front on a through-arbor.',
  },
  backMonthHand: {
    name: 'Month hand',
    description: 'Points to the outer 12-month scale of the right sub-dial. The month wheel turns this hand through a gear train that crosses from the front on a through-arbor.',
  },
  backWeekdayHand: {
    name: 'Day of week hand',
    description: 'Points to the outer 7-day scale of the left sub-dial. The day wheel turns this hand through a gear train that crosses from the front on a through-arbor.',
  },
  backSecondZoneHourHand: {
    name: 'Second time zone hour hand',
    description: 'The hour hand on the inner 12-hour scale of the left sub-dial. A gear train from the astronomical reduction wheel that turns four times a day drives it, and when the crown is pulled one step and turned only the pipe slips to the new offset.',
  },
  backSecondZoneMinuteHand: {
    name: 'Second time zone minute hand',
    description: 'The second time zone minute hand. It is geared up 12:1 from the hour hand pipe. The window above shows the name of the city chosen with the crown, and the window beside it day or night.',
  },
  backYearDisc: {
    name: 'Year disc',
    description: 'Fitted to the pipe of the year star, it steps once at midnight on January 1. The left window shows the four-digit year from 2016 to 2035, and the right window shows the four-year cycle in which 4 is the leap year.',
  },
  backSecondZoneDayDisc: {
    name: 'Second time zone day/night disc',
    description: 'Turns once a day, geared down by half from the second time zone hour pipe. The half with the sun shows from 6 a.m. to 6 p.m., and the moon and night sky show the rest of the time.',
  },
  backSecondCityDisc: {
    name: 'Second time zone city disc',
    description: 'A disc fitted to the pipe of the city star. With the crown pulled one step and turned one way it moves on step by step, bringing the names of the same 24 cities as the world time disc into the window in turn.',
  },
  backDayLengthDisc: {
    name: 'Day and night length disc',
    description: 'A disc under the sunset hand that turns exactly like the sunrise hand. On its scale the sunset hand points to the difference between sunset and sunrise: the outer figures give the length of the day and the inner figures the length of the night.',
  },
  backSunriseHand: {
    name: 'Sunrise hand',
    description: "Shows today's sunrise time on the lower-left 24-hour sub-dial. The lever that reads the annual cam turns this hand through a gear train.",
  },
  backSunsetHand: {
    name: 'Sunset hand',
    description: "Shows today's sunset time on the lower-right 24-hour sub-dial, and the length of the day and night on the scale of the disc in its center. The lever that reads the annual cam turns this hand through a gear train.",
  },
};
