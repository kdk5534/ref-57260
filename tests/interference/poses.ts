// 간섭 감사용 대표 기구 자세(기준 시각·기어 위상·다른 날짜·크로노·타종·크라운·알람 해치)를 무브먼트에 입히는 헬퍼(테스트 전용)
import type { MovementHandle } from '../../src/movement/assembly';
import { MovementKinematics, type KinematicsInput } from '../../src/movement/kinematics';
import { createAppState } from '../../src/appState';
import { applyFrontHands, applyBackHands } from '../../src/dials/dialBindings';
import { HAMMER_LIFT } from '../../src/movement/modules/strikeContacts';
import { StrikingEngine } from '../../src/core/striking';
import { ALARM_RUN_SECONDS, STRIKING_RUN_SECONDS } from '../../src/core/timeEngine';

/** 자세 하나의 입력. now는 엔진에 맞출 시각이다. */
export type PoseInput = Omit<
  KinematicsInput, 'trainMs' | 'setMs' | 'chronograph' | 'elapsedSeconds' | 'dtSeconds' | 'displayTimeZone' | 'secondTimeZone'
> & { now: Date };

/** 무브먼트 하나를 자세에서 자세로 옮기는 장치. 자세는 POSES 순서대로만 입힌다(결정적). */
export class PoseRig {
  readonly kinematics: MovementKinematics;
  readonly app = createAppState();
  private elapsed = 100;
  /** 타격 트레인이 지금까지 돈 시간(초). 타격 태엽은 이만큼 더 풀려 있다. */
  private struck = 0;
  /** 알람 드럼이 지금까지 돈 시간(초). */
  private rung = 0;

  constructor(readonly movement: MovementHandle) {
    this.kinematics = new MovementKinematics(movement);
  }

  /** 같은 입력으로 dt씩 steps번 돌려 레버 전환·이징을 끝낸 뒤 바늘·케이스 조작부를 맞춘다. */
  settle({ now, ...input }: PoseInput, steps = 12, dt = 0.05): void {
    const { engine } = this.app;
    engine.setTime(now);
    for (let i = 0; i < steps; i++) {
      this.elapsed += dt;
      this.struck += this.kinematics.strikingDemand(dt, this.elapsed);
      this.rung += this.kinematics.alarmDemand(dt);
      this.kinematics.update({
        ...input, strikingWind: input.strikingWind - this.struck / STRIKING_RUN_SECONDS,
        alarmWind: input.alarmWind - this.rung / ALARM_RUN_SECONDS, trainMs: engine.trainMs, setMs: engine.setMs, chronograph: this.app.chrono, elapsedSeconds: this.elapsed, dtSeconds: dt,
        displayTimeZone: this.app.ownerCity.timeZone, secondTimeZone: this.app.secondCity.timeZone,
      });
    }
    this.applyHands();
    this.movement.caseExterior.setPose({
      crownPosition: input.crownPosition, alarmHatchOpen: this.hatchOpen,
    }, Infinity);
  }

  hatchOpen = false;

  applyHands(): void {
    const k = this.kinematics;
    applyFrontHands(this.movement.dials.front, { driven: k.drivenHands });
    applyBackHands(this.movement.dials.back, {
      app: this.app, driven: k.drivenHands, calendar: k.calendarReadout, astro: k.astroReadout,
    });
  }

  /** 캠이나 핀이 들지 않은 해머를 한 프레임 동안 angle(해머 번호)에 세운다. */
  hammersAt(angle: (gong: number) => number, input: PoseInput): void {
    const { graph } = this.kinematics;
    const nodes = [0, 1, 2, 3, 4].map((gong) => graph.node(`hammer${gong}`)!);
    nodes.forEach((node, gong) => graph.replace({
      id: node.id, inputs: node.inputs, object: node.object, evaluate: (ctx) => node.evaluate(ctx) || angle(gong),
    }));
    this.settle(input, 1, 0.05);
    for (const node of nodes) graph.replace(node);
  }
}

/** 기준 입력: 2026-12-14 12:17:42.25 KST, 태엽 0.8·0.6·0.5, 크라운 감기 위치, 그랑 소네리, 알람 꺼짐. */
export const REFERENCE_TIME = new Date('2026-12-14T03:17:42.250Z');
export const BASE: PoseInput = {
  now: REFERENCE_TIME, running: true, movementWind: 0.8, strikingWind: 0.6, alarmWind: 0.5, wound: { movement: 0, striking: 0, alarm: 0 },
  crownPosition: 'winding', sonnerieMode: 'grande', nightSilence: true, alarmHour: 7, alarmMinute: 0, alarmEnabled: false, alarmSound: 'plain',
};
const at = (base: Date, seconds: number): Date => new Date(base.getTime() + seconds * 1000);

export interface PoseDef {
  id: string;
  nameKo: string;
  /** 왜 골랐는지(context-notes 표에 그대로 옮긴다). */
  reason: string;
  apply(rig: PoseRig): void;
}

/**
 * 감사 자세 목록. 첫 자세(P0)가 기준이고, 나머지는 P0에서 움직인 부품이 낀 쌍만 다시 본다.
 * 순서대로 입혀야 한다(크로노·태엽 래칫처럼 앞 상태를 이어받는 값이 있다).
 */
