// 하드웨어가 고정된 판에 실제로 받쳐지는지(축의 베어링 2개, 나사 끝의 살, 스터드·필러의 뿌리, 브릿지의 체결) 재는 감사 도구(테스트 전용)
import * as THREE from 'three';
import type { MovementHandle } from '../../src/movement/assembly';
import { SCREW_SIZES } from '../../src/geometry/hardware';
import type { Solid } from './audit';

/** 받침 없이 떠 있는 자리 하나. */
export interface Unsupported {
  kind: 'arbor' | 'jewel' | 'screw' | 'stud' | 'steadyPin' | 'pillar' | 'bridge' | 'part';
  owner: string;
  detail: string;
  x: number; y: number; z: number;
}

/** 맞닿은 것으로 보는 틈(mm). */
const TOUCH = 0.03;
/** 베어링으로 보는 축과 구멍 사이의 반지름 틈(mm). */
const BEARING_GAP = 0.06;
/** 두 베어링이 이만큼(mm)은 떨어져야 축이 기울지 않는다. */
const BEARING_SPREAD = 0.25;

/**
 * 두 아버가 한 몸으로 도는 축. 각자는 베어링이 하나뿐이지만 사이를 잇는 부품이 둘을 묶는다.
 * 투르비용: 앞 피벗(피니언 아버)과 뒤 피벗(케이지 뒤 아버)이 바깥 케이지로 이어져 앞뒤 코크 사이에 걸린다.
 */
const ONE_ROTOR = new Set(['tourbillonPinion', 'tourbillon']);
/** 배럴 아버의 연장. 한쪽 끝은 배럴 아버에 물려 배럴 쪽 보석이 받치므로 자기 베어링은 하나면 된다. */
const BARREL_EXTENSION = new Set(['barrelA', 'barrelB', 'sonnerieBarrelWheel', 'alarmBarrelWheel']);
/** 나사 축부가 이만큼(mm)은 고정된 살을 물어야 조여진다. 가장 가는 피벗 나사(지름 0.44)의 나사산 두 개 남짓이다. */
const SCREW_BITE = 0.3;
/** 판에 나사로 매단 고정 부품. 나사가 이 살을 물어도 된다. */
const FIXED_PARTS = new Set(['tourbillonFixedWheel']);

/** 크라운·알람 크라운의 스템에 끼워지고 케이스의 스템 구멍이 받치는 부품. */
const STEM_PARTS = ['windingStem', 'windingPinion', 'slidingClutch', 'crown', 'alarmWindingPinion'];

/** 센터 아버의 뒤쪽 피벗을 늘린 축(메시 부품). 위는 센터 아버에 이어지고 아래는 뒤 플레이트 구멍이 잡아 천문 구동 피니언을 싣는다. */
const CENTER_EXTENSION = 'astroCenterArbor';

/** 케이스와 플레이트·브릿지·코크. 여기에 닿은 것만 받쳐진 것으로 본다. */
function isFrame(s: Solid): boolean {
  return s.meta.kind === 'mesh' && (s.meta.group === 'base' || s.meta.group === 'case');
}
const isPost = (s: Solid): boolean => s.meta.kind === 'stud' || s.meta.kind === 'pillar';

