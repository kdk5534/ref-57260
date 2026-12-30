// 공 다섯을 안쪽에서 치는 세로 아버 해머와 그 스프링을 조립하고 타격 트레인에 잇는 모듈(그룹 G)
import * as THREE from 'three';
import { WatchMaterials } from '../../scene/materials';
import { bladeGeometry, createFlatPartGeometry } from '../../geometry/flatPart';
import { mergeSolids } from '../../geometry/cageParts';
import { capsuleLoop, discLoop, pathLoops, unionShape } from '../../geometry/outlineUnion';
import type { ChimeGong, GongIndex } from '../../core/striking';
import { MechanismGraph, requireInput, type EvalContext, type MechanismNode } from '../graph';
import type { PartEntry } from '../assembly';
import { jewelSeatZ } from '../hardware';
import { arborBore, springPins, BACK_PLATE_INNER_Z, BRIDGE_FACES, type HardwareSpec } from './hardware';
import { direction, distance, polar, turn, turnLoop, type Loop, type Pt } from './planarContact';
import { ALARM_CONTACTS, ALARM_DRIVE_KEY, ALARM_TAIL_THICKNESS, ALARM_TRACK_Z, alarmHammerSwing, type AlarmDrive } from './alarmPlan';
import {
  camFrame, camTail, CAM_TAIL_WIDTH, CAM_THICKNESS, DRUM_TRACK_Z, HAMMER_CAMS, hammerSwing, PIN_CONTACTS, tailAngle, TAIL_HALF, type PinContact,
} from './strikeContacts';
import { HAMMER_POS, type StrikeDrive } from './strikePlan';

const DEG = Math.PI / 180;
const GONGS: readonly ChimeGong[] = [0, 1, 2, 3, 4];

/** 해머 아버의 보석 반지름(mm). */
export const HAMMER_JEWEL_RADIUS = 0.8;
const HAMMER_BORE = arborBore({ r: HAMMER_JEWEL_RADIUS });

/**
 * 해머 몸(mm). 몸은 제 공 와이어의 높이에 누워, 팔이 아래쪽 공들 위를 지나 와이어 안쪽 면 앞까지 간다. reach는 팔의 가운데가 공의
 * 반지름에서 안쪽으로 물러난 거리, gap은 쉬는 머리와 와이어의 틈이다. 머리는 공 블록 바로 너머(방위 −30°)에서 친다.
 */
const BODY = { below: 0.1, above: 0.35, hub: 0.8, reach: 1.1, width: 0.62, gap: 0.35, headDepth: 1.7, headFrom: -31.7, headTo: -28.3 } as const;
/** 드럼 꼬리의 두께, 허브 반지름, 핀이 닿지 않는 쪽 변까지의 거리(mm). 그쪽은 들릴 때 이웃 해머의 아버로 다가가 얇게 깎는다. */
const TAIL = { thickness: 0.34, hub: 0.68, back: 0.02 } as const;
const CAM_TAIL_CHAMFER = 0.015;

/**
 * 해머마다 뒤꿈치를 사이에 두고 마주 보는 판스프링 두 장. 한 장이 해머를 공 쪽으로 밀고, 다른 한 장이 와이어에 닿기 전에 받아
 * 되돌려 놓는다. 해머는 두 힘이 비기는 자리에서 쉬므로 치고 난 뒤 공에 얹혀 소리를 죽이지 않는다. heel은 뒤꿈치의 방위(rad),
 * drive·check는 두 장의 길이(mm)로, 공·드럼·이웃 아버와 핀을 모두 비켜 가는 배치를 탐색해 얻은 값이다(context-notes Q9f).
 */
