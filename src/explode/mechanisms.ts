// 기구 하나만 분해할 때 앞에서 뒤로 늘어놓는 조각들: 맞물린 톱니는 한 조각에 두어 펼친 채로도 함께 돈다
import { TOPICS, type Text, type Topic } from '../explain/topics';

export interface Slice {
  name: Text;
  parts: readonly string[];
}

export interface Mechanism {
  topic: Topic;
  /** 맨 앞에 적은 부품의 깊이대로, 앞에서 뒤로 가는 차례. 투르비용의 틀 안에 든 것은 깊이가 같아, 안쪽 것이 시계에 가깝게 둔다. */
  slices: readonly Slice[];
}

/** 기구에 힘을 주는 태엽 통. 이것이 든 조각이 제자리에 남고 나머지가 앞뒤로 멀어진다. */
export const SOURCES: readonly string[] = ['barrelA', 'strikingBarrel', 'alarmBarrel'];

const BARRELS: Slice = { name: { ko: '태엽 통', en: 'Mainspring barrels' }, parts: ['barrelA', 'barrelB'] };
const BARREL_GEARS: Slice = { name: { ko: '태엽 통의 톱니', en: 'Barrel gears' }, parts: ['barrelWheelA', 'barrelWheelB', 'centerPinion'] };
const CENTRE: Slice = { name: { ko: '센터 휠', en: 'Centre wheel' }, parts: ['centerWheel'] };
const THIRD: Slice = { name: { ko: '3배 늦추는 톱니', en: 'Three times slower' }, parts: ['minuteWheel', 'cannonPinion'] };
const QUARTER: Slice = { name: { ko: '4배 늦추는 톱니', en: 'Four times slower' }, parts: ['minutePinion', 'hourWheel'] };
const CENTRE_AND_PINION: Slice = { name: { ko: '센터 휠과 작은 톱니', en: 'Centre wheel and pinion' }, parts: ['centerWheel', 'thirdPinion'] };
const THIRD_AND_PINION: Slice = { name: { ko: '3번 휠과 작은 톱니', en: 'Third wheel and pinion' }, parts: ['thirdWheel', 'fourthPinion'] };
const LINK: Slice = { name: { ko: '이어 주는 톱니', en: 'Linking wheel' }, parts: ['calendarTransferWheel'] };

