// '분해' 모드의 층들: 앞에서 뒤로 가는 차례, 부품이 어느 층에 드는지, 층의 쉬운 설명
import type { PartEntry } from '../movement/assembly';
import type { Text } from '../explain/topics';

export interface LayerInfo {
  id: string;
  name: Text;
  body: Text;
}

/** 앞(유리)에서 뒤(유리)로 가는 차례. */
export const LAYERS = [
  {
    id: 'frontGlass',
    name: { ko: '앞 유리', en: 'Front crystal' },
    body: { ko: '긁히지 않는 사파이어 유리입니다. 가운데가 살짝 볼록합니다.', en: 'Scratch-resistant sapphire, slightly domed in the middle.' },
  },
  {
    id: 'frontBezel',
    name: { ko: '앞 베젤', en: 'Front bezel' },
    body: { ko: '유리를 물고 케이스에 끼우는 테두리입니다.', en: 'The rim that holds the crystal and fits onto the case.' },
  },
  {
    id: 'case',
    name: { ko: '케이스', en: 'Case' },
    body: {
      ko: '기구를 감싸는 몸통입니다. 태엽을 감는 크라운과 크로노그래프 푸셔, 소리와 알람을 고르는 손잡이가 둘레에 있습니다.',
      en: 'The body around the works. The winding crown, the chronograph pushers and the selectors for chimes and alarm sit around its edge.',
    },
  },
  {
    id: 'frontHands',
    name: { ko: '앞 바늘', en: 'Front hands' },
    body: { ko: '시각과 알람, 크로노그래프, 히브리 날짜, 남은 태엽을 가리킵니다. 모두 뒤쪽의 톱니가 돌립니다.', en: 'They show the time, the alarm, the chronograph, the Hebrew date and the power left. Gears behind the dial turn every one.' },
  },
  {
    id: 'frontDial',
    name: { ko: '앞 다이얼', en: 'Front dial' },
    body: { ko: '눈금을 새긴 은판입니다. 작은 창으로 뒤의 디스크가 보입니다.', en: 'A silver plate with the scales. Small windows show the discs behind it.' },
  },
  {
    id: 'frontDisplays',
    name: { ko: '표시 디스크와 바늘 톱니', en: 'Discs and hand gears' },
    body: { ko: '달과 글자 디스크, 그리고 앞면의 바늘까지 회전을 나르는 톱니들입니다. 시침을 분침보다 12배 느리게 만드는 톱니도 여기 있습니다.', en: 'The moon and text discs, and the gears that carry motion to the front hands, including the ones that make the hour hand twelve times slower.' },
  },
  {
    id: 'hebrew',
    name: { ko: '히브리 캘린더', en: 'Hebrew calendar' },
    body: { ko: '19년을 247칸으로 새긴 큰 링이 달의 길이와 윤년을 알려 줍니다. 자정마다 날짜가 한 칸 넘어갑니다.', en: 'A large ring cut into 247 steps for 19 years knows the month lengths and leap years. The date advances one step every midnight.' },
  },
  {
    id: 'frontPlate',
    name: { ko: '앞 플레이트', en: 'Front plate' },
    body: { ko: '앞쪽 기구를 받치는 바닥판입니다. 축은 판에 박은 루비 안에서 돕니다.', en: 'The base that carries the front works. The axles turn in rubies set into it.' },
  },
  {
    id: 'calendar',
    name: { ko: '퍼페추얼 캘린더', en: 'Perpetual calendar' },
    body: { ko: '요일과 날짜, 월을 넘깁니다. 30일과 31일은 물론 윤년의 2월까지 스스로 압니다.', en: 'It advances the weekday, date and month, and knows 30 and 31 day months and even February in leap years.' },
  },
  {
    id: 'repeater',
    name: { ko: '리피터와 소네리 제어', en: 'Repeater and strike control' },
    body: { ko: '달팽이 모양 캠의 높이를 레버가 읽어 종을 몇 번 칠지 정합니다.', en: 'Levers read the height of snail-shaped cams to decide how many times to strike.' },
  },
  {
    id: 'bridges',
    name: { ko: '브릿지', en: 'Bridges' },
    body: { ko: '배럴과 투르비용, 타종 기구의 축을 앞에서 붙잡는 판들입니다.', en: 'Plates that hold the axles of the barrels, the tourbillon and the striking works from the front.' },
  },
  {
    id: 'striking',
    name: { ko: '웨스트민스터 차임', en: 'Westminster chime' },
    body: { ko: '핀이 박힌 드럼이 돌며 해머 다섯 개를 들었다 놓아 공을 칩니다. 힘은 따로 둔 타격 태엽에서 나옵니다.', en: 'A pinned drum lifts and drops five hammers onto the gongs. Its power comes from a separate striking spring.' },
  },
  {
    id: 'alarm',
    name: { ko: '알람', en: 'Alarm' },
    body: { ko: '지금 시각이 맞춘 시각과 같아지면 레버가 떨어져 알람 드럼을 풀어 줍니다. 전용 태엽과 공이 있습니다.', en: 'When the time matches the set time, a lever drops and releases the alarm drum. It has its own spring and gong.' },
  },
  {
    id: 'winding',
    name: { ko: '감기와 파워리저브', en: 'Winding and power reserve' },
    body: { ko: '크라운의 회전을 태엽까지 나르고, 감은 만큼에서 풀린 만큼을 빼 남은 힘을 보여 줍니다.', en: 'Carries the turns of the crown to the springs, and subtracts what has unwound from what was wound to show the power left.' },
  },
  {
    id: 'train',
    name: { ko: '태엽통과 기어 열', en: 'Barrels and gear train' },
    body: { ko: '시계의 힘이 시작되는 곳입니다. 큰 통 두 개의 태엽이 풀리며 톱니를 차례로 점점 빠르게 돌립니다.', en: 'Where the power starts. Springs in two large barrels unwind and turn the gears, each faster than the last.' },
  },
  {
    id: 'tourbillon',
    name: { ko: '투르비용', en: 'Tourbillon' },
    body: { ko: '시계의 빠르기를 정하는 심장입니다. 어느 자세로 두어도 고르게 가도록 통째로 세 방향으로 돕니다.', en: 'The heart that sets the pace. The whole of it turns in three directions so that it runs evenly in any position.' },
  },
  {
    id: 'chronograph',
    name: { ko: '크로노그래프', en: 'Chronograph' },
    body: { ko: '푸셔를 누르면 기둥이 달린 휠이 한 칸 돌아 초침을 잇고, 세우고, 0으로 되돌립니다.', en: 'Each press turns a wheel with columns one step to connect, stop or reset the seconds hand.' },
  },
  {
    id: 'backPlate',
    name: { ko: '뒤 플레이트', en: 'Back plate' },
    body: { ko: '뒤쪽 바닥판입니다. 앞 플레이트와 기둥으로 이어져 그 사이에 기구를 품습니다.', en: 'The rear base. Pillars join it to the front plate, with the works in between.' },
  },
  {
    id: 'astro',
    name: { ko: '천문 기구', en: 'Astronomy works' },
    body: { ko: '하루와 한 해, 별의 하루를 톱니 수의 비로 만듭니다. 해가 뜨고 지는 시각은 캠의 모양에 새겨져 있습니다.', en: 'Gear ratios make the day, the year and the day of the stars. Sunrise and sunset times are cut into the shape of the cams.' },
  },
  {
    id: 'backDisplays',
    name: { ko: '뒤 디스크와 바늘 톱니', en: 'Rear discs and hand gears' },
    body: { ko: '별자리와 도시, 연도 디스크, 그리고 뒷면의 바늘까지 회전을 나르는 톱니들입니다.', en: 'The star chart, city and year discs, and the gears that carry motion to the rear hands.' },
  },
  {
    id: 'backDial',
    name: { ko: '뒤 다이얼', en: 'Rear dial' },
    body: { ko: '날짜와 별, 다른 도시의 시각을 읽는 뒷면의 은판입니다.', en: 'The silver plate on the back for the date, the stars and the time in another city.' },
  },
  {
    id: 'backHands',
    name: { ko: '뒤 바늘', en: 'Rear hands' },
    body: { ko: '날짜와 요일, 월, 해가 뜨고 지는 시각, 별의 시각을 가리킵니다.', en: 'They show the date, weekday, month, sunrise, sunset and star time.' },
  },
  {
    id: 'backBezel',
    name: { ko: '뒤 베젤', en: 'Rear bezel' },
    body: { ko: '뒤 유리를 물고 케이스에 끼우는 테두리입니다.', en: 'The rim that holds the rear crystal and fits onto the case.' },
  },
  {
    id: 'backGlass',
    name: { ko: '뒤 유리', en: 'Rear crystal' },
    body: { ko: '뒷면의 다이얼을 덮는 사파이어 유리입니다.', en: 'The sapphire crystal over the rear dial.' },
  },
] as const satisfies readonly LayerInfo[];

