// Q8h 받침 게이트 — 축·보석·나사·스터드·필러·브릿지와 기구 부품이 하나도 허공에 떠 있지 않은지 확인한다
import { describe, it, expect } from 'vitest';
import { createMaterials } from '../src/scene/materials';
import { createMovement } from '../src/movement/assembly';
import { collectSolids, updateSolids } from './interference/audit';
import { PoseRig, POSES } from './interference/poses';
import { findUnsupported } from './interference/support';

describe('받침', () => {
  it('모든 축은 두 군데에서 잡히고, 모든 고정물은 판에 박히거나 얹혀 있다', () => {
    const movement = createMovement(createMaterials());
    POSES[0].apply(new PoseRig(movement));
    const solids = collectSolids(movement);
    updateSolids([movement.group, movement.caseGroup], solids);
    const floating = findUnsupported(movement, solids).map((u) => (
      `${u.kind} ${u.owner} (${u.x.toFixed(2)}, ${u.y.toFixed(2)}, ${u.z.toFixed(2)}): ${u.detail}`
    ));
    expect(floating).toEqual([]);
  }, 120_000);
});
