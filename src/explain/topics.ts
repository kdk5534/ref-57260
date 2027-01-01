// '작동 원리' 모드가 보여 주는 주제들: 태엽에서 표시까지의 단계마다 부품과 쉬운 설명을 적은 표
import type { Lang } from '../core/i18n';
import { zonedParts } from '../core/timezone';

export type Text = Readonly<Record<Lang, string>>;

/** 시계 중심에서 카메라로 가는 방향. */
export type Direction = readonly [number, number, number];

export interface Step {
  title: Text;
  body: Text;
  /** 이 단계의 부품 id. 맨 앞 부품에 번호표가 붙는다. */
  parts: readonly string[];
  /** 이 단계만 다른 쪽에서 볼 때의 방향. 없으면 주제의 방향을 따른다. */
  from?: Direction;
  /** 화면에 꽉 차게 담을 부품. 없으면 이 단계의 부품을 모두 담는다. 시계를 두른 공처럼 큰 것이 섞인 단계에 쓴다. */
  near?: readonly string[];
  /** 이 단계의 부품을 가려서 비쳐 보이게 할 부품. */
  through?: readonly string[];
}

/** 돌려 보기의 빠르기. midnight는 자정에 가까울수록 느려져, 날짜가 넘어가는 순간을 천천히 보인다. */
export type Pace = number | 'midnight';

/** 작동 원리 화면에서 눌러 볼 수 있는 것. */
export type Action =
  /** 시계의 빠르기를 바꾼다. */
  | { kind: 'pace'; pace: Pace; label: Text }
  /** 이 일이 일어나기 조금 전으로 시각을 옮긴다. */
  | { kind: 'before'; event: 'quarter' | 'alarm'; label: Text }
  /** 미닛 리피터를 울린다. */
  | { kind: 'repeater'; label: Text }
  /** 크로노그래프의 버튼을 누른다. 이름은 다음에 일어날 일을 따른다. */
  | { kind: 'push'; pusher: 'crown' | 'split' };

export interface Topic {
  id: string;
  name: Text;
  /** 한 문장 답. */
  summary: Text;
  /** 이 주제가 끝나는 그래프 노드. 단계들이 여기까지의 힘의 길을 빠짐없이 담는지 테스트가 본다. */
  ends: readonly string[];
  /** 카메라가 보는 쪽. */
  from: Direction;
  actions: readonly Action[];
  /** 부품이 빽빽해, 단계를 고르면 나머지 단계를 비쳐 보이게 한다. */
  crowded?: boolean;
  steps: readonly Step[];
}

const BARRELS = ['barrelWheelA', 'barrelA', 'barrelWheelB', 'barrelB'] as const;

/** 투르비용의 심장을 감싼 틀. */
const CAGES = ['tourbillon', 'tourbillonPinion', 'tourbillonFixedWheel', 'tourbillonMiddleCage', 'tourbillonInnerCage'] as const;

const SPRING: Step = {
  title: { ko: '태엽이 풀리며 민다', en: 'The mainsprings push' },
  body: {
    ko: '통 두 개 안에 감긴 태엽이 풀리면서 통을 돌립니다. 시계를 움직이는 힘은 모두 여기서 나옵니다. 가득 감으면 60시간을 갑니다.',
    en: 'Two coiled springs unwind and turn their barrels. All the power comes from here. A full wind lasts 60 hours.',
  },
  parts: BARRELS,
};

/** 타종에서 시·쿼터·분이 저마다 갖는 부품들. */
const SECTIONS = ['Hour', 'Quarter', 'Minute'] as const;
const HAMMERS = [0, 1, 2, 3, 4] as const;