export type LayerId = (typeof LAYERS)[number]['id'];

/** 제자리에 남아 나머지가 앞뒤로 멀어지는 기준 층. */
export const ANCHOR: LayerId = 'train';

const BY_ID: Readonly<Record<string, LayerId>> = {
  frontSapphire: 'frontGlass', frontBezel: 'frontBezel', backBezel: 'backBezel', backSapphire: 'backGlass',
  crown: 'case', handMinutePost: 'frontHands',
  frontDialPlate: 'frontDial', frontRomanNumerals: 'frontDial', frontChapterRing: 'frontDial', worldTimeDisc: 'frontDial',
  backDialPlate: 'backDial',
  frontPlate: 'frontPlate', centerTube: 'frontPlate', backPlate: 'backPlate', tourbillonRearCock: 'backPlate',
  astroBridge: 'astro', chronoBridge: 'chronograph', chronoWheelBridge: 'chronograph',
  alarmBridge: 'alarm', alarmTrainBridge: 'alarm', strikingBridge: 'striking', stemCock: 'winding',
  centerBridge: 'train', trainBridge: 'train',
};

/** 앞 플레이트의 바깥쪽 면과 뒤 플레이트의 바깥쪽 면(mm). 이 밖은 다이얼 쪽이다. */
const PLATE_FACE = 14.7;
/** 플레이트 안에서 조금 시작해 앞면의 바늘로 가는 전달 열이 시작되는 높이(mm). */
const FRONT_TRAIN_Z = 12;
/** 리피터·소네리를 제어하는 레버들이 모인 높이(mm). 그 뒤는 드럼과 해머다. */
const CONTROL_Z = 9.6;

