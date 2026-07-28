// 노드 DAG를 위상 정렬해 프레임마다 노드당 1회씩만 평가하는 메커니즘 그래프.
import type { EvalContext, MechanismNode, OutputChannel } from './types';
import { GearNode } from './gearNode';
import { SourceNode } from './sourceNode';
import { lcmInt, mulRational, type Rational } from './rational';

const DEFAULT_CHANNEL: OutputChannel = 'rotation.z';

function applyOutput(node: MechanismNode, value: number): void {
  const obj = node.object;
  if (!obj) return;
  switch (node.channel ?? DEFAULT_CHANNEL) {
    case 'rotation.x': obj.rotation.x = value; break;
    case 'rotation.y': obj.rotation.y = value; break;
    case 'rotation.z': obj.rotation.z = value; break;
    case 'position.x': obj.position.x = value; break;
    case 'position.y': obj.position.y = value; break;
    case 'position.z': obj.position.z = value; break;
  }
}

const EMPTY_STATE: Record<string, unknown> = {};

export class MechanismGraph {
  private readonly nodes = new Map<string, MechanismNode>();
  private order: MechanismNode[] | null = null;
  private readonly out = new Map<string, number>();
  private readonly ctx: EvalContext = { epochMs: 0, out: this.out, state: EMPTY_STATE };

  add(node: MechanismNode): this {
    if (this.nodes.has(node.id)) throw new Error(`MechanismGraph: 노드 id 중복 '${node.id}'`);
    this.nodes.set(node.id, node);
    this.order = null;
    return this;
  }

  /**
   * 이미 있는 노드를 같은 id의 새 노드로 갈아 끼운다.
   * 캠 프로파일이 바뀌면(오너 도시 변경 → 일출·일몰 캠 교체) LUT를 다시 구워야 하는데
   * CamFollowerNode는 생성 시점에 LUT를 굽기 때문에 노드 자체를 교체한다.
   */
  replace(node: MechanismNode): this {
    if (!this.nodes.has(node.id)) {
      throw new Error(`MechanismGraph: 교체할 노드 '${node.id}'가 없다`);
    }
    this.nodes.set(node.id, node);
    this.order = null;
    return this;
  }

  get size(): number {
    return this.nodes.size;
  }

  node(id: string): MechanismNode | undefined {
    return this.nodes.get(id);
  }

  /** 위상 정렬 순서. 처음 호출 때 계산해 캐시하고, 노드가 추가되면 무효화된다. */
  sorted(): readonly MechanismNode[] {
    if (this.order) return this.order;
    const order: MechanismNode[] = [];
    // 1 = 방문 중(스택 위), 2 = 완료.
    const mark = new Map<string, 1 | 2>();
    const stack: string[] = [];
    const visit = (id: string): void => {
      const m = mark.get(id);
      if (m === 2) return;
      if (m === 1) {
        const from = stack.indexOf(id);
        throw new Error(`MechanismGraph: 순환 감지 — ${[...stack.slice(from), id].join(' → ')}`);
      }
      const node = this.nodes.get(id);
      if (!node) throw new Error(`MechanismGraph: 노드 '${id}'가 없다`);
      mark.set(id, 1);
      stack.push(id);
      for (const dep of node.inputs) {
        if (!this.nodes.has(dep)) {
          throw new Error(`MechanismGraph: 노드 '${id}'의 입력 '${dep}'가 그래프에 없다`);
        }
        visit(dep);
      }
      stack.pop();
      mark.set(id, 2);
      order.push(node);
    };
    for (const id of this.nodes.keys()) visit(id);
    this.order = order;
    return order;
  }

  /**
   * 전 노드를 평가하고 출력 캐시를 돌려준다.
   * 반환 맵은 그래프 내부 버퍼라 다음 evaluate에서 덮어써진다.
   */
  evaluate(epochMs: number, state: Record<string, unknown> = EMPTY_STATE): ReadonlyMap<string, number> {
    const order = this.sorted();
    this.out.clear();
    this.ctx.epochMs = epochMs;
    this.ctx.state = state;
    for (const node of order) {
      const value = node.evaluate(this.ctx);
      this.out.set(node.id, value);
      applyOutput(node, value);
    }
    return this.out;
  }

  /**
   * 소스에서 도달 가능한 기어 노드들의 "시간당 회전수" 분모 LCM(시간).
   * 각 기어의 회전수는 유리수이므로 이 시간마다 전 기어가 정수 바퀴를 돌아 위상이 정확히 반복된다.
   * 기어 외 노드(캠/점퍼 등)에서는 유리수 회전수가 정의되지 않아 전파를 멈춘다.
   */
  autoPeriodHours(sourceId: string): number {
    const src = this.nodes.get(sourceId);
    if (!(src instanceof SourceNode)) {
      throw new Error(`MechanismGraph: '${sourceId}'는 SourceNode가 아니다`);
    }
    const rates = new Map<string, Rational>([[sourceId, src.turnsPerHour]]);
    let period = src.turnsPerHour.d;
    for (const node of this.sorted()) {
      if (!(node instanceof GearNode)) continue;
      const driverRate = rates.get(node.driverId);
      if (driverRate === undefined) continue; // 이 소스에서 도달하지 못하는 가지.
      const rate = mulRational(driverRate, node.ratio);
      rates.set(node.id, rate);
      period = lcmInt(period, rate.d);
    }
    return period;
  }
}