export const TOPICS: readonly Topic[] = [
  {
    id: 'time',
    name: { ko: '시각', en: 'Time' },
    summary: {
      ko: '태엽이 큰 톱니바퀴를 한 시간에 한 바퀴 돌리면 그것이 분침이 되고, 12분의 1로 늦추면 시침이 됩니다.',
      en: 'The springs turn one wheel once an hour: that is the minute hand. Slow it down twelve times and you have the hour hand.',
    },
    ends: ['handPipe:minute', 'handPipe:hour'],
    from: [0.35, 0.12, 1],
    actions: [{ kind: 'pace', pace: 300, label: { ko: '빠르게 돌려 보기', en: 'Run it faster' } }],
    steps: [
      SPRING,
      {
        title: { ko: '한 시간에 한 바퀴', en: 'One turn an hour' },
        body: {
          ko: '태엽 통의 이가 가운데 작은 톱니를 밀면, 같은 축의 센터 휠이 한 시간에 정확히 한 바퀴 돕니다.',
          en: 'The barrels push a small pinion in the middle, and the centre wheel on the same arbor turns exactly once an hour.',
        },
        parts: ['centerWheel', 'centerPinion'],
      },
      {
        title: { ko: '분침', en: 'The minute hand' },
        body: {
          ko: '센터 휠의 축이 앞으로 나와 분침을 그대로 돌립니다. 시각을 맞출 때는 이 축만 미끄러져서 시계가 멈추지 않습니다.',
          en: 'The same arbor reaches the front and carries the minute hand. When you set the time only this arbor slips, so the watch keeps running.',
        },
        parts: ['frontMinuteHand', 'handMinutePost', 'cannonPinion'],
      },
      {
        title: { ko: '12배 느리게', en: 'Twelve times slower' },
        body: {
          ko: '작은 톱니가 큰 톱니를 밀면 느려집니다. 3분의 1, 다시 4분의 1로 늦춰 12시간에 한 바퀴가 됩니다.',
          en: 'A small gear driving a large one slows down. A third, then a quarter: one turn every twelve hours.',
        },
        parts: ['minuteWheel', 'minutePinion', 'hourWheel'],
      },
      {
        title: { ko: '시침', en: 'The hour hand' },
        body: {
          ko: '이 시계는 시침이 가운데가 아니라 12시 쪽 작은 판에 있습니다. 그래서 톱니바퀴 여러 개가 줄지어 회전을 그 자리까지 옮깁니다.',
          en: 'On this watch the hour hand sits in the small dial at 12, so a row of gears carries the motion up there.',
        },
        parts: ['frontHourHand', 'handHourTrain', 'calendarTransferWheel'],
      },
    ],
  },
  {
    id: 'moon',
    name: { ko: '달 모양', en: 'Moon phase' },
    summary: {
      ko: '한 시간에 한 바퀴 도는 회전을 아주 많이 늦춰, 달 두 개가 그려진 원판을 59일에 한 바퀴 돌립니다.',
      en: 'The hourly turn is slowed down enormously, until a disc with two moons turns once in 59 days.',
    },
    ends: ['handPipe:moonDisc', 'handPipe:moonAge'],
    from: [0.55, 0.2, 1],
    actions: [{ kind: 'pace', pace: 43200, label: { ko: '빠르게 돌려 보기', en: 'Run it faster' } }],
    steps: [
      SPRING,
      {
        title: { ko: '한 시간에 한 바퀴', en: 'One turn an hour' },
        body: {
          ko: '시각을 만드는 센터 휠이 천문 표시도 함께 돌립니다.',
          en: 'The centre wheel that keeps the time also drives the astronomical displays.',
        },
        parts: ['centerWheel', 'centerPinion'],
      },
      {
        title: { ko: '하루에 한 바퀴', en: 'One turn a day' },
        body: {
          ko: '뒷면 쪽 톱니 두 쌍이 24분의 1로 늦춥니다. 이 바퀴의 한 바퀴가 곧 하루입니다.',
          en: 'Two pairs of gears near the back slow it 24 times. One turn of this wheel is one day.',
        },
        parts: ['astroSolarDayWheel', 'astroDayReduction', 'astroCenterPinion'],
        from: [-0.6, 0.2, -1],
      },
      {
        title: { ko: '달의 빠르기로', en: 'Down to the pace of the moon' },
        body: {
          ko: '다시 두 번 크게 늦춰 달의 주기에 맞춥니다. 긴 축이 시계를 뚫고 뒤에서 앞으로 회전을 옮깁니다.',
          en: 'Two more big reductions match the moon. A long arbor then passes right through the watch, from back to front.',
        },
        parts: ['astroMoonReductionWheel', 'astroMoonPinion1', 'astroMoonTransferArbor'],
        from: [-1, 0.25, -0.75],
      },
      {
        title: { ko: '달 원판', en: 'The moon disc' },
        body: {
          ko: '원판에는 금으로 된 달이 두 개 있습니다. 반 바퀴를 도는 29.5일 동안 달 하나가 창에 차올랐다가 기웁니다. 바늘은 달의 나이를 가리킵니다.',
          en: 'The disc carries two gold moons. In half a turn, 29.5 days, one moon waxes and wanes in the window. The hand shows its age.',
        },
        parts: ['moonDisc', 'handMoonTrain', 'frontMoonAgeHand'],
      },
    ],
  },
  {
    id: 'date',
    name: { ko: '날짜', en: 'Date' },
    summary: {
      ko: '하루 내내 스프링을 조금씩 당겨 두었다가, 자정에 한꺼번에 놓아 날짜를 한 칸 넘깁니다.',
      en: 'A spring is drawn back little by little all day, then let go at midnight to push the date on by one.',
    },
    ends: ['handPipe:gregorianDate'],
    from: [-0.45, 0.15, 1],
    actions: [{ kind: 'pace', pace: 'midnight', label: { ko: '자정까지 돌려 보기', en: 'Run to midnight' } }],
    steps: [
      SPRING,
      {
        title: { ko: '시각을 만드는 톱니들', en: 'The gears that keep time' },
        body: {
          ko: '시침을 돌리는 톱니들이 달력도 돌립니다. 여기까지는 12시간에 한 바퀴입니다.',
          en: 'The gears behind the hour hand also drive the calendar. So far this is one turn in twelve hours.',
        },
        parts: ['centerWheel', 'centerPinion', 'cannonPinion', 'minuteWheel', 'minutePinion', 'hourWheel'],
      },
      {
        title: { ko: '하루에 한 바퀴', en: 'One turn a day' },
        body: {
          ko: '절반으로 더 늦춰 하루에 한 바퀴를 만듭니다. 이 바퀴에 선 핀이 다음 단계의 캠을 밉니다.',
          en: 'Halved once more to make one turn a day. A pin standing on this wheel pushes the cam in the next step.',
        },
        parts: ['twentyFourHourWheel', 'calendarTransferWheel'],
      },
      {
        title: { ko: '스프링에 힘을 모은다', en: 'Storing force in a spring' },
        body: {
          ko: '캠이 하루 동안 레버를 천천히 밀어 올려 스프링을 당깁니다. 자정에 꼭대기를 넘으면 0.3초 만에 튕겨 돕니다.',
          en: 'All day the cam lifts a lever and draws the spring. At midnight it passes the peak and snaps round in 0.3 seconds.',
        },
        parts: ['midnightCam', 'midnightLever', 'midnightSpring'],
      },
      {
        title: { ko: '한 칸 넘긴다', en: 'One step forward' },
        body: {
          ko: '튕긴 힘으로 핑거가 이가 31개인 별 모양 바퀴를 한 칸 밉니다. 점퍼가 골에 끼어 날짜가 어중간하게 서지 않게 합니다.',
          en: 'The snap drives a finger that pushes a 31-tooth star wheel by one. A jumper drops into the gap so the date never stops half way.',
        },
        parts: ['dateStar', 'dateFinger', 'dateJumper', 'dateJumperSpring'],
      },
      {
        title: { ko: '날짜를 높이로 읽는다', en: 'Reading the date as a height' },
        body: {
          ko: '별 바퀴 밑의 달팽이 모양 캠은 하루에 한 칸씩 높아집니다. 레버가 그 높이를 읽습니다. 31일이 지나면 캠이 뚝 떨어져 1일로 돌아갑니다.',
          en: 'The snail-shaped cam under the star gets one step higher each day, and a lever reads that height. After the 31st it drops straight back to the 1st.',
        },
        parts: ['dateSnail', 'dateLever', 'dateLeverSpring'],
      },
      {
        title: { ko: '날짜 바늘', en: 'The date hand' },
        body: {
          ko: '레버의 작은 움직임을 톱니들이 5배로 키워 뒷면 바늘에 전합니다. 바늘은 하루에 한 칸씩 가다가 월말에 처음으로 되돌아갑니다.',
          en: 'Gears magnify the lever five times and pass it to the hand on the back. It moves one mark a day and flies back at the end of the month.',
        },
        parts: ['backGregorianDateHand', 'handDateTransfer', 'handDateTrain'],
        from: [0.45, 0.15, -1],
      },
    ],
  },
  {
    id: 'tourbillon',
    name: { ko: '투르비용', en: 'Tourbillon' },
    summary: {
      ko: '시계의 빠르기를 정하는 심장입니다. 어느 자세로 두어도 고르게 가도록, 심장이 통째로 세 방향으로 돕니다.',
      en: 'The heart that sets the pace. The whole heart turns in three directions, so the watch runs evenly in any position.',
    },
    ends: ['tourbillonPinion'],
    from: [0.55, 0.25, -1],
    actions: [{ kind: 'pace', pace: 0.2, label: { ko: '느리게 보기', en: 'Slow it down' } }],
    steps: [
      SPRING,
      {
        title: { ko: '점점 빠르게', en: 'Faster and faster' },
        body: {
          ko: '큰 톱니가 작은 톱니를 밀면 빨라집니다. 한 시간에 한 바퀴를 세 번 키워 1분에 한 바퀴로 만듭니다.',
          en: 'A large gear driving a small one speeds up. Three stages turn one turn an hour into one turn a minute.',
        },
        parts: ['thirdWheel', 'centerWheel', 'centerPinion', 'thirdPinion', 'fourthPinion', 'fourthWheel'],
      },
      {
        title: { ko: '세 겹으로 도는 틀', en: 'Three turning cages' },
        body: {
          ko: '바깥 틀은 60초, 가운데 틀은 30초, 안쪽 틀은 15초에 한 바퀴 돕니다. 도는 방향이 서로 달라 중력의 영향이 한쪽으로 쏠리지 않습니다.',
          en: 'The outer cage turns in 60 seconds, the middle in 30 and the inner in 15, each about a different axis, so gravity never pulls one way for long.',
        },
        parts: ['tourbillon', 'tourbillonPinion', 'tourbillonFixedWheel', 'tourbillonMiddleCage', 'tourbillonInnerCage'],
      },
      {
        title: { ko: '힘을 조금씩 놓아준다', en: 'Letting the force out in ticks' },
        body: {
          ko: '포크가 톱니를 붙잡았다 놓기를 1초에 다섯 번 되풀이합니다. 태엽이 한꺼번에 풀리지 않는 까닭이고, 똑딱 소리도 여기서 납니다.',
          en: 'A fork catches and releases a toothed wheel five times a second. This is why the springs do not unwind at once, and where the ticking comes from.',
        },
        parts: ['escapeWheel', 'palletFork'],
        through: CAGES,
      },
      {
        title: { ko: '박자를 정한다', en: 'Setting the beat' },
        body: {
          ko: '밸런스 휠이 가는 스프링에 매달려 1초에 두 번 반 왕복합니다. 이 고른 흔들림이 시계 전체의 박자입니다.',
          en: 'The balance wheel swings on a fine spring, two and a half times a second. This steady swing is the beat of the whole watch.',
        },
        parts: ['balanceWheel', 'hairspring'],
        through: CAGES,
      },
    ],
  },
  {
    id: 'chrono',
    name: { ko: '크로노그래프', en: 'Chronograph' },
    summary: {
      ko: '시계 안에 든 초시계입니다. 버튼을 누르면 늘 돌고 있던 톱니에 초침을 물렸다가 떼고, 다시 0으로 돌려놓습니다.',
      en: 'A stopwatch inside the watch. Its button joins a hand to gears that never stop, lets it go, and sends it back to zero.',
    },
    ends: ['handPipe:chronoSeconds', 'handPipe:chronoMinute', 'handPipe:chronoHour', 'handPipe:splitSeconds', 'chronoClutchWheel'],
    from: [-0.5, 0.25, -1],
    actions: [{ kind: 'push', pusher: 'crown' }, { kind: 'push', pusher: 'split' }],
    crowded: true,
    steps: [
      SPRING,
      {
        title: { ko: '1분에 한 바퀴', en: 'One turn a minute' },
        body: {
          ko: '시계를 움직이는 톱니 가운데 1분에 한 바퀴 도는 바퀴가 있습니다. 초시계는 이 바퀴에서 힘과 빠르기를 빌립니다.',
          en: 'One wheel of the watch turns once a minute. The stopwatch borrows its power and its pace from that wheel.',
        },
        parts: ['fourthWheel', 'centerWheel', 'centerPinion', 'thirdPinion', 'thirdWheel', 'fourthPinion'],
      },
      {
        title: { ko: '버튼을 누르면', en: 'Press the button' },
        body: {
          ko: '크라운 가운데의 버튼이 레버를 밀고, 레버의 갈고리가 기둥이 선 바퀴를 한 칸 돌립니다. 누를 때마다 시작, 정지, 0으로 차례가 바뀝니다.',
          en: 'The button in the crown pushes a lever, and its hook turns a wheel with upright columns by one step. Each press moves on: start, stop, reset.',
        },
        parts: [
          'columnWheel0', 'monopusher', 'chronoCrownLever', 'chronoCrownLeverSpring', 'chronoStartHook', 'chronoStartHookSpring',
          'chronoStartJumper', 'chronoStartJumperSpring',
        ],
      },
      {
        title: { ko: '톱니가 맞물린다', en: 'The gears join' },
        body: {
          ko: '돌아온 기둥이 레버를 밀면 작은 톱니가 옆으로 다가가 크로노 톱니에 물리고, 브레이크는 떨어집니다. 정지하면 스프링이 톱니를 떼고 브레이크가 붙잡습니다.',
          en: 'A column pushes a lever, which swings a small gear sideways into the chronograph wheel, while the brake lets go. On stop a spring pulls the gear away and the brake holds.',
        },
        parts: [
          'chronoClutchWheel', 'chronoClutchCarrier', 'chronoClutchSpring', 'chronoDriveWheel', 'chronoTransmissionPinion', 'chronoTransmissionA',
          'chronoTransmissionC', 'chronoTransmissionD', 'chronoDrivingWheel', 'chronoCenterWheel', 'chronoBrake', 'chronoBrakeSpring',
        ],
      },
      {
        title: { ko: '되돌아오는 초침', en: 'The hand that flies back' },
        body: {
          ko: '달팽이 모양 캠이 1분 동안 레버를 천천히 밀고, 톱니들이 그 움직임을 앞면 초침에 전합니다. 60초가 되면 레버가 캠에서 뚝 떨어져 초침이 0으로 튕겨 돌아갑니다.',
          en: 'For a minute a snail-shaped cam slowly pushes a lever, and gears pass that on to the hand. At 60 seconds the lever drops off the cam and the hand flies back.',
        },
        parts: [
          'chronoMainSnail', 'chronoMainRack', 'chronoMainRackPinion', 'chronoMainRackSpring', 'handChronoSecondsTransfer', 'handChronoSecondsTrain',
          'frontChronoSecondsHand',
        ],
      },
      {
        title: { ko: '분과 시를 센다', en: 'Counting minutes and hours' },
        body: {
          ko: '크로노 톱니가 한 바퀴 돌 때마다 분을 세는 별 모양 바퀴를 한 칸 밉니다. 60분이 쌓이면 시를 세는 바퀴가 한 칸 갑니다.',
          en: 'Each turn pushes the minute star on by one step. After sixty of them the hour star moves one step too.',
        },
        parts: [
          'chronoMinuteStar', 'chronoMinuteIdler', 'chronoMinuteJumper', 'chronoMinuteHeartCam', 'chronoHourFinger', 'chronoHourStar', 'chronoHourJumper',
          'chronoHourHeartCam', 'handChronoMinuteTransfer', 'handChronoMinuteTrain', 'frontChronoMinuteHand', 'handChronoHourTransfer',
          'handChronoHourTrain', 'frontChronoHourHand',
        ],
      },
      {
        title: { ko: '한 번에 0으로', en: 'Back to zero at once' },
        body: {
          ko: '초, 분, 시의 축마다 하트 모양 캠이 있습니다. 해머가 내려와 누르면 하트는 어디에 서 있었든 같은 자리로 돌아가고, 바늘도 0이 됩니다.',
          en: 'The seconds, minutes and hours each have a heart-shaped cam. When the hammer presses it, a heart always turns to the same place, and the hand to zero.',
        },
        parts: [
          'chronoResetHammer', 'chronoHammerSpring', 'chronoSecondsHeartCam', 'columnWheel2', 'chronoResetPawl', 'chronoResetPawlSpring',
          'chronoResetJumper', 'chronoResetJumperSpring',
        ],
      },
      {
        title: { ko: '두 번째 초침', en: 'The second seconds hand' },
        body: {
          ko: '초침은 두 개가 겹쳐 돕니다. 스플릿 버튼을 누르면 집게가 하나만 붙잡아 중간 기록을 보여 줍니다. 다시 누르면 놓인 바늘이 먼저 간 바늘을 단숨에 따라잡습니다.',
          en: 'Two seconds hands run one over the other. The split button makes a pair of tongs hold one of them, to show a lap time. Press again and it catches up at once.',
        },
        parts: [
          'chronoSplitWheel', 'chronoClampLeft', 'chronoClampRight', 'chronoClampLeftSpring', 'chronoClampRightSpring', 'chronoSplitCam', 'chronoSplitRoller',
          'chronoRollerSpring', 'chronoIsolator', 'chronoIsolatorSpring', 'chronoIsolatorRing', 'chronoSplitSnail', 'chronoSplitRack',
          'chronoSplitRackPinion', 'chronoSplitRackSpring', 'rattrapantePusher', 'chronoSplitLever', 'chronoSplitLeverSpring', 'chronoSplitPawl',
          'chronoSplitPawlSpring', 'columnWheel1', 'chronoSplitJumper', 'chronoSplitJumperSpring', 'handSplitTransfer', 'handSplitTrain',
          'frontSplitSecondsHand',
        ],
      },
    ],
  },
  {
    id: 'chime',
    name: { ko: '종소리', en: 'Chimes' },
    summary: {
      ko: '15분마다 멜로디를 치고, 원하면 언제든 지금 시각을 종소리로 알려 줍니다. 횟수는 달팽이 모양 캠의 깊이로 셉니다.',
      en: 'It plays a melody every quarter hour and strikes the time whenever you ask. It counts the strokes by the depth of snail-shaped cams.',
    },
    ends: ['sonGovernor', 'strikeDrum', 'strikeMinute'],
    from: [0.45, 0.1, 1],
    actions: [
      { kind: 'before', event: 'quarter', label: { ko: '15분 종 듣기', en: 'Hear the quarter' } },
      { kind: 'repeater', label: { ko: '지금 시각 듣기', en: 'Strike the time' } },
    ],
    crowded: true,
    steps: [
      {
        title: { ko: '종을 위한 태엽', en: 'A spring of its own' },
        body: {
          ko: '종을 치는 힘은 시계를 움직이는 태엽과 따로 둔 태엽에서 나옵니다. 그래서 종이 울려도 시계의 빠르기가 흔들리지 않습니다.',
          en: 'The chimes have their own mainspring, apart from the ones that run the watch, so striking never disturbs the time.',
        },
        parts: ['strikingBarrel', 'sonnerieBarrelWheel'],
      },
      {
        title: { ko: '박자를 고르게', en: 'Keeping an even beat' },
        body: {
          ko: '태엽이 한꺼번에 풀리지 않도록 톱니들이 작은 조속기를 아주 빠르게 돌립니다. 돌면 추가 바깥으로 벌어져 속도를 잡아 주어 종소리의 박자가 고릅니다.',
          en: 'Gears spin a tiny governor very fast so that the spring cannot unwind all at once. Its weights swing outwards and hold the speed, so the notes come evenly.',
        },
        parts: ['sonnerieGovernor', 'sonnerieFlyIntermediate', 'sonnerieDrumFlyWheel', 'sonnerieIntermediateWheel'],
      },
      {
        title: { ko: '15분마다 놓아준다', en: 'Let go every quarter' },
        body: {
          ko: '평소에는 앵커가 드럼의 핀을 막고 있습니다. 시계와 함께 도는 캠이 앵커를 천천히 들었다가 15분마다 떨어뜨리면 드럼이 풀려 돕니다.',
          en: 'An anchor normally blocks a pin on the drum. A cam that turns with the watch slowly lifts the anchor and drops it every quarter, and the drum is free to turn.',
        },
        parts: ['sonnerieQuarterTrip', 'strikeReleaseCam', 'strikeAnchorSpring', 'strikeDrumLock'],
      },
      {
        title: { ko: '핀이 곧 악보', en: 'The pins are the score' },
        body: {
          ko: '드럼에 박힌 핀이 돌면서 해머를 들었다 놓습니다. 핀의 자리가 그대로 멜로디입니다. 드럼이 한 바퀴를 돌면 한 시간치 마흔 음을 모두 칩니다.',
          en: 'Pins on the turning drum lift the hammers and let them fall. Where the pins stand is the melody. One full turn plays all forty notes of an hour.',
        },
        parts: ['sonneriePinDrum', 'strikeTransferA', 'strikeTransferB', 'strikeInputWheel', 'strikeDrumCarrier', 'strikeDrumSun'],
        from: [0.5, -1, 0.3],
        near: ['sonneriePinDrum', 'strikeInputWheel'],
      },
      {
        title: { ko: '시각을 깊이로 읽는다', en: 'Reading the time as a depth' },
        body: {
          ko: '시, 15분, 분마다 달팽이 모양 캠이 하나씩 있습니다. 시계와 함께 돌아서, 지금 몇 시 몇 분인지가 캠의 계단 깊이로 늘 나와 있습니다.',
          en: 'Hours, quarters and minutes each have a snail-shaped cam. The cams turn with the watch, so the present time is always there as the depth of a step.',
        },
        parts: [
          ...SECTIONS.map((s) => `repeater${s}Snail`), 'repeaterSurprisePiece', 'repeaterHourStar', 'repeaterHourStarJumper',
          'repeaterHourStarJumperSpring', 'repeaterHourIndexFinger', 'repeaterHourIndexWheel', 'repeaterHourIndexPinion', 'repeaterQuarterArborWheel',
          'repeaterDriveWheel',
        ],
      },
      {
        title: { ko: '몇 번 칠지 센다', en: 'Counting the strokes' },
        body: {
          ko: '갈고리가 풀리면 톱니 달린 팔이 캠 위로 떨어집니다. 깊이 떨어진 만큼이 칠 횟수입니다. 한 번 칠 때마다 한 칸씩 걷어 올려, 다 올라오면 종이 멈춥니다.',
          en: 'When the hooks let go, toothed arms fall onto the cams. The deeper they fall, the more strokes. Each stroke lifts an arm by one tooth, and at the top the striking stops.',
        },
        parts: [
          ...SECTIONS.flatMap((s) => [`repeater${s}Rack`, `repeater${s}RackSpring`, `repeater${s}Pallet`]), 'repeaterRackHook',
          'repeaterRackHookSpring', 'sonnerieRackHook', 'sonnerieRackHookSpring', 'sonneriePetiteHook', 'sonneriePetiteHookSpring', 'strikeHookCam',
          'repeaterBandSlide', 'repeaterSlide', 'repeaterSlideSpring', 'repeaterTriggerLever', 'repeaterTriggerSpring', 'repeaterAllOrNothing',
          'repeaterAllOrNothingSpring',
        ],
      },
      {
        title: { ko: '시, 15분, 분 차례로', en: 'Hours, then quarters, then minutes' },
        body: {
          ko: '태엽은 하나인데 시킬 일은 여럿입니다. 앞의 것이 다 치고 멈추면, 힘이 톱니 묶음을 지나 저절로 다음 것으로 넘어갑니다.',
          en: 'One spring has several jobs. When one has finished and stops, a set of gears passes the power on to the next by itself.',
        },
        parts: [
          'strikeHourCarrier', 'strikeHourRing', 'strikeTransferC', 'strikeQuarterCarrier', 'strikeQuarterRing', 'strikeHourCam', 'strikeQuarterCam',
          'strikeMinuteCam',
        ],
      },
      {
        title: { ko: '해머가 공을 친다', en: 'Hammers on gongs' },
        body: {
          ko: '해머 다섯 개가 시계를 두른 강철 선 다섯 줄을 하나씩 맡습니다. 해머마다 작은 스프링이 있어 치자마자 떨어지므로 소리가 맑게 남습니다.',
          en: 'Five hammers each strike one of five steel wires that circle the movement. A small spring pulls each hammer straight back, so the note rings clear.',
        },
        parts: [...HAMMERS.flatMap((i) => [`hammer${i}`, `hammerSpring${i}`, `hammerCheck${i}`]), 'gongs'],
        from: [0.5, -0.25, -1],
        near: HAMMERS.map((i) => `hammer${i}`),
      },
    ],
  },
  {
    id: 'alarm',
    name: { ko: '알람', en: 'Alarm' },
    summary: {
      ko: '지금 시각과 맞춰 둔 시각을 톱니로 견주다가, 둘이 같아지는 순간 레버가 떨어져 알람을 놓아줍니다.',
      en: 'Gears compare the time now with the time you set. The moment they match, a lever drops and lets the alarm go.',
    },
    ends: ['handPipe:alarmHour', 'handPipe:alarmMinute', 'alarmGovernorA', 'alarmDrum'],
    from: [0.5, 0.15, 1],
    actions: [{ kind: 'before', event: 'alarm', label: { ko: '알람 울려 보기', en: 'Ring the alarm' } }],
    crowded: true,
    steps: [
      {
        title: { ko: '알람을 위한 태엽', en: 'A spring of its own' },
        body: {
          ko: '알람에도 전용 태엽이 있습니다. 4시 쪽의 작은 크라운으로 감습니다.',
          en: 'The alarm has its own mainspring too. The small crown at 4 winds it.',
        },
        parts: ['alarmBarrel', 'alarmBarrelWheel'],
      },
      {
        title: { ko: '알람 시각을 맞춘다', en: 'Setting the alarm time' },
        body: {
          ko: '같은 크라운을 반대로 돌리면 세로로 선 관이 돌아 알람 바늘 두 개와 바깥 톱니를 함께 옮깁니다. 바깥 톱니가 맞춰 둔 시각을 기억합니다.',
          en: 'Turned the other way, the same crown rotates an upright pipe that moves the two alarm hands and an outer gear. That gear remembers the time you set.',
        },
        parts: [
          'alarmSettingPipe', 'alarmSettingBrake', 'alarmSettingIdler', 'alarmSettingRing', 'handAlarmTrain', 'frontAlarmHourHand', 'frontAlarmMinuteHand',
        ],
      },
      {
        title: { ko: '지금 시각과 견준다', en: 'Comparing it with now' },
        body: {
          ko: '가운데 톱니는 시계와 함께 돌고, 그 둘레의 톱니에는 맞춰 둔 시각이 들어 있습니다. 둘 사이에 낀 캠은 하루에 한 바퀴를 돌아, 두 시각이 같아질 때 절벽이 레버 앞에 옵니다.',
          en: 'A central gear turns with the watch; the gear around it holds the set time. The cam between them turns once a day, and its cliff reaches the lever when the two match.',
        },
        parts: ['alarmReleaseCam', 'alarmTimeSun', 'alarmTimeIdlerC', 'alarmTimeIdlerB', 'alarmTimeIdlerA', 'alarmTimePinion'],
      },
      {
        title: { ko: '레버가 떨어진다', en: 'The lever drops' },
        body: {
          ko: '레버 끝이 캠의 절벽에서 떨어지면, 반대쪽 끝의 턱이 드럼의 핀 앞에서 비켜납니다. 드럼이 풀려 돌기 시작합니다. 알람을 끄면 다른 레버가 조속기를 눌러 드럼을 붙잡습니다.',
          en: 'When the tip of the lever falls off the cliff, the stop at its other end moves clear of a pin, and the drum starts to turn. With the alarm off, another lever presses on the governor and holds it.',
        },
        parts: ['alarmReleaseLever', 'alarmReleaseSpring', 'alarmDrumStop', 'alarmOnOffLever', 'alarmOnOffDetent'],
      },
      {
        title: { ko: '고르게 풀린다', en: 'Unwinding evenly' },
        body: {
          ko: '태엽의 힘이 두 갈래로 갑니다. 한쪽은 드럼을 14초에 한 바퀴 돌리고, 다른 쪽은 작은 조속기를 빠르게 돌려 너무 빨리 풀리지 않게 합니다.',
          en: 'The power takes two paths. One turns the drum once in 14 seconds; the other spins a small governor that keeps it from running away.',
        },
        parts: [
          'alarmGovernor', 'alarmReduction1', 'alarmReduction2', 'alarmDrumIdlerA', 'alarmDrumIdlerB', 'alarmDrumIdlerC', 'alarmDrumWheel',
        ],
      },
      {
        title: { ko: '점점 크게 울린다', en: 'Louder and louder' },
        body: {
          ko: '드럼의 핀 열세 개가 해머를 들었다 놓습니다. 핀이 하나씩 조금 더 길어 해머가 점점 높이 들리므로, 약하게 시작한 소리가 점점 커집니다.',
          en: 'Thirteen pins on the drum lift the hammer and let it fall. Each pin is a little longer than the last, so the hammer rises higher and the sound grows.',
        },
        parts: ['alarmDrum', 'alarmDrumSpring', 'alarmHammer', 'alarmHammerSpring', 'alarmHammerCheck', 'alarmGong'],
        from: [0.1, -0.7, 1],
        near: ['alarmDrum', 'alarmHammer'],
      },
    ],
  },
];