export const HAMMER_SPRING = { contact: 1.6, half: 0.4, width: 0.1, thickness: 0.4 } as const;
const HEEL_LENGTH = 1.9;
export interface HammerSpringSite { heel: number; drive: number; check: number }
/** 스프링 두 장이 마주 문 뒤꿈치의 윤곽(아버가 원점). */
export const heelLoop = (heel: number): Loop => capsuleLoop([0, 0], polar(HEEL_LENGTH - HAMMER_SPRING.half, heel), HAMMER_SPRING.half * 2);
/** 아버 at에 선 해머의 뒤꿈치를 누르는 날 하나. side 1은 드는 쪽 옆을 미는 날, −1은 치는 쪽 옆에서 받는 날이다. 원점이 뿌리의 핀이다. */
export function hammerBlade(mats: WatchMaterials, at: Pt, z: number, heel: number, length: number, side: 1 | -1): THREE.Mesh {
  const { contact, half, width, thickness } = HAMMER_SPRING;
  const offset = half + width * 0.3 + 0.01;
  const geometry = bladeGeometry(length, width, thickness).clone();
  // 두 날 모두 가운데가 뒤꿈치에서 먼 쪽으로 휜다.
  if (side < 0) geometry.rotateX(Math.PI);
  const mesh = new THREE.Mesh(geometry, mats.springSteel);
  const root = polar(contact + length, heel);
  mesh.position.set(at[0] + root[0] - side * offset * Math.sin(heel), at[1] + root[1] + side * offset * Math.cos(heel), z);
  mesh.rotation.z = heel + Math.PI;
  return mesh;
}
const SPRING_SITES: readonly HammerSpringSite[] = [
  { heel: -2.3714, drive: 5.442, check: 4.5109 },
  { heel: 2.171, drive: 5.1656, check: 4.4558 },
  { heel: -2.8776, drive: 5.4038, check: 4.744 },
  { heel: -2.4376, drive: 4.6932, check: 4.0558 },
  { heel: 1.8244, drive: 5.857, check: 5.0575 },
];

/** 공 와이어의 자리(mm): 반지름과 무브먼트 좌표의 높이, 단면 반지름. */
export interface GongWire { radius: number; z: number; wire: number }

/** 해머 몸의 윤곽(아버가 원점, 쉬는 자세의 월드 방위)과 와이어에 닿는 각. */
function bodyOutline(gong: ChimeGong, radius: number, wire: number): { loops: Loop[]; touch: number } {
  const at = HAMMER_POS[gong];
  const local = ([x, y]: Pt): Pt => [x - at[0], y - at[1]];
  const start = direction([0, 0], at);
  const home = distance([0, 0], at);
  const reach = radius - BODY.reach;
  const end = -30 * DEG;
  // 팔은 아버에서 2.5mm를 가는 동안 제 반지름으로 옮긴 뒤 공을 따라간다.
  const steps = 16;
  const spine = Array.from({ length: steps + 1 }, (_, i): Pt => {
    const a = start + ((end - start) * i) / steps;
    const u = Math.min(1, ((a - start) * radius) / 2.5);
    return local(polar(home + (reach - home) * u, a));
  });
  const face = radius - wire - BODY.gap;
  const [from, to] = [BODY.headFrom * DEG, BODY.headTo * DEG];
  const arc = (r: number): Pt[] => Array.from({ length: 5 }, (_, i) => polar(r, from + ((to - from) * i) / 4));
  const head = [...arc(face), ...arc(face - BODY.headDepth).reverse()];
  const { heel } = SPRING_SITES[gong];
  // 머리의 바깥 면이 와이어 안쪽 면에 닿을 때까지 돌린 각.
  const outer = (touch: number): number => Math.max(...head.map((p) => distance([0, 0], turn(p, -touch, at))));
  let lo = 0;
  let hi = 0.2;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    // 와이어 다각형의 현이 안쪽으로 들어온 만큼(0.009)의 절반에서 멈춘다.
    if (outer(mid) < radius - wire - 0.0045) lo = mid; else hi = mid;
  }
  return {
    loops: [
      discLoop([0, 0], BODY.hub), ...pathLoops(spine, BODY.width), head.map(local),
      heelLoop(heel),
    ],
    touch: lo,
  };
}

