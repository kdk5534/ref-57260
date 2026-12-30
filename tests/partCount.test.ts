// PartEntry 수가 아니라 실제 렌더되는 물리 부품 수(Mesh = 1, InstancedMesh = 인스턴스 수)를 그룹별로 집계하는 테스트
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createMaterials } from '../src/scene/materials';
import { createMovement, type MovementHandle, type PartEntry } from '../src/movement/assembly';
import { HardwareRegistry, type HardwareKind } from '../src/movement/hardware';

type GroupId = PartEntry['groupId'];
const GROUP_ORDER: GroupId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'case', 'base'];

/**
 * 물리 부품 수 집계 규칙.
 * - Mesh 1개 = 부품 1개, InstancedMesh = 인스턴스 수(인스턴스 1개 = 부품 1개).
 * - userData.visualHelper가 붙은 메시는 부품이 아닌 시각 보조물이라 세지 않는다.
 * - 각 메시는 딱 한 번만 센다. 하드웨어 배치는 배치의 그룹으로, 그 외 메시는 가장 가까운 조상 PartEntry의
 *   그룹으로 센다(다른 부품 안에 든 부품을 이중으로 세지 않는다).
 * 어느 쪽에도 속하지 않는 메시는 orphans로 돌려준다.
 */
function countPhysicalParts(
  movement: Pick<MovementHandle, 'group' | 'caseGroup' | 'parts' | 'hardware'>,
): { byGroup: Map<GroupId, number>; total: number; orphans: string[] } {
  const partOfObject = new Map<THREE.Object3D, PartEntry>(movement.parts.map((p) => [p.object, p]));
  const batchOfMesh = new Map<THREE.Object3D, GroupId>(movement.hardware.batches.map((b) => [b.mesh, b.groupId]));
  const byGroup = new Map<GroupId, number>(GROUP_ORDER.map((g) => [g, 0]));
  const orphans: string[] = [];
  let total = 0;
  for (const root of [movement.group, movement.caseGroup]) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.visualHelper) return;
      let groupId = batchOfMesh.get(o);
      for (let a: THREE.Object3D | null = o; a && !groupId; a = a.parent) groupId = partOfObject.get(a)?.groupId;
      if (!groupId) {
        orphans.push(mesh.name || mesh.uuid);
        return;
      }
      const n = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
      byGroup.set(groupId, byGroup.get(groupId)! + n);
      total += n;
    });
  }
  return { byGroup, total, orphans };
}

