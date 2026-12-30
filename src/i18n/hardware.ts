// 인스턴스 하드웨어(나사·보석·샤통·아버 등)의 이름·설명을 종류와 owner 부품 이름으로 조립하는 ko/en 템플릿
import { getLang } from '../core/i18n';
import { partName } from './parts';
import type { HardwareItem } from '../movement/hardware';

/** 종류 이름. 나사는 크기 프리셋별로 다르다. */
function kindLabel(item: HardwareItem, en: boolean): string {
  switch (item.kind) {
    case 'screw':
      switch (item.screwSize) {
        case 'plate': return en ? 'Plate screw' : '플레이트 나사';
        case 'bridge': return en ? 'Bridge screw' : '브릿지 나사';
        case 'chaton': return en ? 'Chaton screw' : '샤통 나사';
        case 'ratchet': return en ? 'Ratchet screw' : '래칫 나사';
        case 'gongBlock': return en ? 'Gong block screw' : '공 블록 나사';
        case 'cage': return en ? 'Cage screw' : '케이지 나사';
        case 'timing': return en ? 'Timing screw' : '타이밍 나사';
        default: return en ? 'Pivot screw' : '피벗 나사';
      }
    case 'jewel': return en ? 'Jewel' : '보석';
    case 'chaton': return en ? 'Gold chaton' : '골드 샤통';
    case 'arbor': return en ? 'Arbor' : '아버';
    case 'steadyPin': return en ? 'Steady pin' : '스테디 핀';
    case 'pillar': return en ? 'Pillar' : '필러';
    case 'stud': return en ? 'Stud' : '스터드';
    case 'washer': return en ? 'Washer' : '와셔';
  }
}

/** owner 부품에 대해 하는 일. */
function roleLabel(item: HardwareItem, owner: string, en: boolean): string {
  switch (item.kind) {
    case 'screw':
      if (item.screwSize === 'chaton') return en ? `holds the chaton of ${owner}` : `${owner} 샤통 고정`;
      if (item.screwSize === 'ratchet') return en ? `holds the ratchet of ${owner}` : `${owner} 래칫 고정`;
      if (item.screwSize === 'timing') return en ? `trims the inertia of ${owner}` : `${owner} 관성 조정`;
      return en ? `secures ${owner}` : `${owner} 고정`;
    case 'jewel': return en ? `bearing for ${owner}` : `${owner} 피벗 받침`;
    case 'chaton': return en ? `jewel setting for ${owner}` : `${owner} 보석 세팅`;
    case 'arbor': return en ? `axis of ${owner}` : `${owner} 회전축`;
    case 'steadyPin': return en ? `locates ${owner}` : `${owner} 위치 결정`;
    case 'pillar': return en ? `supports ${owner}` : `${owner} 지지`;
    case 'stud': return en ? `pivot post of ${owner}` : `${owner} 피벗대`;
    case 'washer': return en ? `seats ${owner}` : `${owner} 받침`;
  }
}

const mm = (v: number): string => v.toFixed(2).replace(/\.?0+$/, '');

/** 하드웨어 인스턴스 이름. 예: "브릿지 나사 — 배럴 브릿지 고정". */
export function hardwareName(item: HardwareItem): string {
  const en = getLang() === 'en';
  return `${kindLabel(item, en)} — ${roleLabel(item, partName(item.owner), en)}`;
}

/** 하드웨어 인스턴스 설명: 형태 한 문장 + 치수 + (다른 부품에 박혔으면) 박힌 부품 + (합쳐진 아버면) 함께 싣는 부품. */
export function hardwareDescription(item: HardwareItem): string {
  const en = getLang() === 'en';
  const d = mm(item.diameter);
  const l = mm(item.length);
  let text: string;
  switch (item.kind) {
    case 'screw':
      text = en
        ? `Slotted steel screw with a flat polished head. Head ⌀${d} mm, overall length ${l} mm.`
        : `머리 윗면을 평면 폴리시한 일자 홈 스틸 나사다. 머리 지름 ${d}mm, 전체 길이 ${l}mm.`;
      break;
    case 'jewel':
      text = en
        ? `Ruby hole jewel with an oil sink; the pivot runs in its centre hole. ⌀${d} mm.`
        : `오일 싱크가 파인 루비 홀 주얼이다. 가운데 홀에서 피벗이 돈다. 지름 ${d}mm.`;
      break;
    case 'chaton':
      text = en
        ? `Polished gold setting ring that carries the jewel. ⌀${d} mm.`
        : `보석을 물고 있는 폴리시드 골드 세팅 링이다. 지름 ${d}mm.`;
      break;
    case 'arbor':
      text = en
        ? `Hardened steel arbor with shoulders and thin pivots at both ends. Body ⌀${d} mm, ${l} mm between bearings.`
        : `양 끝에 어깨와 가는 피벗을 낸 경화 스틸 축이다. 몸통 지름 ${d}mm, 받침 사이 ${l}mm.`;
      break;
    case 'steadyPin':
      text = en
        ? `Locating pin that fixes the position before the screws are tightened. ⌀${d} mm, ${l} mm long.`
        : `나사를 조이기 전에 위치를 잡아 주는 맞춤 핀이다. 지름 ${d}mm, 길이 ${l}mm.`;
      break;
    case 'pillar':
      text = en
        ? `Pillar that keeps the spacing between plates. ⌀${d} mm, ${l} mm long.`
        : `플레이트 사이 간격을 지키는 기둥이다. 지름 ${d}mm, 길이 ${l}mm.`;
      break;
    case 'stud':
      text = en
        ? `Post on which a lever pivots. ⌀${d} mm, ${l} mm tall.`
        : `레버가 끼워져 도는 피벗대다. 지름 ${d}mm, 높이 ${l}mm.`;
      break;
    case 'washer':
      text = en
        ? `Thin ring under a screw head or wheel. ⌀${d} mm, ${l} mm thick.`
        : `나사 머리나 휠 밑에 끼우는 얇은 링이다. 지름 ${d}mm, 두께 ${l}mm.`;
      break;
  }
  if (item.mount !== item.owner) {
    const mount = partName(item.mount);
    text += en ? ` Set in the ${mount}.` : ` ${mount}에 박혀 있다.`;
  }
  if (item.coOwners.length > 0) {
    const others = item.coOwners.map(partName).join(', ');
    text += en ? ` Also carries: ${others}.` : ` 같은 축에 실린 부품: ${others}.`;
  }
  return text;
}