/**
 * 드럼 핀에 들리는 꼬리. 끝은 핀이 미끄러져 빠지는 모서리라 둥글리지 않는다. 곧게 가면 이웃 해머의 아버에 닿는 꼬리는 bend만큼 뒤로
 * 굽혔다가 끝에서만 핀 앞으로 나온다.
 */
export function drumTailLoops(contact: PinContact, bend = 0): Loop[] {
  const { arm } = contact;
  const from = bend > 0 ? arm - 1.05 : 0;
  const spine: Pt[] = [[0, 0], [0.9, bend], [arm - 1.7, bend], [arm - 0.95, -TAIL_HALF / 2 + TAIL.back / 2]];
  return [
    discLoop([0, 0], TAIL.hub),
    ...[[[from, -TAIL_HALF], [arm, -TAIL_HALF], [arm, TAIL.back], [from, TAIL.back]] as Loop, ...(bend > 0 ? pathLoops(spine, 0.3) : [])]
      .map((l) => turnLoop(l, tailAngle(contact))),
  ];
}
/** 알람 드럼 꼬리의 굽힘(mm, 해머 1부터). 3과 4는 해머 2와 3의 아버를 비켜 간다. */
const ALARM_TAIL_BEND = { 1: 0, 2: 0, 3: 0.36, 4: 0.42 } as const;

export interface HammersHandle {
  group: THREE.Group;
  parts: PartEntry[];
  /** 해머 0~4. rotation.z가 들린 각(드는 쪽 +)이다. */
  hammers: THREE.Group[];
  /** 해머가 쉬는 자리에서 와이어까지 도는 각(rad). */
  touches: number[];
  /** 해머를 공 쪽으로 미는 스프링과, 받아서 되돌리는 스프링. */
  drives: THREE.Mesh[];
  checks: THREE.Object3D[];
  hardware: HardwareSpec[];
}

const NOTE_NAMES = ['최저음', '1번 음', '2번 음', '3번 음', '4번 음'] as const;
const LIFTED_BY = [
  '시 축의 캠', '핀 드럼과 알람 드럼, 쿼터·분 축의 캠', '핀 드럼과 알람 드럼', '핀 드럼과 알람 드럼, 쿼터 축의 캠', '핀 드럼과 알람 드럼',
] as const;

