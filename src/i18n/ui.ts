// 제어판(ui/panel.ts) 전용 한국어/English 문자열 딕셔너리
import { getLang } from '../core/i18n';

export const UI_KO = {
  panelTitle: 'REF. 57260 제어반',

  sectionView: '뷰',
  viewFront: '앞면',
  viewBack: '뒷면',
  viewSide: '측면',
  movement: '무브먼트',
  viewTourbillon: '투르비용',
  labelCase: '케이스',
  labelDial: '다이얼',
  labelExploded: '분해 뷰',
  partInfo: '부품 정보',

  sectionCutaway: '단면',
  cutawayToggle: '단면 ON/OFF',
  labelAzimuth: '방위각',
  labelElevation: '고도각',
  labelOffset: '오프셋',
  flipNormal: '법선 반전',
  showGizmo: '기즈모 표시',

  sectionGroups: '기구 그룹',
  labelSolo: '솔로',
  groupAll: '전체',
  groupA: 'A 시각 트레인',
  groupB: 'B 퍼페추얼 캘린더',
  groupC: 'C 히브리력',
  groupD: 'D 천문',
  groupE: 'E 이퀘이션',
  groupF: 'F 크로노그래프',
  groupG: 'G 차임·소네리',
  groupH: 'H 알람',
  groupI: 'I 파워리저브',
  showPlatesBridges: '플레이트·브릿지 표시',

  sectionQuality: '품질',
  qualityLow: '저품질',
  qualityHigh: '고품질',
  hintReload: '변경 시 새로고침된다.',

  sectionLanguage: '언어',
  langKo: '한국어',
  langEn: 'English',

  sectionTime: '시간',
  syncRealTime: '실시간 동기화',
  labelCrown: '크라운',
  crownWind: '감기',
  crownSetZone: '제2시간대',
  crownSetTime: '시간조정',
  toggle: '전환',
  labelMinutes: '분 조정',
  hebrewWarning: '히브리력 프로그램 휠 유효 범위 밖(재조정 필요)',

  sectionMainsprings: '태엽(파워리저브)',
  striking: '타격',
  alarm: '알람',
  wind5Turns: '감기 5턴',
  stopped: '정지됨',

  sectionChronograph: '크로노그래프',
  start: '시작',
  stop: '정지',
  split: '스플릿',
  reset: '리셋',
  labelElapsed: '경과',

  sectionSonnerie: '소네리',
  modeGrande: '그랑드',
  modePetite: '쁘띠트',
  modeSilence: '사일런스',
  nightSilence: '야간 무음(22~08시)',
  playRepeater: '미닛 리피터 재생',

  secretHatch: '비밀 해치',
  hintOpenHatch: '해치를 열어야 알람을 조작할 수 있다.',
  alarmOn: '알람 켜짐',
  alarmOff: '알람 꺼짐',
  labelAlarmTime: '알람 시각',
  soundPlain: '일반',
  soundCarillon: '캐리용',

  sectionCities: '도시',
  labelOwner: '오너',
  labelSecondTimeZone: '제2시간대',

  sectionSound: '사운드',
  labelVolume: '음량',
  mute: '음소거',
} as const;

export const UI_EN: Record<UIKey, string> = {
  panelTitle: 'REF. 57260 Control Panel',

  sectionView: 'View',
  viewFront: 'Front',
  viewBack: 'Back',
  viewSide: 'Side',
  movement: 'Movement',
  viewTourbillon: 'Tourbillon',
  labelCase: 'Case',
  labelDial: 'Dial',
  labelExploded: 'Exploded',
  partInfo: 'Part info',

  sectionCutaway: 'Cross-section',
  cutawayToggle: 'Cross-section ON/OFF',
  labelAzimuth: 'Azimuth',
  labelElevation: 'Elevation',
  labelOffset: 'Offset',
  flipNormal: 'Flip normal',
  showGizmo: 'Show gizmo',

  sectionGroups: 'Mechanism groups',
  labelSolo: 'Solo',
  groupAll: 'All',
  groupA: 'A Going train',
  groupB: 'B Perpetual calendar',
  groupC: 'C Hebrew calendar',
  groupD: 'D Astronomy',
  groupE: 'E Equation',
  groupF: 'F Chronograph',
  groupG: 'G Chiming/Sonnerie',
  groupH: 'H Alarm',
  groupI: 'I Power reserve',
  showPlatesBridges: 'Show plates & bridges',

  sectionQuality: 'Quality',
  qualityLow: 'Low',
  qualityHigh: 'High',
  hintReload: 'Reloads on change.',

  sectionLanguage: 'Language',
  langKo: '한국어',
  langEn: 'English',

  sectionTime: 'Time',
  syncRealTime: 'Sync to real time',
  labelCrown: 'Crown',
  crownWind: 'Wind',
  crownSetZone: 'Second zone',
  crownSetTime: 'Set time',
  toggle: 'Toggle',
  labelMinutes: 'Minutes',
  hebrewWarning: 'Hebrew calendar program wheel out of valid range (needs resetting)',

  sectionMainsprings: 'Mainsprings (power reserve)',
  striking: 'Striking',
  alarm: 'Alarm',
  wind5Turns: 'Wind 5 turns',
  stopped: 'Stopped',

  sectionChronograph: 'Chronograph',
  start: 'Start',
  stop: 'Stop',
  split: 'Split',
  reset: 'Reset',
  labelElapsed: 'Elapsed',

  sectionSonnerie: 'Sonnerie',
  modeGrande: 'Grande',
  modePetite: 'Petite',
  modeSilence: 'Silence',
  nightSilence: 'Night silence (22:00–08:00)',
  playRepeater: 'Play minute repeater',

  secretHatch: 'Secret hatch',
  hintOpenHatch: 'Open the hatch to operate the alarm.',
  alarmOn: 'Alarm on',
  alarmOff: 'Alarm off',
  labelAlarmTime: 'Alarm time',
  soundPlain: 'Plain',
  soundCarillon: 'Carillon',

  sectionCities: 'Cities',
  labelOwner: 'Owner',
  labelSecondTimeZone: 'Second time zone',

  sectionSound: 'Sound',
  labelVolume: 'Volume',
  mute: 'Mute',
};

export type UIKey = keyof typeof UI_KO;

/** 현재 언어(core/i18n.ts의 getLang())에 맞는 UI 문자열을 돌려준다. */
export function t(key: UIKey): string {
  return getLang() === 'ko' ? UI_KO[key] : UI_EN[key];
}
