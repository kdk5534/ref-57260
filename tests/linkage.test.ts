// 그래프가 힘을 넘긴다고 하는 이음매마다 부품이 실제로 닿아 있는지, 축에 실린 부품이 가는 피벗이 아니라 몸통에 앉는지 재는 게이트(Q9f④d)
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { PoseRig, BASE, REFERENCE_TIME } from './interference/poses';
import { collectSolids, updateSolids, type Solid } from './interference/audit';

/** 이만큼(mm)까지 떨어진 것은 닿은 것으로 본다. 이와 클릭의 놀음, 구멍과 축 사이의 틈이다. */
const TOUCH = 0.06;

const movement = createMovement(createMaterials());
const rig = new PoseRig(movement);
rig.settle({ ...BASE, now: REFERENCE_TIME }, 12, 0.05);
const solids = collectSolids(movement);
updateSolids([movement.group, movement.caseGroup], solids);

const nodes = rig.kinematics.graph.sorted();
const byId = new Map(nodes.map((n) => [n.id, n]));
const owners = new Map(nodes.flatMap((n) => (n.object ? [[n.object, n.id] as const] : [])));

/** 노드마다 그 노드가 돌리는 물리 부품들과, 여러 부품을 꿰는 축들. */
const bodies = new Map<string, Solid[]>();
const shafts: Solid[] = [];
for (const s of solids) {
  if ((s.meta.kind === 'arbor' && s.meta.mesh.parent === movement.hardware.staticSet.group) || s.id.startsWith('astroCenterArbor')) {
    shafts.push(s);
    continue;
  }
  let at: THREE.Object3D | null = s.meta.mesh;
  while (at && !owners.has(at)) at = at.parent;
  if (at) bodies.set(owners.get(at)!, [...(bodies.get(owners.get(at)!) ?? []), s]);
}

const v = new Float64Array(3);
/** a의 꼭짓점에서 b의 면까지 가장 가까운 거리. cap보다 멀면 cap이다. */
function vertexGap(a: Solid, b: Solid, cap: number): number {
  let best = cap;
  for (let i = 0; i < a.index.pos.length / 3; i += 1) {
    a.worldVertex(i, v);
    const [x, y, z] = v;
    if (x < b.box[0] - best || x > b.box[3] + best || y < b.box[1] - best || y > b.box[4] + best || z < b.box[2] - best || z > b.box[5] + best) continue;
    best = Math.min(best, Math.max(0, -b.signedDistance(x, y, z)));
    if (best === 0) break;
  }
  return best;
}
const touching = (A: readonly Solid[], B: readonly Solid[]): boolean => A.some((a) => B.some((b) => (
  a.box[0] < b.box[3] + TOUCH && a.box[3] > b.box[0] - TOUCH && a.box[1] < b.box[4] + TOUCH && a.box[4] > b.box[1] - TOUCH
  && a.box[2] < b.box[5] + TOUCH && a.box[5] > b.box[2] - TOUCH
  && (vertexGap(a, b, TOUCH) < TOUCH || vertexGap(b, a, TOUCH) < TOUCH)
)));

/** 끝을 맞대고 이어진 축은 한 축이다. */
const shaftGroup = shafts.map((_, i) => i);
shafts.forEach((a, i) => shafts.forEach((b, j) => {
  if (j <= i || shaftGroup[i] === shaftGroup[j] || !touching([a], [b])) return;
  const [from, to] = [shaftGroup[j], shaftGroup[i]];
  shaftGroup.forEach((g, k) => { if (g === from) shaftGroup[k] = to; });
}));
const shaftsOf = (id: string): Set<number> => new Set(shafts.flatMap((s, i) => (touching(bodies.get(id)!, [s]) ? [shaftGroup[i]] : [])));

/** 부품이 없는 노드(계산용 마디)를 지나 실제 부품이 있는 입력까지 거슬러 간다. */
function sources(id: string, seen = new Set<string>()): string[] {
  if (seen.has(id)) return [];
  seen.add(id);
  return bodies.has(id) ? [id] : byId.get(id)!.inputs.flatMap((i) => sources(i, seen));
}

/** 부품이 다른 부품을 거쳐 힘을 받는 이음매. 디스크의 테나 안쪽 이를 무는 표시 휠과, 레버에 매달린 폴을 미는 스프링이다. */
const THROUGH: Readonly<Record<string, string>> = {
  'hand:hebrewDate:1 < hebDateStar': 'hebrewDisc', 'hand:weekdayInner:1 < calDayStar': 'calDayRing', 'hand:monthInner:1 < calMonthStar': 'calMonthRing',
  'chronoStartHookSpring < chronoCrownLever': 'chronoStartHook', 'chronoResetPawlSpring < chronoCrownLever': 'chronoResetPawl',
  'chronoSplitPawlSpring < chronoSplitLever': 'chronoSplitPawl',
};

