import { getAlienTrait } from './aliens.ts';
import { getTierPriceIndex } from './balance.ts';
import type { BayStack } from '../core/GameState.ts';
import type { CosmicTier } from './celestialBodies.ts';

export const bioSoft = (x: number, cap: number) => 1 + cap * (1 - 1 / Math.max(1, x));
export function evolutionPrice(tier: CosmicTier, dual: boolean) {
  return { credits: Math.round(2400 * getTierPriceIndex(tier) * (dual ? 1.8 : 1)), carbon: dual ? 1440 : 800, exotic: dual ? 108 : 60 };
}
export function consignment(s: BayStack) {
  const tier = s.originTier, dual = !!s.secondary;
  if (s.form === 'cosmic') {
    const rarity = ['boltzmann_auditor','universe_shepherd'].includes(s.entityId ?? '') ? 2.5 :
      ['accretion_moth','silent_sniper','void_angler','causality_clerk'].includes(s.entityId ?? '') ? 1.6 : 1;
    return { price: 2000 * rarity * getTierPriceIndex(tier), venue: '우호 정부 간 유상 무상양여', receipt: '인수 후 수령 정부가 소멸할 경우 반품 및 환불 불가.' };
  }
  if (s.form === 'evolved') return { price: Math.floor(evolutionPrice(tier, dual).credits / 4),
    venue: '성간 학술연구소 연구 이관', receipt: '연구실보다 표본이 커 연구실을 표본 내부에 신축함.' };
  const bounty = Math.max(getAlienTrait(s.primary).stats.captureBounty, s.secondary ? getAlienTrait(s.secondary).stats.captureBounty : 0);
  return { price: Math.floor(bounty * 1.5 * getTierPriceIndex(Math.min(tier, 5) as CosmicTier) * (dual ? 2.4 : 1)),
    venue: dual ? '희귀 표본 비공개 경매' : '은하 동물원 위탁 분양',
    receipt: dual ? '출품자 요청으로 성별 및 위험도란은 공란 처리함.' : '관람객 손 닿는 곳에 전시하지 말 것.' };
}