/** 자정 가까이에서 가장 느린 빠르기와, 자정에서 먼 때의 가장 빠른 빠르기. */
const MIDNIGHT_SLOWEST = 0.3;
const MIDNIGHT_FASTEST = 7200;
/** 이 초 안에서는 가장 느리게 간다. 자정 캠이 튕기는 0.3초를 사이에 둔다. */
const MIDNIGHT_WINDOW = 1.2;

/** 지금 배속. secondsOfDay는 오너 도시의 0시부터 지난 초다. */
export function paceSpeed(pace: Pace, secondsOfDay: number): number {
  if (pace !== 'midnight') return pace;
  const away = Math.min(secondsOfDay, 86400 - secondsOfDay);
  if (away < MIDNIGHT_WINDOW) return MIDNIGHT_SLOWEST;
  return Math.min(away, MIDNIGHT_FASTEST);
}

const DAY_MS = 86400000;
const QUARTER_MS = 900000;
/** 일이 일어나기 이만큼 전으로 옮긴다. 핀 드럼이 쿼터 앞의 자리까지 나서고 케이스의 셀렉터가 다 돌 시간이다. */
const LEAD_MS = 3500;

/** now 뒤에 처음 오는 쿼터나 알람 시각(timeZone의 벽시계) 조금 전. */
export function momentBefore(event: 'quarter' | 'alarm', now: Date, alarm: { hour: number; minute: number }, timeZone: string): Date {
  const from = now.getTime() + LEAD_MS;
  if (event === 'quarter') return new Date(Math.ceil(from / QUARTER_MS) * QUARTER_MS - LEAD_MS);
  const until = (ms: number): number => {
    const { hour, minute, second } = zonedParts(new Date(ms), timeZone);
    return ((alarm.hour - hour) * 60 + alarm.minute - minute) * 60000 - second * 1000 - (ms % 1000);
  };
  const wait = until(from);
  const at = from + (wait < 0 ? wait + DAY_MS : wait);
  // 그 사이에 서머타임이 바뀌면 벽시계가 그만큼 어긋나 있다.
  const shift = until(at);
  return new Date(at + (Math.abs(shift) < DAY_MS / 2 ? shift : 0) - LEAD_MS);
}
