// 부품 이름·설명을 현재 언어에 맞게 골라주는 헬퍼
import { getLang } from '../core/i18n';
import { PARTS_EN } from './parts.en';

/** part.nameKo를 en이면 PARTS_EN의 영어 이름으로, ko면 그대로 반환한다. */
export function partName(p: { id: string; nameKo: string }): string {
  if (getLang() === 'en') return PARTS_EN[p.id]?.name ?? p.nameKo;
  return p.nameKo;
}

/** part.description을 en이면 PARTS_EN의 영어 설명으로, ko면 그대로 반환한다. */
export function partDescription(p: { id: string; description: string }): string {
  if (getLang() === 'en') return PARTS_EN[p.id]?.description ?? p.description;
  return p.description;
}