const SLICES: Readonly<Record<string, readonly Slice[]>> = {
  time: [
    { name: { ko: '분침', en: 'Minute hand' }, parts: ['frontMinuteHand'] },
    { name: { ko: '시침', en: 'Hour hand' }, parts: ['frontHourHand'] },
    { name: { ko: '분침의 축', en: 'Minute hand arbor' }, parts: ['handMinutePost'] },
    { name: { ko: '시침으로 가는 톱니', en: 'Gears to the hour hand' }, parts: ['handHourTrain'] },
    THIRD, QUARTER, LINK, BARRELS, BARREL_GEARS, CENTRE,
  ],
  moon: [
    { name: { ko: '달 나이 바늘', en: 'Moon age hand' }, parts: ['frontMoonAgeHand'] },
    { name: { ko: '달 원판', en: 'Moon disc' }, parts: ['moonDisc'] },
    { name: { ko: '달로 가는 톱니', en: 'Gears to the moon' }, parts: ['handMoonTrain'] },
    BARRELS, BARREL_GEARS, CENTRE,
    { name: { ko: '달의 톱니', en: 'Moon gears' }, parts: ['astroMoonTransferArbor', 'astroMoonReductionWheel', 'astroMoonPinion1'] },
    { name: { ko: '하루의 톱니', en: 'Day gears' }, parts: ['astroDayReduction', 'astroSolarDayWheel', 'astroCenterPinion'] },
  ],
  date: [
    THIRD, QUARTER, LINK,
    { name: { ko: '뒤로 넘기는 톱니', en: 'Gears to the back' }, parts: ['handDateTransfer'] },
    { name: { ko: '별 바퀴', en: 'Star wheel' }, parts: ['dateStar', 'dateFinger', 'dateJumper', 'dateJumperSpring'] },
    { name: { ko: '달팽이 캠과 레버', en: 'Snail cam and lever' }, parts: ['dateSnail', 'dateLever', 'dateLeverSpring'] },
    { name: { ko: '24시간 휠', en: '24-hour wheel' }, parts: ['twentyFourHourWheel'] },
    { name: { ko: '자정 캠과 스프링', en: 'Midnight cam and spring' }, parts: ['midnightCam', 'midnightLever', 'midnightSpring'] },
    BARRELS, BARREL_GEARS, CENTRE,
    { name: { ko: '날짜 바늘의 톱니', en: 'Date hand gears' }, parts: ['handDateTrain'] },
    { name: { ko: '날짜 바늘', en: 'Date hand' }, parts: ['backGregorianDateHand'] },
  ],
  tourbillon: [
    { name: { ko: '틀을 돌리는 톱니', en: 'Gears that turn the cage' }, parts: ['fourthWheel', 'tourbillonPinion'] },
    BARRELS,
    { name: { ko: '고정 톱니', en: 'Fixed wheel' }, parts: ['tourbillonFixedWheel'] },
    BARREL_GEARS,
    CENTRE_AND_PINION, THIRD_AND_PINION,
    { name: { ko: '헤어스프링', en: 'Hairspring' }, parts: ['hairspring'] },
    { name: { ko: '밸런스 휠', en: 'Balance wheel' }, parts: ['balanceWheel'] },
    { name: { ko: '이스케이프 휠과 포크', en: 'Escape wheel and fork' }, parts: ['escapeWheel', 'palletFork'] },
    { name: { ko: '안쪽 틀', en: 'Inner cage' }, parts: ['tourbillonInnerCage'] },
    { name: { ko: '가운데 틀', en: 'Middle cage' }, parts: ['tourbillonMiddleCage'] },
    { name: { ko: '바깥 틀', en: 'Outer cage' }, parts: ['tourbillon'] },
  ],
  chrono: [
    { name: { ko: '초침 두 개', en: 'Two seconds hands' }, parts: ['frontSplitSecondsHand', 'frontChronoSecondsHand'] },
    { name: { ko: '분침과 시침', en: 'Minute and hour counters' }, parts: ['frontChronoHourHand', 'frontChronoMinuteHand'] },
    {
      name: { ko: '바늘로 가는 톱니', en: 'Gears to the hands' },
      parts: [
        'handChronoSecondsTrain', 'handSplitTrain', 'handChronoMinuteTrain', 'handChronoHourTrain',
      ],
    },
    { name: { ko: '1분에 한 바퀴', en: 'One turn a minute' }, parts: ['fourthWheel'] },
    BARRELS,
    { name: { ko: '버튼 두 개', en: 'Two buttons' }, parts: ['monopusher', 'rattrapantePusher'] },
    BARREL_GEARS,
    CENTRE_AND_PINION,
    {
      name: { ko: '버튼이 미는 레버', en: 'Levers under the buttons' },
      parts: [
        'chronoCrownLever', 'chronoCrownLeverSpring', 'chronoSplitLever', 'chronoSplitLeverSpring',
      ],
    },
    THIRD_AND_PINION,
    {
      name: { ko: '기둥이 선 바퀴', en: 'Column wheels' },
      parts: [
        'columnWheel0', 'columnWheel1', 'columnWheel2', 'chronoStartHook', 'chronoStartHookSpring', 'chronoSplitPawl', 'chronoSplitPawlSpring',
        'chronoResetPawl', 'chronoResetPawlSpring', 'chronoStartJumper', 'chronoStartJumperSpring', 'chronoSplitJumper',
        'chronoSplitJumperSpring', 'chronoResetJumper', 'chronoResetJumperSpring',
      ],
    },
    {
      name: { ko: '앞쪽 톱니', en: 'Gears to the front' },
      parts: [
        'handChronoHourTransfer', 'handChronoSecondsTransfer', 'handChronoMinuteTransfer', 'handSplitTransfer',
      ],
    },
    {
      name: { ko: '집게와 스플릿 휠', en: 'Tongs and split wheel' },
      parts: [
        'chronoClampLeft', 'chronoClampLeftSpring', 'chronoClampRight', 'chronoClampRightSpring', 'chronoIsolator', 'chronoIsolatorSpring',
        'chronoIsolatorRing', 'chronoSplitWheel', 'chronoSplitRoller', 'chronoRollerSpring', 'chronoSplitCam', 'chronoSplitSnail',
        'chronoSplitRack', 'chronoSplitRackPinion', 'chronoSplitRackSpring',
      ],
    },
    {
      name: { ko: '해머와 하트 캠', en: 'Hammer and heart cams' },
      parts: [
        'chronoResetHammer', 'chronoHammerSpring', 'chronoSecondsHeartCam', 'chronoMinuteHeartCam', 'chronoHourHeartCam',
      ],
    },
    {
      name: { ko: '클러치와 브레이크', en: 'Clutch and brake' },
      parts: [
        'chronoBrake', 'chronoBrakeSpring', 'chronoClutchCarrier', 'chronoClutchSpring', 'chronoClutchWheel', 'chronoCenterWheel',
      ],
    },
    {
      name: { ko: '분과 시를 세는 별', en: 'Counting stars' },
      parts: [
        'chronoHourStar', 'chronoHourFinger', 'chronoHourJumper', 'chronoMinuteStar', 'chronoMinuteIdler', 'chronoMinuteJumper',
      ],
    },
    {
      name: { ko: '초침의 달팽이 캠', en: 'Seconds snail cam' },
      parts: [
        'chronoMainSnail', 'chronoMainRack', 'chronoMainRackPinion', 'chronoMainRackSpring',
      ],
    },
    {
      name: { ko: '힘을 빌려 오는 톱니', en: 'Gears that borrow power' },
      parts: [
        'chronoDriveWheel', 'chronoTransmissionPinion', 'chronoTransmissionA', 'chronoTransmissionC', 'chronoTransmissionD',
        'chronoDrivingWheel',
      ],
    },
  ],
  chime: [
    {
      name: { ko: '15분마다 여는 앵커', en: 'Quarter anchor' },
      parts: [
        'strikeReleaseCam', 'sonnerieQuarterTrip', 'strikeAnchorSpring', 'strikeDrumLock',
      ],
    },
    {
      name: { ko: '팔을 붙잡는 갈고리', en: 'Hooks' },
      parts: [
        'sonneriePetiteHook', 'sonneriePetiteHookSpring', 'sonnerieRackHook', 'sonnerieRackHookSpring', 'repeaterRackHook',
        'repeaterRackHookSpring', 'strikeHookCam',
      ],
    },
    {
      name: { ko: '리피터 슬라이드', en: 'Repeater slide' },
      parts: [
        'repeaterTriggerLever', 'repeaterTriggerSpring', 'repeaterSlide', 'repeaterSlideSpring', 'repeaterBandSlide', 'repeaterAllOrNothing',
        'repeaterAllOrNothingSpring',
      ],
    },
    {
      name: { ko: '횟수를 세는 팔', en: 'Counting arms' },
      parts: [
        'repeaterMinuteRack', 'repeaterMinuteRackSpring', 'repeaterMinutePallet', 'repeaterQuarterRack', 'repeaterQuarterRackSpring',
        'repeaterQuarterPallet', 'repeaterHourRack', 'repeaterHourRackSpring', 'repeaterHourPallet',
      ],
    },
    {
      name: { ko: '달팽이 캠', en: 'Snail cams' },
      parts: [
        'repeaterMinuteSnail', 'repeaterQuarterSnail', 'repeaterHourSnail', 'repeaterSurprisePiece',
      ],
    },
    {
      name: { ko: '캠을 돌리는 톱니', en: 'Gears under the cams' },
      parts: [
        'repeaterHourStar', 'repeaterHourStarJumper', 'repeaterHourStarJumperSpring', 'repeaterHourIndexFinger', 'repeaterHourIndexWheel',
        'repeaterHourIndexPinion', 'repeaterQuarterArborWheel', 'repeaterDriveWheel',
      ],
    },
    {
      name: { ko: '조속기와 톱니', en: 'Governor and its gears' },
      parts: [
        'sonnerieGovernor', 'sonnerieFlyIntermediate', 'sonnerieDrumFlyWheel', 'sonnerieIntermediateWheel',
      ],
    },
    {
      name: { ko: '힘을 넘기는 톱니', en: 'Gears that pass the power on' },
      parts: [
        'strikeTransferC', 'strikeHourRing', 'strikeHourCarrier', 'strikeQuarterRing', 'strikeQuarterCarrier', 'strikeDrumSun',
        'strikeDrumCarrier',
      ],
    },
    { name: { ko: '해머를 드는 캠', en: 'Cams that lift the hammers' }, parts: ['strikeMinuteCam', 'strikeHourCam', 'strikeQuarterCam'] },
    { name: { ko: '드럼으로 가는 톱니', en: 'Gears to the drum' }, parts: ['strikeInputWheel', 'strikeTransferA', 'strikeTransferB'] },
    { name: { ko: '태엽 통의 톱니', en: 'Barrel gear' }, parts: ['sonnerieBarrelWheel'] },
    { name: { ko: '멜로디 드럼', en: 'Melody drum' }, parts: ['sonneriePinDrum'] },
    {
      name: { ko: '해머 다섯 개', en: 'Five hammers' },
      parts: [
        'hammer0', 'hammerSpring0', 'hammerCheck0', 'hammer1', 'hammerSpring1', 'hammerCheck1', 'hammer2', 'hammerSpring2', 'hammerCheck2',
        'hammer3', 'hammerSpring3', 'hammerCheck3', 'hammer4', 'hammerSpring4', 'hammerCheck4',
      ],
    },
    { name: { ko: '타종 태엽 통', en: 'Chime barrel' }, parts: ['strikingBarrel'] },
    { name: { ko: '공 다섯 줄', en: 'Five gongs' }, parts: ['gongs'] },
  ],
  alarm: [
    { name: { ko: '알람 바늘', en: 'Alarm hands' }, parts: ['frontAlarmHourHand', 'frontAlarmMinuteHand'] },
    { name: { ko: '바늘로 가는 톱니', en: 'Gears to the hands' }, parts: ['handAlarmTrain'] },
    {
      name: { ko: '시각을 견주는 톱니', en: 'Gears that compare' },
      parts: [
        'alarmReleaseCam', 'alarmSettingRing', 'alarmSettingIdler', 'alarmTimeSun', 'alarmTimeIdlerC', 'alarmTimeIdlerB', 'alarmTimeIdlerA',
        'alarmTimePinion',
      ],
    },
    { name: { ko: '시각을 맞추는 관', en: 'Setting pipe' }, parts: ['alarmSettingPipe', 'alarmSettingBrake'] },
    { name: { ko: '드럼을 막는 레버', en: 'Release lever' }, parts: ['alarmReleaseLever', 'alarmReleaseSpring'] },
    { name: { ko: '알람 공', en: 'Alarm gong' }, parts: ['alarmGong'] },
    { name: { ko: '알람 해머', en: 'Alarm hammer' }, parts: ['alarmHammer', 'alarmHammerSpring', 'alarmHammerCheck'] },
    { name: { ko: '알람 드럼', en: 'Alarm drum' }, parts: ['alarmDrum', 'alarmDrumSpring'] },
    { name: { ko: '드럼의 멈춤 핀', en: 'Drum stop' }, parts: ['alarmDrumStop'] },
    { name: { ko: '켜고 끄는 레버', en: 'On and off lever' }, parts: ['alarmOnOffLever', 'alarmOnOffDetent'] },
    { name: { ko: '조속기와 톱니', en: 'Governor and its gears' }, parts: ['alarmGovernor', 'alarmReduction2', 'alarmReduction1'] },
    { name: { ko: '드럼으로 가는 톱니', en: 'Gears to the drum' }, parts: ['alarmDrumWheel', 'alarmDrumIdlerC', 'alarmDrumIdlerB', 'alarmDrumIdlerA'] },
    { name: { ko: '태엽 통의 톱니', en: 'Barrel gear' }, parts: ['alarmBarrelWheel'] },
    { name: { ko: '알람 태엽 통', en: 'Alarm barrel' }, parts: ['alarmBarrel'] },
  ],
};

export const MECHANISMS: readonly Mechanism[] = TOPICS.map((topic) => ({ topic, slices: SLICES[topic.id] }));