/** 기준 자세에서는 떨어져 있다가 때가 되면 닿는 이음매. 닿는 순간의 물림과 힘, 간섭은 저마다의 테스트가 잰다. */
const LATER: readonly { when: string; seams: readonly string[] }[] = [
  {
    when: '자정에 캠이 튕길 때만 핑거가 스타를 민다. 24시간 휠은 자정이 되었는지만 알려 준다(calendarForces, motionSweepMidnight)',
    seams: [
      ...['calDateStar', 'calDayStar'].map((s) => `${s} < calDateFinger`), 'calMonthStar < calMonthTransferFinger', 'calWeekStar < calWeekAdvanceFinger',
      'hebDateStar < hebDayFinger', 'hebMonthStar < hebDayFinger', 'hebMonthStar < hebMonthFinger', 'hebGoldenStar < hebTwinWheel', 'hebYomKippurCam < hebTwinWheel',
      ...['calDateStar', 'calDayStar', 'calMonthStar', 'calWeekStar', 'hebDateStar', 'hebMonthStar', 'hebGoldenStar', 'hebYomKippurCam', 'yearStar']
        .map((s) => `${s} < calTwentyFourHourWheel`),
    ],
  },
  { when: '섣달그믐 자정에만 연도 핑거가 스타를 민다(yearWorks, calendarForces)', seams: ['yearStar < yearFinger'] },
  { when: '짧은 달의 말일에만 폴의 부리가 놓인다(calendarForces, hebrewWorks)', seams: ['calMonthEndBeak < calMonthEndShield', 'hebMonthEndBeak < hebMonthLengthLever'] },
  {
    when: '정각에만 핑거가 시 스타를 밀고, 튀는 스타가 서프라이즈 피스를 친다. 랙의 부리는 치는 도중에 시각이 지나갈 때만 스네일의 벽에 밀린다(energyBudget, motionSweepStriking)',
    seams: ['repHourStar < repQuarterArbor', 'repSurprisePiece < repHourStar', 'repQuarterRackBeak < repQuarterArbor', 'repMinuteRackBeak < repQuarterArbor'],
  },
  {
    when: '리피터를 당기거나 드럼이 돌 때만 훅을 연다(strikeHooks, motionSweepStriking)',
    seams: ['repeaterHooks < repTriggerLever', 'petiteHook < repeaterHooks', 'petiteHook < strikeDrum', 'sonnerieHook < strikeDrum'],
  },
  {
    when: '밤이 되거나 셀렉터를 돌릴 때만 침묵 레버가 드럼과 앵커에 닿는다(strikeSilence, motionSweepSelectors)',
    seams: ['sonNightLever < strikeAnchor', 'sonNightLever < strikeDrumLock', 'sonSilenceLever < sonSilenceRing', 'sonSilenceLever < strikeDrumLock'],
  },
  {
    when: '크로노그래프를 켜거나 스플릿을 누를 때만 물린다(chronoWorks, motionSweepChrono)',
    seams: [
      'chronoMinuteStar < chronoMinuteIdler', 'chronoSplitRoller < chronoCenterWheel', 'chronoSplitRoller < chronoIsolatorRing',
      'chronoTransmissionA < chronoCenterWheel', 'chronoTransmissionA < chronoClutchCarrier', 'chronoIsolatorRing < chronoIsolator',
    ],
  },
  { when: 'C로 돌릴 때만 쐐기가 드럼을 든다. N에서는 드럼이 정지 원판에 앉아 있다(alarmWorks, motionSweepAlarm)', seams: ['alarmDrumHeight < alarmSoundRing'] },
  { when: '차임의 멜로디가 끝날 때만 드럼의 돌기가 시 호출 레버를 민다(alarmCall, motionSweepAlarm)', seams: ['alarmCallLever < alarmDrumHeight', 'alarmCallLever < alarmDrumWheel'] },
];

describe('힘이 지나는 이음매', () => {
  it('그래프의 모든 입력은 맞닿은 이나 레버, 함께 꿰인 축으로 실제로 이어져 있다', () => {
    const apart: string[] = [];
    for (const node of nodes) {
      if (!bodies.has(node.id)) continue;
      for (const input of new Set(node.inputs.flatMap((i) => sources(i)))) {
        if (input === node.id) continue;
        const seam = `${node.id} < ${input}`;
        const via = bodies.get(THROUGH[seam] ?? input)!;
        if (touching(bodies.get(node.id)!, via)) continue;
        const mine = shaftsOf(node.id);
        if (![...shaftsOf(input)].some((s) => mine.has(s))) apart.push(seam);
      }
    }
    expect(apart.sort()).toEqual(LATER.flatMap((l) => l.seams).sort());
  });

  it('축에 실린 부품은 가는 피벗이나 원추가 아니라 몸통에 앉는다', () => {
    const loose: string[] = [];
    for (const shaft of solids.filter((s) => s.meta.kind === 'arbor' || s.meta.kind === 'stud')) {
      const c = new THREE.Vector3().setFromMatrixPosition(shaft.placement);
      if (Math.abs(new THREE.Vector3(0, 0, 1).transformDirection(shaft.placement).z) < 0.99) continue;
      const reach = shaft.meta.hardware!.diameter / 2 + TOUCH;
      for (const s of solids) {
        if (s.meta.kind !== 'mesh' || s.meta.group === 'base' || s.meta.group === 'case') continue;
        const [x0, y0, , x1, y1] = s.box;
        if (x0 > c.x || x1 < c.x || y0 > c.y || y1 < c.y) continue;
        // 축에 붙은 살(허브)이 축과 같은 높이에 있을 때만 그 축에 실린 부품이다. 나머지는 축 위아래를 지나가는 부품이다.
        const hub = { gap: Infinity, bottom: Infinity, top: -Infinity };
        for (let i = 0; i < s.index.pos.length / 3; i += 1) {
          s.worldVertex(i, v);
          if (Math.hypot(v[0] - c.x, v[1] - c.y) > reach) continue;
          hub.gap = Math.min(hub.gap, -shaft.signedDistance(v[0], v[1], v[2]));
          hub.bottom = Math.min(hub.bottom, v[2]);
          hub.top = Math.max(hub.top, v[2]);
        }
        const beside = Math.min(hub.top, shaft.box[5]) - Math.max(hub.bottom, shaft.box[2]) > 0.02;
        if (beside && hub.gap > TOUCH) loose.push(`${s.id} @ ${shaft.id} ${hub.gap.toFixed(3)}`);
      }
    }
    expect(loose).toEqual([]);
  });
});