/** 무브먼트에 고정된(움직이는 부모에 붙지 않은) 하드웨어와 브릿지의 받침을 모두 확인한다. */
export function findUnsupported(movement: MovementHandle, solids: readonly Solid[]): Unsupported[] {
  const frame = solids.filter(isFrame);
  const posts = solids.filter(isPost);
  const jewels = solids.filter((s) => s.meta.kind === 'jewel');
  const fixed = solids.filter((s) => s.meta.kind === 'mesh' && FIXED_PARTS.has(s.meta.part.id));
  const staticGroup = movement.hardware.staticSet.group;
  const centerOf = (s: Solid): THREE.Vector3 => new THREE.Vector3().applyMatrix4(s.placement);
  const axisOf = (s: Solid): THREE.Vector3 => new THREE.Vector3(0, 0, 1).transformDirection(s.placement);
  const near = (s: Solid, p: THREE.Vector3): boolean => p.x > s.box[0] - 0.1 && p.x < s.box[3] + 0.1
    && p.y > s.box[1] - 0.1 && p.y < s.box[4] + 0.1 && p.z > s.box[2] - 0.1 && p.z < s.box[5] + 0.1;
  const holderAt = (list: readonly Solid[], p: THREE.Vector3, margin = 0): Solid | undefined => (
    list.find((s) => near(s, p) && s.signedDistance(p.x, p.y, p.z) > -margin)
  );
  /** 점 c 둘레 반지름 r인 고리 8점 중 6점 이상이 같은 고정 부품의 살 속이면 그 부품. */
  const collar = (c: THREE.Vector3, r: number): Solid | undefined => frame.find((s) => near(s, c) && Array.from({ length: 8 }, (_, k) => {
    const a = (k / 8) * Math.PI * 2;
    return s.signedDistance(c.x + r * Math.cos(a), c.y + r * Math.sin(a), c.z) > 0;
  }).filter(Boolean).length >= 6);

  const out: Unsupported[] = [];
  const report = (kind: Unsupported['kind'], owner: string, detail: string, p: THREE.Vector3): void => {
    out.push({ kind, owner, detail, x: p.x, y: p.y, z: p.z });
  };
  /** 보석이 앉은 고정 부품(샤통이 있으면 샤통 바깥에서 본다). */
  const seatOf = (s: Solid): Solid | undefined => {
    const c = centerOf(s);
    const chaton = solids.find((o) => o.meta.kind === 'chaton' && centerOf(o).distanceTo(c) < 1e-3);
    return collar(c, (chaton ?? s).meta.hardware!.diameter / 2 + 0.05);
  };
  const carried = new Set<string>();

  for (const s of solids) {
    const item = s.meta.hardware;
    if (!item) continue;
    for (const p of [item.owner, ...item.coOwners]) carried.add(p.id);
    if (s.meta.mesh.parent !== staticGroup) continue;
    const c = centerOf(s);
    const axis = axisOf(s);
    const owner = item.owner.id;
    switch (item.kind) {
      case 'arbor': {
        // 베어링 자리의 z를 모은다: 고정 부품에 앉은 끝 보석과, 몸통이 틈 없이 지나는 고정 부품의 구멍.
        const zs: number[] = [];
        for (const side of [1, -1] as const) {
          const end = c.clone().addScaledVector(axis, (side * item.length) / 2);
          if (jewels.some((j) => centerOf(j).distanceTo(end) < 0.3 && seatOf(j))) zs.push(end.z);
        }
        for (let t = -item.length / 2 + 0.1; t < item.length / 2; t += 0.1) {
          const p = c.clone().addScaledVector(axis, t);
          if (collar(p, item.diameter / 2 + BEARING_GAP)) zs.push(p.z);
        }
        const spread = zs.length > 0 ? Math.max(...zs) - Math.min(...zs) : 0;
        if (spread < BEARING_SPREAD && !(zs.length > 0 && (ONE_ROTOR.has(owner) || BARREL_EXTENSION.has(owner)))) report('arbor', owner, `베어링 ${zs.map((z) => z.toFixed(1)).join('·') || '없음'}`, c);
        break;
      }
      case 'jewel':
        if (!seatOf(s)) report('jewel', owner, '보석이 앉을 판이 없다', c);
        break;
      case 'screw': {
        const holders = [...frame, ...posts, ...fixed].filter((o) => o.meta.kind !== 'mesh' || o.meta.part.id !== owner);
        const u = new THREE.Vector3(1, 0, 0).transformDirection(s.placement);
        const v = new THREE.Vector3(0, 1, 0).transformDirection(s.placement);
        let bite = 0;
        for (let t = 0.05; t < SCREW_SIZES[item.screwSize!].length; t += 0.1) {
          const p = c.clone().addScaledVector(axis, -t);
          // 축부 구멍을 뚫어 둔 부품은 축 위가 비어 있으므로 축부 바로 바깥 네 점에서도 본다.
          const around = [0, 1, 2, 3].map((k) => p.clone().addScaledVector(
            k % 2 ? v : u, (k < 2 ? 1 : -1) * (SCREW_SIZES[item.screwSize!].shankRadius + 0.06),
          ));
          if (holderAt(holders, p) || around.every((o) => holderAt(holders, o))) bite += 0.1;
        }
        if (bite < SCREW_BITE - 0.05) report('screw', owner, `나사가 문 살 ${bite.toFixed(1)}mm`, c);
        break;
      }
      case 'stud':
      case 'steadyPin':
        if (!holderAt(frame, c, TOUCH)) report(item.kind, owner, '뿌리가 판에 닿지 않는다', c);
        break;
      case 'pillar':
        for (const side of [1, -1] as const) {
          const end = c.clone().addScaledVector(axis, (side * item.length) / 2);
          // 필러 속은 나사가 지나므로 살 가장자리에서 본다.
          const rim = Array.from({ length: 8 }, (_, k) => end.clone().add(new THREE.Vector3(
            (item.diameter / 2 - 0.05) * Math.cos((k / 8) * Math.PI * 2), (item.diameter / 2 - 0.05) * Math.sin((k / 8) * Math.PI * 2), 0,
          )));
          if (rim.filter((p) => holderAt(frame, p, TOUCH)).length < 6) report('pillar', owner, side > 0 ? '위 끝이 떠 있다' : '아래 끝이 떠 있다', end);
        }
        break;
      default:
    }
  }

  // 플레이트·브릿지끼리는 필러·나사로 이어져 하나의 뼈대가 되어야 한다. 앞 플레이트에서 출발해 닿는 판을 모은다.
  const plates = frame.filter((s) => s.meta.group === 'base');
  const links = solids.filter((s) => (s.meta.kind === 'pillar' || s.meta.kind === 'screw') && s.meta.mesh.parent === staticGroup)
    .map((s) => {
      const c = centerOf(s);
      const axis = axisOf(s);
      const item = s.meta.hardware!;
      const ends = item.kind === 'pillar'
        ? [1, -1].flatMap((side) => [0, 1, 2, 3].map((k) => c.clone().addScaledVector(axis, (side * item.length) / 2)
          .add(new THREE.Vector3(Math.cos(k * 1.57), Math.sin(k * 1.57), 0).multiplyScalar(item.diameter / 2 - 0.05))))
        : [c.clone().addScaledVector(axis, 0.1 - SCREW_SIZES[item.screwSize!].length)];
      const held = new Set(ends.map((p) => holderAt(plates, p, TOUCH)).filter((p): p is Solid => !!p).map((p) => p.meta.part.id));
      if (item.kind === 'screw') held.add(item.owner.id);
      return held;
    });
  const joined = new Set(['frontPlate']);
  for (let grown = true; grown;) {
    grown = false;
    for (const l of links) {
      if (l.size < 2 || ![...l].some((id) => joined.has(id))) continue;
      for (const id of l) if (!joined.has(id) && plates.some((p) => p.meta.part.id === id)) { joined.add(id); grown = true; }
    }
  }
  for (const p of plates) {
    const id = p.meta.part.id;
    // 센터 튜브는 앞 플레이트에 압입된 관이라 나사가 없다.
    if (!joined.has(id) && id !== 'centerTube') report('bridge', id, '다른 판에 체결되지 않았다', centerOf(p));
  }

  // 하드웨어를 스스로 갖지 않은 부품은 다른 부품의 축에 끼워져 있어야 한다: 원점이 아버·스터드·핀·나사·센터 튜브의 축 위에 있고
  // 그 축이 부품의 높이를 지난다(스프링은 원점이 고정단이다). 다이얼 표시 부품은 다이얼 쪽 관에, 스템 묶음은 케이스 구멍에 꽂힌다.
  const shafts = solids.filter((s) => s.meta.hardware && ['arbor', 'stud', 'steadyPin', 'screw'].includes(s.meta.kind)
    && Math.abs(axisOf(s).z) > 0.99);
  const tube = solids.filter((s) => s.meta.part.id === 'centerTube' || s.meta.part.id === CENTER_EXTENSION);
  const objects = new Set(movement.parts.map((p) => p.object));
  const elsewhere = new Set([...movement.dials.parts.map((p) => p.id), ...STEM_PARTS, CENTER_EXTENSION]);
  for (const part of movement.parts) {
    if (part.groupId === 'base' || part.groupId === 'case' || carried.has(part.id) || elsewhere.has(part.id)) continue;
    let parent = part.object.parent;
    while (parent && !objects.has(parent)) parent = parent.parent;
    if (parent) continue;
    const own = solids.filter((s) => s.meta.kind === 'mesh' && s.meta.part === part);
    const zLow = Math.min(...own.map((s) => s.box[2]));
    const zHigh = Math.max(...own.map((s) => s.box[5]));
    const o = part.object.getWorldPosition(new THREE.Vector3());
    const held = [...shafts, ...tube].some((s) => Math.hypot((s.box[0] + s.box[3]) / 2 - o.x, (s.box[1] + s.box[4]) / 2 - o.y) < 0.05
      && s.box[2] < zHigh && s.box[5] > zLow);
    if (!held) report('part', part.id, '축·스터드·핀에 끼워져 있지 않다', o);
  }
  return out;
}