/** 부품이 드는 층. min·max는 조립된 시계에서 부품이 차지하는 앞뒤 자리다. */
export function layerOf({ id, groupId }: Pick<PartEntry, 'id' | 'groupId'>, min: number, max: number): LayerId {
  if (BY_ID[id]) return BY_ID[id];
  if (/^front.*Hand$/.test(id)) return 'frontHands';
  if (/^back.*Hand$/.test(id)) return 'backHands';
  if (groupId === 'case') return 'case';
  if (/^heb[A-Zr]/.test(id)) return 'hebrew';
  if (min > PLATE_FACE || (/^hand.*Train$/.test(id) && min > FRONT_TRAIN_Z)) return 'frontDisplays';
  if (/^(astro|equation)/.test(id)) return 'astro';
  if (max < -PLATE_FACE || /^zone/.test(id)) return 'backDisplays';
  if (/^(tourbillon(?!Cock)|incabloc|balanceWheel|hairspring|escapeWheel|palletFork)/.test(id)) return 'tourbillon';
  switch (groupId) {
    case 'A': return 'train';
    case 'B': return 'calendar';
    case 'F': return 'chronograph';
    case 'G': return min > CONTROL_Z ? 'repeater' : 'striking';
    case 'H': return 'alarm';
    case 'I': return 'winding';
    default: return 'bridges';
  }
}