export const POSES: readonly PoseDef[] = [
  {
    id: 'P0',
    nameKo: '기준(평상 작동)',
    reason: '앱이 처음 그리는 상태와 같은 평상 작동. 기어 위상·바늘·태엽이 키네마틱스로 맞춰진 뒤라 생성 직후(위상 미적용) 상태보다 실제 화면에 가깝다.',
    apply: (rig) => rig.settle(BASE),
  },
  {
    id: 'P0+2.5s',
    nameKo: '기준 + 2.5초',
    reason: '투르비용 피니언·4번 휠 맞물림 한 피치 주기(7.5초)의 1/3. 이 끝끼리 겹침이 위상에 따라 변하는지 본다.',
    apply: (rig) => rig.settle({ ...BASE, now: at(REFERENCE_TIME, 2.5) }),
  },
  {
    id: 'P0+5s',
    nameKo: '기준 + 5초',
    reason: '같은 주기의 2/3 위상. 탈진기·밸런스·초침도 다른 자리로 간다.',
    apply: (rig) => rig.settle({ ...BASE, now: at(REFERENCE_TIME, 5) }),
  },
  {
    id: 'P1',
    nameKo: '다른 날짜·시각·태엽',
    reason: '2027-03-30 22:48:13.4 KST(31일 달 말, 야간 침묵 구간, 느린 휠 위상이 모두 다른 자리), 태엽 0.3·0.2·0.1로 메인스프링 형상이, 세 배럴을 감은 만큼 래칫과 감기 트레인 위상이 바뀐다.',
    apply: (rig) => rig.settle({
      ...BASE, now: new Date('2027-03-30T13:48:13.400Z'), movementWind: 0.3, strikingWind: 0.2, alarmWind: 0.1,
      wound: { movement: 1.27, striking: 0.61, alarm: 0.83 },
    }),
  },
  {
    id: 'P2',
    nameKo: '크로노 작동 + 스플릿',
    reason: '클러치가 물리고 브레이크가 풀리며 라트라팡트 집게가 닫히고 컬럼 휠 3개가 돈다. 크로노 바늘 4개도 0에서 벗어난다. 크라운을 거꾸로 돌려 전환 요크가 타격 쪽에 서 있다.',
    apply: (rig) => {
      const c = rig.app.chrono;
      c.press();
      c.tick(1897.3);
      c.split();
      c.tick(4.6);
      rig.settle({ ...BASE, wound: { movement: 1.27, striking: 1.14, alarm: 0.83 } });
    },
  },
  {
    id: 'P3',
    nameKo: '미닛 리피터 도중(해머 타격 순간)',
    reason: '12시 17분을 치는 리피터가 세 랙을 떨어뜨리고 시 축이 셋째 타를 놓은 순간. 알람 드럼도 카리용을 치는 중이고, 해머 다섯이 모두 공에 닿는 각에 있다.',
    apply: (rig) => {
      const c = rig.app.chrono;
      // 정지 → 귀령을 누르고 스플릿도 푼다.
      c.press();
      c.press();
      c.split();
      rig.settle(BASE);
      const k = rig.kinematics;
      k.triggerRepeater(1);
      const ringing: PoseInput = { ...BASE, alarmEnabled: true, alarmSound: 'carillon' };
      rig.settle(ringing, 12, 0.1);
      k.releaseAlarm();
      rig.settle(ringing, 29, 0.105);
      rig.hammersAt((gong) => -rig.movement.hammerWorks.touches[gong], ringing);
    },
  },
  {
    id: 'P3b',
    nameKo: '소네리 도중(해머 들림)',
    reason: '12시 15분 소네리의 핀 드럼이 첫 두 음을 지나는 중. 해머 다섯이 모두 끝까지 들린 각이라 꼬리·스프링 쪽 간섭을 본다.',
    apply: (rig) => {
      rig.kinematics.triggerSonnerie(new StrikingEngine().update(at(REFERENCE_TIME, -1000), REFERENCE_TIME, 'Asia/Seoul'));
      rig.settle(BASE, 20, 0.1);
      rig.hammersAt(() => HAMMER_LIFT, BASE);
    },
  },
  {
    id: 'P4',
    nameKo: '크라운 당김·알람 해치 열림·셀렉터 반대편',
    reason: '시각 설정 위치(요크·세팅 레버·슬라이딩 클러치 전환, 크라운 1.2mm 당김), 알람 해치 열림(알람 크라운 2.6mm 돌출), 소네리 침묵·쁘띠·카리용 셀렉터, 알람 켜짐 22:30.',
    apply: (rig) => {
      // 앞 자세의 타종 시퀀스(가장 긴 리피터도, 한 바퀴를 도는 알람도 1분 안쪽)가 끝나도록 2분을 흘린 뒤 조작부를 바꾼다.
      rig.settle(BASE, 4, 30);
      rig.hatchOpen = true;
      rig.settle({
        ...BASE, crownPosition: 'setting', sonnerieMode: 'silence', nightSilence: false, alarmHour: 22, alarmMinute: 30, alarmEnabled: true, alarmSound: 'carillon',
      }, 40, 0.1);
    },
  },
];