export function buildHammers(mats: WatchMaterials, gongs: readonly GongWire[]): HammersHandle {
  const group = new THREE.Group();
  const parts: PartEntry[] = [];
  const hammers: THREE.Group[] = [];
  const touches: number[] = [];
  const drives: THREE.Mesh[] = [];
  const checks: THREE.Object3D[] = [];
  const hardware: HardwareSpec[] = [];
  const add = (id: string, object: THREE.Object3D, nameKo: string, description: string, ex: [number, number, number]): void => {
    group.add(object);
    parts.push({ id, object, nameKo, description, explodeOffset: new THREE.Vector3(...ex), groupId: 'G' });
  };

  for (const gong of GONGS) {
    const { radius, z, wire } = gongs[gong];
    const [x, y] = HAMMER_POS[gong];
    const { loops, touch } = bodyOutline(gong, radius, wire);
    const height = BODY.below + BODY.above;
    const middle = z + (BODY.above - BODY.below) / 2;
    const hammer = new THREE.Group();
    hammer.position.set(x, y, middle);
    const plate = (outline: readonly Loop[], thickness: number, chamfer = 0.03): THREE.BufferGeometry => (
      createFlatPartGeometry(unionShape(outline), thickness, { bore: HAMMER_BORE, chamfer })
    );
    const mount = (geometry: THREE.BufferGeometry, at: number): void => {
      const mesh = new THREE.Mesh(geometry, mats.polishedSteel);
      mesh.position.z = at - middle;
      hammer.add(mesh);
    };
    mount(plate(loops, height), middle);
    if (gong !== 0) {
      mount(plate(drumTailLoops(PIN_CONTACTS[gong]), TAIL.thickness), DRUM_TRACK_Z[gong]);
      mount(plate(drumTailLoops(ALARM_CONTACTS[gong], ALARM_TAIL_BEND[gong]), ALARM_TAIL_THICKNESS), ALARM_TRACK_Z[gong]);
    }
    const cams = HAMMER_CAMS.filter((c) => c.gong === gong);
    for (const c of cams) {
      const { spine, beak } = camTail(c);
      const own = (l: Loop): Loop => turnLoop(l, camFrame(c));
      const arm = [discLoop([0, 0], TAIL.hub), ...pathLoops(spine, CAM_TAIL_WIDTH)].map(own);
      // 부리 끝이 뾰족해 모따기를 줄인다. 팔이 다른 층을 지나면 부리는 팔 밑에 붙은 기둥이다.
      if (c.armZ === c.z) {
        mount(plate([...arm, own(beak)], CAM_THICKNESS, CAM_TAIL_CHAMFER), c.z);
        continue;
      }
      const post = createFlatPartGeometry(unionShape([own(beak)]), c.armZ - c.z + CAM_THICKNESS, { chamfer: CAM_TAIL_CHAMFER });
      mount(mergeSolids([plate(arm, CAM_THICKNESS, CAM_TAIL_CHAMFER), post.translate(0, 0, (c.z - c.armZ) / 2)]), c.armZ);
    }
    add(`hammer${gong}`, hammer, `${NOTE_NAMES[gong]} 해머`,
      `${NOTE_NAMES[gong]} 공을 안쪽에서 치는 해머다. ${LIFTED_BY[gong]}이 세로 아버에 박힌 꼬리를 천천히 들어 올렸다가 놓으면 스프링이 머리를 와이어로 던진다.`,
      [10 + gong * 2, -16, -26 - gong * 2]);
    hammers.push(hammer);
    touches.push(touch);

    // 스프링 한 쌍: 뒤꿈치의 드는 쪽 옆을 미는 날과, 치는 쪽 옆에서 받는 날. 뿌리는 저마다 뒤 플레이트에 선 핀이다.
    const site = SPRING_SITES[gong];
    const drive = hammerBlade(mats, [x, y], middle, site.heel, site.drive, 1);
    const check = hammerBlade(mats, [x, y], middle, site.heel, site.check, -1);
    add(`hammerSpring${gong}`, drive, `${NOTE_NAMES[gong]} 해머 스프링`,
      '들린 해머의 뒤꿈치를 밀어 머리를 공으로 던지는 판스프링이다. 캠과 핀이 이 스프링에 태엽의 힘을 모아 두었다가 한꺼번에 푼다.',
      [14 + gong * 2, -22, -26 - gong * 2]);
    add(`hammerCheck${gong}`, check, `${NOTE_NAMES[gong]} 해머 받침 스프링`,
      '해머가 공을 친 순간 뒤꿈치를 받아 와이어에서 떼어 놓는 판스프링이다. 해머가 공에 얹혀 울림을 죽이지 않게 한다.',
      [6 + gong * 2, -22, -26 - gong * 2]);
    drives.push(drive);
    checks.push(check);

    // 아버는 뒤 플레이트의 보석에 선다. 캠 꼬리가 달린 셋은 해머 브릿지의 구멍을 지나 꼬리 바로 위까지, 나머지는 브릿지 밑면의 보석까지 간다.
    hardware.push({
      kind: 'arbor', owner: `hammer${gong}`, x, y, r: HAMMER_JEWEL_RADIUS,
      zBottom: jewelSeatZ(BACK_PLATE_INNER_Z, 1, HAMMER_JEWEL_RADIUS), bottom: { mount: 'backPlate' },
      ...(cams.length > 0
        ? { zTop: Math.max(...cams.map((c) => c.armZ)) + CAM_THICKNESS / 2 + 0.02, top: 'plain' as const }
        : { zTop: jewelSeatZ(BRIDGE_FACES.hammerBridge[0], -1, HAMMER_JEWEL_RADIUS), top: { mount: 'hammerBridge' } }),
    });
  }
  hardware.push(...springPins(
    parts, GONGS.flatMap((g) => [`hammerSpring${g}`, `hammerCheck${g}`]), HAMMER_SPRING.thickness / 2, BACK_PLATE_INNER_Z,
  ));
  return { group, parts, hammers, touches, drives, checks, hardware };
}