describe('물리 부품 수 집계', () => {
  const mats = createMaterials();
  const movement = createMovement(mats);
  const { byGroup, total, orphans } = countPhysicalParts(movement);

  const hardwareByKind = new Map<HardwareKind, number>();
  for (const item of movement.hardware.items) {
    hardwareByKind.set(item.kind, (hardwareByKind.get(item.kind) ?? 0) + 1);
  }

  // 실측값(2026-12-13 Q5, context-notes.md Q5 절에 표로 기록).
  // 부품 배치를 바꾸면 이 값도 바뀐다 — 실패하면 숫자를 그대로 갱신하고 표도 함께 갱신할 것(조작 금지, 실측 반영).
  // Q5: 투르비용이 메시 34 → 28개, 케이지 하드웨어 47개(나사 34·보석 8·필러 5), 케이지 앞뒤 아버 2개와 그 보석 2개가
  // 더해지고 묻혀 있던 피니언 보석·샤통 2개가 빠져 A가 103 → 146, 고정 크라운 휠 나사 2개로 base가 39 → 41이 됐다.
  // Q6: 크라운이 메시 2개(몸통+캡) → 1개가 되고 모노푸셔가 case로 등록돼 I가 70 → 69, 케이스에 크라운 튜브·모노푸셔·
  // 크라운 위치 창 지시판·라트라팡트 푸셔·리피터 밴드 슬라이드·셀렉터 3개·알람 크라운 9개가 더해져 case가 7 → 16이다.
  // Q7: 다이얼이 무브먼트 그룹 안 부품이 됐다. 바늘 31개가 표시의 기능 그룹으로(A +5, B +4, C +4, D +6, E +1, F +4,
  // G +1, H +3, I +3), 세계시 디스크가 A, 별자리 디스크와 그 위 태양 원판이 D로 더해지고, case에 앞·뒤 판 2개·챕터 링·
  // 로마 숫자 글자 26개가 더해져 769 → 832다. 이어서 문 디스크를 다이얼 판 밑면 자리로 올리며 그 아버 위 끝이 디스크에
  // 박혀 위 보석 1개가 빠졌다(D 94 → 93, 831).
  // Q8b: 센터 휠 브릿지·알람 브릿지·투르비용 뒤 코크 3개와 그 나사 6개로 base가 41 → 50, 배럴 샤통 2개가 나사 없는
  // 압입 샤통이 되고(−6) 센터 휠 위 샤통이 브릿지에 나사로 물려(+3) A가 152 → 149, 크로노 구동 휠이 4번 축의 연장
  // 피벗에 실리며 위 보석 1개가 빠져 F가 109 → 108이다(831 → 836).
  // Q8c·Q8d: 천문 브릿지 1개와 그 나사 5개·기둥 5개로 base가 50 → 61, 천문 축의 모듈 안 로드(슬라이스 메시 7개)를
  // 레지스트리 아버로 바꾸고 센터 피니언 아버·보석 2개를 빼며 문 전달 아버 1개·연간 휠 아래 보석 1개를 더해 D가 93 → 85,
  // 키드니 캠 보석이 연간 휠 아버에 합쳐져 E가 8 → 7, 다이얼 판 밑면에 박혀 있던 히브리력 축 위 보석 7개를 빼고 피벗 나사 2개를
  // 스터드 2개로 바꿔 C가 62 → 55, 모션 워크 위 보석 2개를 빼 A가 149 → 147, 해머 피벗 스터드 5개로 G가 144 → 149다(836 → 834).
  // Q8e: 클러치 캐슬 이빨 메시 6개가 클러치 한 몸으로 합쳐지고(−6) 세팅 휠 1의 막대가 레지스트리 아버가 되며(−1 +1) 세팅 휠 1·2 위
  // 보석 2개가 빠지고(−2), 세팅 레버 핀(+1)·세팅 중간 휠과 그 아버·보석 2개(+4)·크라운 위치 캠 제 아버와 아래 보석(+2)이 더해져
  // I가 72 → 71이다. 캠과 갈라진 알람 세팅 디스크 아버가 위 보석 1개를 갖게 돼 H가 42 → 43이다(834 그대로).
  // Q8f: 센터 아버가 리피터 구동 휠까지 올라가 센터 휠 브릿지의 샤통 나사 3개가 빠져 A가 147 → 144, 구동 휠의 제 축 막대·아버·보석 2개와
  // 타격 배럴 연장축 아래 보석이 빠지고 랙 3장이 팔·부채꼴 2메시에서 한 몸이 돼 G가 149 → 141, 알람 배럴 연장축 아래 보석이 빠져 H가 43 → 42,
  // 무브먼트 차동 축의 위 보석이 빠져(히브리 휠 밑) I가 71 → 70이다(834 → 821).
  // Q8g: 센터 아버가 모션 웍스까지 올라가 캐논 피니언의 제 아버·보석과 센터 휠 위 보석·샤통이 빠져 A가 144 → 140, 날짜 스타가 센터 튜브에
  // 끼워지며 아버·보석 2개가, 전달 휠·24시간 휠의 제 막대 2개와 전달 휠 보석 1개가 빠져 B가 63 → 57이다. 히브리는 날짜 스타·프로그램 휠·
  // 전달 피니언의 아버와 제 막대·보석(히브리 휠 보석까지)이 9개 빠지고 프로그램 링 안내 롤러(스터드 3·와셔 6), 레버 피벗 스터드 4개,
  // 골든 넘버 점퍼 스프링이 더해져 C가 55 → 60, 문 아이들러가 1 → 3개라 D가 85 → 90, 센터 튜브로 base가 61 → 62다(821 → 822).
  // Q8h: 허공에 떠 있던 축·레버·스프링을 전부 판에 걸었다. 브릿지 7개와 그 나사 26개, 판과 브릿지를 잇는 필러 65개, 두꺼워진 나사 자리로
  // base가 62 → 161이다. 휠이 도는 고정 스터드와 레버 피벗 스터드(전부 65개), 판스프링 고정단의 핀 18개가 각 기능 그룹에 더해지고,
  // 한 축에 겹쳐 있던 아버·보석이 스터드로 바뀌어 빠져 A 143, B 67, C 62, D 92, F 110, G 151, H 45, I 66이다(822 → 949).
  // Q9b: 세 배럴을 감는 길. 전환 요크와 그 멈춤 핀 2개, 무브먼트·타격 쪽 피니언과 휠 6개, 타격 감기 휠의 스터드·캡 나사와 래칫에 조이는
  // 나사 2개로 I가 66 → 79, 알람 피니언·감기 휠(메시 2개)·배럴 위 휠과 아버 1개·나사 2개로 H가 45 → 52다(949 → 969).
  // Q9d: 바늘·디스크 관 22개를 돌리는 기어 열. 휠과 관 메시, 아이들러의 고정 스터드와 빠짐 방지 와셔, 관통축과 그 칼라가 각 바늘의
  // 기능 그룹에 더해지고(A 185, B 141, C 105, D 147, F 221, H 61, I 81), 핸드 코크와 그 나사·필러로 base가 161 → 164다(969 → 1308).
  // Q9d②: 캠 팔로워 셋(시간방정식·일출·일몰)·역행 날짜·제2시간대 바늘의 기어 열 6개와 날짜 스네일·레버·스프링이 더해지고 날짜 링이
  // 빠져 A 216, B 182, D 186, E 25다(1308 → 1437). 이어서 파워리저브 바늘 셋의 기어 열과 다시 짠 차동(유성 3 → 4, 배럴 축의 피니언,
  // 이륜)으로 I 131, 소네리 모드 열로 G 160, 알람 S/R 열로 H 70, 윤년 캠·레버·스프링과 12/13개월 관으로 C 113이다(1437 → 1513).
  // Q9d③: 야간 캠을 시 스네일 축에서 몰며 피니언·레버 롤러·스프링과 그 핀, 칼라·스터드·캡 나사가 더해지고 제 아버와 보석이 빠져 G 165다(1513 → 1518).
  // Q9e: 크로노그래프를 실제로 맞닿아 움직이는 구조로 다시 짜 부품이 28 → 42개가 되고, 스프링과 그 핀, 스터드가 더해져 F 245다(1518 → 1542).
  // Q9f: 타격 배럴에서 이륜 넷과 차동 둘을 거쳐 핀 드럼·시·쿼터·분 캠을 돌리는 트레인, 세로 아버에 선 해머 다섯(드럼 꼬리와 캠 꼬리)과 그
  // 구동·받침 스프링, 막음 별과 레버로 G가 228이고, 해머 브릿지와 그 나사·필러로 base가 171이다(1542 → 1612). 드럼 잠금으로 G가 233이다(1617).
  // 이어서 랙을 붙잡는 훅 셋과 드럼 캠, 리피터 트리거의 스프링과 그 스터드·칼라·핀이 더해져 G가 250이다(1634).
  // 케이스의 셀렉터 둘이 옮기는 선택 링과 점퍼, 침묵 레버와 결합 스프링, 다시 짠 야간·모드 레버로 G가 273이다(1657).
  // 알람 핀 드럼과 이륜 넷, 릴리즈 캠·레버, 멈춤 원판, 알람음 링과 스프링들, 해머 다섯의 알람 꼬리가 더해져 G 278, H 104다(1696).
  // 알람 세팅 디스크가 빠지고 시각과 설정의 차동, 이륜 넷과 바늘 쪽 이륜 다섯의 스터드·와셔, 설정 관과 집게, 감기 휠의 클릭 둘이 더해져 H 147이다(1739).
  // 달력을 자정 캠과 핑거 축, 월말 폴과 가림판, 2월 위성 캠, 주차 폴로 다시 짜고 48개월 캠이 빠져 B 192다(1749).
  // 히브리력을 자정 캠과 폴, 월 스타와 늘 물린 링으로 다시 짜며 따로 있던 24시간 휠과 캠·핑거의 축이 빠지고, 크로노 시 열이 골든 넘버 열과 나눠
  // 쓰던 스터드·와셔를 혼자 갖게 돼 C 105, F 249다(1745).
  // 시 스타 점퍼를 새로 짜고 쿼터·분 랙의 부리를 휘는 날로 떼어 G 281이다(1748).
  // 푸셔에서 컬럼 휠까지 잇는 레버 둘과 폴 셋, 점퍼 셋, 스프링 여덟과 그 스터드·핀, 아이솔레이터 멈춤 핀으로 F가 294, 스템 코크와 그 나사로 base가 173이다(1788).
  // 타격·알람 배럴의 아버가 굵은 저널로 브릿지 구멍을 지나 대기어의 아버로 이어지며 그 보석·샤통과 샤통 나사가 빠져 G 276, H 145다(1741).
  // 알람 켬/끔 레버의 부채꼴 이가 관통축을 바로 돌려 구동 휠·이륜과 그 스터드·와셔가 빠지고 점퍼와 그 핀이 더해져 H 143, 케이스의 켬/끔 셀렉터로
  // case가 46이다(1787). 크라운 위치 캠과 포인터는 세팅 레버의 팔과 크라운 위치 레버가 돼 I는 그대로다.
  // 글자로 찍던 값을 바늘 관에 끼운 디스크로 바꿔 B·C·G가 하나씩 는다(1787 → 1790).
  // 히브리 월·요일·달 길이, 야간 침묵, 알람음, 알람 정지 디스크와 그 기어 열로 C·G·H·I가 는다(1790 → 1840).
  // Q12c: 연도 이송의 이륜 셋·핑거·스타·점퍼와 스프링, 그 하드웨어와 디스크로 B가 193 → 214, 낮 길이 열의 이륜 여덟과 관·디스크로 D가 186 → 212, 제2시간대 낮밤 열과 디스크로 A가 216 → 226이다. 연도 점퍼의 피벗 나사로 나사는 187이다(1840 → 1897).
  // Q12d에서 알람 전용 공과 해머가 들어오고 해머 0의 알람 꼬리가 빠졌다(1897 → 1910).
  // Q12e의 타격 감기 정지 장치가 더해졌다(1910 → 1924).
  // Q12f의 크로노 상태 열과 디스크, 그 관통축과 스터드·칼라가 더해졌다(1924 → 1936).
  // Q12i에서 태양 바늘과 구슬·휠이 더해지고, 별자리 디스크 열은 이륜 하나로 줄었다(1936 → 1940).
  // Q12j에서 크라운 세 자리의 로커·피니언 둘·멈춤 스프링과 요크 스프링의 기둥·핀이 더해졌다(1940 → 1946).
  // Q12k에서 관통축·이륜 둘·구동 휠·요크·피니언 둘·도시 스타와 점퍼, 그 스터드와 디스크가 더해졌다(1946 → 1973).
  // Q12l에서 시 호출 레버의 두 팔과 아버, 스프링과 그 핀이 더해졌다(1973 → 1978).
  const EXPECTED_BY_GROUP: Record<GroupId, number> = {
    A: 253, B: 214, C: 125, D: 216, E: 25, F: 306, G: 285, H: 180, I: 155, case: 46, base: 173,
  };
  const EXPECTED_TOTAL = 1978;

  it('그룹별 물리 부품 수가 실측값과 일치한다', () => {
    const rows = GROUP_ORDER.map((g) => `${g}: ${byGroup.get(g)}`).join(', ');
    // eslint-disable-next-line no-console
    console.log(`[물리 부품 수] ${rows}, 합계: ${total}`);
    for (const g of GROUP_ORDER) expect(byGroup.get(g), g).toBe(EXPECTED_BY_GROUP[g]);
  });

  it('무브먼트·케이스의 모든 메시가 부품이나 하드웨어 배치에 속한다(집계 누락 없음)', () => {
    expect(orphans).toEqual([]);
  });

  it('하드웨어는 배치의 인스턴스 수로 세고, 레지스트리 항목 수와 일치한다', () => {
    const instances = movement.hardware.batches.reduce((sum, b) => sum + b.mesh.count, 0);
    expect(instances).toBe(movement.hardware.items.length);
    // 하드웨어를 뺀 나머지(일반 메시)는 Mesh 1개 = 1로 센다. 시각 보조 메시(Q6 각인 덧면·Q7 값 글자 데칼)는 세지 않는다.
    // 배치 밖 InstancedMesh(Q7 어플라이드 로마 숫자 글자)는 인스턴스 수로 센다.
    let plainMeshes = 0;
    const batchMeshes = new Set<THREE.Object3D>(movement.hardware.batches.map((b) => b.mesh));
    for (const root of [movement.group, movement.caseGroup]) {
      root.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh || batchMeshes.has(o) || o.userData.visualHelper) return;
        plainMeshes += (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
      });
    }
    expect(total).toBe(plainMeshes + instances);
  });

  it('시각 보조 메시(userData.visualHelper)는 세지 않는다', () => {
    const helper = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats.plate);
    helper.userData.visualHelper = true;
    movement.tourbillon.group.add(helper);
    const again = countPhysicalParts(movement);
    helper.removeFromParent();
    expect(again.total).toBe(total);
    expect(again.orphans).toEqual([]);
  });

  it('움직이는 부품에 붙은 로컬 세트의 인스턴스는 부모 부품이 아니라 배치의 그룹으로 한 번만 센다', () => {
    const cage: PartEntry = {
      id: 'cage', object: new THREE.Group(), nameKo: '케이지', description: '',
      explodeOffset: new THREE.Vector3(), groupId: 'A',
    };
    cage.object.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats.cage));
    const hardware = new HardwareRegistry(mats);
    hardware.localSet(cage.object).add(
      { kind: 'screw', owner: 'cage', size: 'pivot', x: 0, y: 0, z: 0 },
      { kind: 'screw', owner: 'cage', size: 'pivot', x: 1, y: 0, z: 0 },
      { kind: 'jewel', owner: 'cage', x: 0, y: 0, z: 1, r: 0.6, groupId: 'F' },
    );
    hardware.build([cage]);
    const group = new THREE.Group();
    group.add(cage.object, hardware.staticSet.group);
    const counted = countPhysicalParts({ group, caseGroup: new THREE.Group(), parts: [cage], hardware });
    // 케이지 메시 1 + 나사 2는 A, 그룹을 따로 준 보석 1은 F.
    expect(counted.byGroup.get('A')).toBe(3);
    expect(counted.byGroup.get('F')).toBe(1);
    expect(counted.total).toBe(4);
    expect(counted.orphans).toEqual([]);
  });

  it('보석(스톤)·샤통·나사·아버를 종류별로 따로 센다 — 실측값과 목표 범위', () => {
    const jewels = hardwareByKind.get('jewel') ?? 0;
    const chatons = hardwareByKind.get('chaton') ?? 0;
    const screws = hardwareByKind.get('screw') ?? 0;
    const arbors = hardwareByKind.get('arbor') ?? 0;
    // eslint-disable-next-line no-console
    console.log(`[보석] ${jewels}개, [샤통] ${chatons}개, [나사] ${screws}개, [아버] ${arbors}개`);
    // Q8b: 보석 160 → 159(크로노 구동 휠 위 보석), 나사 145 → 148(브릿지 나사 +6, 샤통 나사 −6 +3).
    // Q8c·Q8d: 보석 159 → 148(다이얼 판 밑면에 묻힌 위 보석 −9, 센터 피니언 −2, 키드니 캠 −1, 연간 휠 아래 +1),
    // 나사 148 → 151(천문 브릿지 나사 +5, 히브리력 레버 피벗 나사 −2, 스터드로 바뀜).
    // Q8e: 보석 148 → 150(세팅 휠 1·2 위 −2, 세팅 중간 휠 +2, 갈라진 크라운 캠·알람 세팅 디스크 축 +2),
    // 아버 75 → 78(세팅 휠 1, 세팅 중간 휠, 크라운 캠).
    // Q8f: 보석 150 → 145(구동 휠 제 축 −2, 배럴 연장축 아래 끝 −2, 무브먼트 차동 위 −1), 나사 151 → 148(센터 샤통 나사), 아버 78 → 77(구동 휠).
    // Q8g: 보석 145 → 137(캐논 피니언 −1, 센터 휠 위 −1, 캘린더 −3, 히브리 −4, 문 아이들러 +1), 샤통 10 → 9(센터 휠 위),
    // 아버 77 → 74(캐논 피니언 −1, 날짜 스타 −1, 히브리 −3, 문 아이들러 +2).
    // Q8h: 받칠 판이 한쪽뿐이라 끝이 떠 있던 축을 고정 스터드로 바꿔 보석 137 → 102, 아버 74 → 61이다. 나사는 새 브릿지 고정 나사와
    // 스터드에 박는 캡·피벗 나사가 더해져 148 → 187이다.
    // Q9b: 나사 187 → 192(타격·알람 감기 휠의 래칫 나사 4, 타격 감기 휠 2의 캡 나사 1), 아버 61 → 62(알람 감기 휠).
    // Q9d: 바늘 열로 축을 뽑아낸 아버(크로노 랙·카운터, 연간·항성시, 문 전달)와 문 아이들러의 끝 보석이 빠져 보석 102 → 90이다. 이 축들은
    // 판의 구멍을 지나가므로 끝을 덮는 보석을 둘 자리가 없다. 관통축 7개와 초침 피니언 축이 더해지고 문 아이들러 축이 빠져 아버 62 → 66이다.
    // Q9d②: 캠 팔로워 셋이 고정 스터드를 떠나 제 아버로 돌고(아버 +3, 피벗 나사 −3, 뒤 플레이트 보석 +2), 24시간 감속 축이 천문 브릿지를
    // 지나 나가며 아래 보석이 빠지고, 날짜 레버의 캡 나사와 날짜 관통축이 더해져 보석 91, 나사 190, 아버 70이다. 이어서 파워리저브 차동 셋이 스터드로 옮겨 가고(보석 −3, 아버 −3), 다이얼까지 올라가는 모드 캠·
    // 거버너·알람 배럴 휠 아버의 끝 보석이 빠지며(−3), 온/오프 레버와 타격 감기 휠 2의 나사가 빠지고, 감기 휠 2의 아버와
    // 관통축 넷이 더해져 보석 85, 나사 188, 아버 72다.
    // Q9d③: 야간 캠의 아버와 보석이 고정 스터드와 캡 나사로 바뀌어 보석 84, 나사 189, 아버 71이다.
    // Q9e: 구동 휠과 클러치 휠의 축이 스터드가 되어 보석 82, 나사 188, 아버 70이다.
    // Q9f: 해머의 가로 피벗 나사 5가 빠지고 해머 브릿지·이륜의 나사가 더해져 나사 184, 해머 다섯과 타격 트레인의 축이 서서 보석 91, 아버 77이다. 랙과
    // 레버가 피벗 나사 대신 스터드를 돌며 한 스터드를 나눠 써 나사 181, 모드 캠의 나사가 빠져 180이다. 알람 드럼과 릴리즈 레버의 긴 아버로
    // 보석 93, 아버 79이고, 릴리즈 캠과 이륜의 캡 나사, 누름 스프링의 나사가 더해지고 옛 릴리즈 레버의 나사가 빠져 184다. 이어서 알람 세팅 디스크의 보석이 빠져 보석 92다. 48개월 캠의 축이 빠지고 24시간 휠의 축을
    // 히브리 날짜 축이 겸해 보석 90, 아버 78이다. 히브리력의 핑거·월·짝·감속·골든 넘버 축이 서서 보석 94, 아버 83이다. 타격·알람 배럴이 저널로
    // 이어지며 보석 92, 샤통 7, 나사 181이다. 스플릿 푸셔 레버와 컬럼 휠 점퍼 셋의 피벗 나사, 스템 코크의 나사로 186이다.
    // Q12d: 알람 전용 공의 해머가 두 브릿지의 보석 사이에 서고 공 블록의 나사 둘이 더해져 보석 94, 나사 189, 아버 86이다.
    expect(jewels).toBe(94);
    expect(chatons).toBe(7);
    // Q12e의 정지 점퍼 피벗 나사로 190이다. Q12k의 도시 점퍼 피벗 나사로 191이다.
    expect(screws).toBe(191);
    // 침묵·알람음 링에서 다이얼로 올라오는 관통축 둘로 아버 85다. Q12f의 크로노 상태 관통축으로 87이다. Q12k의 제2시간대 전달축으로 88, Q12l의 시 호출 레버 축으로 89다.
    expect(arbors).toBe(89);
    // 목표 범위: 실물 칼리버 3750은 보석 242개다. 나사는 Q8에서 브릿지·코크와 함께 크게 늘 예정이라 상한을 넉넉히 둔다.
    expect(jewels).toBeGreaterThanOrEqual(80);
    expect(jewels).toBeLessThanOrEqual(260);
    expect(screws).toBeGreaterThanOrEqual(80);
    expect(screws).toBeLessThanOrEqual(800);
  });

  it('총 물리 부품 수가 실측값과 일치하고 목표 범위(600~3000, 실물 2,826개) 안이다', () => {
    // eslint-disable-next-line no-console
    console.log(`[총 물리 부품 수] ${total}개 (목표 600~3000)`);
    expect(total).toBe(EXPECTED_TOTAL);
    expect(total).toBeGreaterThanOrEqual(600);
    expect(total).toBeLessThanOrEqual(3000);
  });
});
