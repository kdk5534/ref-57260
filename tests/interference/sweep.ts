// 작동 도중의 간섭 감사: 자세를 잘게 옮겨 가며 그 사이 움직인 부품이 다른 부품을 파고드는지 본다(테스트 전용)
import { createMaterials } from '../../src/scene/materials';
import { createMovement } from '../../src/movement/assembly';
import { auditSolids, collectSolids, updateSolids, type GroupId, type Penetration, type Solid } from './audit';
import { BEAT_LEAD_KEY } from '../../src/movement/modules/midnightWorks';
import type { MechanismGraph } from '../../src/movement/graph';
import { MotionLog, classify } from './rules';
import { PoseRig } from './poses';

/** 8자세 감사가 따로 보는, 걸음마다 형상이 바뀌거나 늘 같은 자리에서 도는 무거운 부품. */
const COVERED_BY_POSES = /ainspring|^barrel[AB]\b|^(striking|alarm)Barrel\b/;

/** 자세를 옮기는 장치. look을 부를 때마다 앞선 look 뒤로 움직인 부품만 감사한다. */
export class Sweep {
  readonly rig: PoseRig;
  private readonly movement = createMovement(createMaterials());
  private readonly evaluate: MechanismGraph['evaluate'];
  /** 마지막으로 그래프에 들어간 설정. */
  private state: Record<string, unknown> = {};
  private readonly solids: Solid[];
  private readonly keys = new Map<Solid, string>();
  private readonly motion = new MotionLog();
  private readonly found = new Map<string, { p: Penetration; label: string; geometric: boolean }>();

  /** groups에 든 기능 그룹의 부품이 움직인 쌍만 본다. 케이스는 'case'를 넣을 때만 함께 본다. */
  constructor(private readonly groups: readonly GroupId[]) {
    this.rig = new PoseRig(this.movement);
    const { graph } = this.rig.kinematics;
    this.evaluate = graph.evaluate.bind(graph);
    graph.evaluate = (ms, state = {}) => { this.state = state; return this.evaluate(ms, state); };
    const cage = new Set<unknown>();
    this.movement.tourbillon.group.traverse((o) => { cage.add(o); });
    this.solids = collectSolids(this.movement)
      .filter((s) => !cage.has(s.meta.mesh) && !COVERED_BY_POSES.test(s.id) && (groups.includes('case') || s.meta.group !== 'case'));
  }

  /** 지금 설정 그대로, 시각만 박자로 나누지 않은 ms(UTC)로 옮긴다. 박자보다 빨리 움직이는 기구를 잘게 볼 때 쓴다. */
  at(ms: number): void {
    this.evaluate(ms - this.rig.app.engine.setMs, { ...this.state, [BEAT_LEAD_KEY]: 0 });
  }

  /** 지금 자세를 감사한다. record면 함께 도는 부품을 가려낼 기록에도 남기고, later에 맞는 부품의 움직임은 다음 감사로 미룬다. */
  look(label: string, record = false, later?: RegExp): void {
    updateSolids([this.movement.group, this.movement.caseGroup], this.solids);
    if (record) this.motion.record(this.solids);
    const moved = new Set<Solid>();
    for (const s of this.solids) {
      if (later?.test(s.id) && this.keys.has(s)) continue;
      if (this.keys.has(s) && s.stateKey !== this.keys.get(s) && this.groups.includes(s.meta.group)) moved.add(s);
      this.keys.set(s, s.stateKey);
    }
    if (moved.size === 0) return;
    for (const p of auditSolids(this.solids, { only: moved })) {
      const key = `${p.a.id} | ${p.b.id}`;
      const known = this.found.get(key);
      if (!known || known.p.depth < p.depth) this.found.set(key, { p, label, geometric: classify(p, { motion: null }) !== null });
    }
  }

  /** 의도된 물림(압입·체결, 내내 한 몸으로 돈 쌍)을 뺀 충돌. */
  collisions(): string[] {
    return [...this.found].filter(([, f]) => !f.geometric && classify(f.p, { motion: this.motion, skipGeometric: true }) === null)
      .map(([key, f]) => `${key} 깊이 ${f.p.depth.toFixed(3)} (${f.label})`);
  }
}