// ────────────────────────────────────────────────────────────────────────────
// 그래프 배선
// ────────────────────────────────────────────────────────────────────────────

/** 알람 드럼이 해머를 든 각. */
export const alarmSwingOf = (gong: GongIndex, touch: number) => (ctx: EvalContext): number => (
  alarmHammerSwing(gong, touch, ctx.state[ALARM_DRIVE_KEY] as AlarmDrive)
);

/** 해머. swing이 태엽의 힘으로 들린 각을 읽고, 놓이면 와이어까지 떨어졌다 돌아온다. */
class HammerNode implements MechanismNode {
  readonly inputs: readonly string[] = [];
  constructor(readonly id: string, private readonly swing: (ctx: EvalContext) => number, readonly object: THREE.Object3D) {}
  evaluate(ctx: EvalContext): number { return this.swing(ctx); }
}

/** 해머의 뒤꿈치에 끝을 댄 스프링. 받침 스프링은 해머가 쉬는 자리를 지나 공 쪽으로 넘어올 때만 밀린다. */
class HammerSpringNode implements MechanismNode {
  readonly inputs: readonly string[];
  private readonly rest: number;

  constructor(
    readonly id: string, private readonly hammerId: string, private readonly gain: number, private readonly check: boolean,
    readonly object: THREE.Object3D,
  ) {
    this.inputs = [hammerId];
    this.rest = object.rotation.z;
  }

  evaluate(ctx: EvalContext): number {
    const swing = requireInput(ctx, this.hammerId, this.id);
    return this.rest + this.gain * (this.check ? Math.min(0, swing) : swing);
  }
}

/** 해머 하나와 그 스프링 한 쌍을 잇는다. */
export function registerHammer(
  graph: MechanismGraph, ids: { hammer: string; drive: string; check: string }, site: HammerSpringSite,
  objects: { hammer: THREE.Object3D; drive: THREE.Object3D; check: THREE.Object3D }, swing: (ctx: EvalContext) => number,
): void {
  graph.add(new HammerNode(ids.hammer, swing, objects.hammer));
  const gain = (length: number): number => -HAMMER_SPRING.contact / length;
  graph.add(new HammerSpringNode(ids.drive, ids.hammer, gain(site.drive), false, objects.drive));
  graph.add(new HammerSpringNode(ids.check, ids.hammer, gain(site.check), true, objects.check));
}

/** 차임 해머와 스프링을 타격 트레인과 알람 드럼의 상태에 잇는다. 둘 가운데 더 든 쪽에 얹혀 있다. */
export function registerHammers(graph: MechanismGraph, handle: HammersHandle): void {
  for (const gong of GONGS) {
    const touch = handle.touches[gong];
    const alarmSwing = alarmSwingOf(gong, touch);
    registerHammer(
      graph, { hammer: `hammer${gong}`, drive: `hammerSpring${gong}`, check: `hammerCheck${gong}` }, SPRING_SITES[gong],
      { hammer: handle.hammers[gong], drive: handle.drives[gong], check: handle.checks[gong] },
      (ctx) => {
        const strike = hammerSwing(gong, touch, ctx.state.strike as StrikeDrive);
        const alarm = alarmSwing(ctx);
        return strike > 0 || alarm > 0 ? Math.max(strike, alarm) : Math.min(strike, alarm);
      },
    );
  }
}
