import type { Game } from '../core/Game.ts';
import { CORPORATE_POLICIES, CATEGORY_INFO, POLICY_CATEGORY_META, formatCredits, getPolicyStats } from '../data/index.ts';
import type { PolicyCategory, PolicyStats } from '../data/index.ts';
import { button, chip, el, hook, put, stateButton } from './dom.ts';
import { resourceIcon } from './media.ts';
import type { UiState } from './UiStore.ts';

const baseline = getPolicyStats([]);
const effectNames: Record<Exclude<keyof PolicyStats, 'ownedCount'>, string> = {
  damageMult: '장비 위력', critChance: '치명타 확률', critMult: '치명타 배율',
  chainBonusAdd: '연쇄 가산', cryoHeatToCreditsPct: '폐열 환급률', freezeFloorMult: '냉각 하한',
  coolingMult: '냉각 속도', robotSpeedMult: '로봇 속도', alienEffMult: '생물 효율',
  deployedCapAdd: '파견 정원', boardSlotsAdd: '공고 칸', rerollDiscountMult: '새 공고 요금',
  slagCreditValue: '광재 단가', consumableCostMult: '소모품 요금', contractRewardMult: '완료 보상',
  xpMult: '면허 경험', voxelCreditMult: '잔해 단가',
};
function policyEffects(stats: PolicyStats) {
  return (Object.keys(effectNames) as (keyof typeof effectNames)[])
    .filter(key => stats[key] !== baseline[key])
    .map(key => {
      const value = stats[key];
      if (key === 'critChance' || key === 'cryoHeatToCreditsPct' || key === 'chainBonusAdd')
        return effectNames[key] + ' +' + Number((100 * value).toFixed(1)) + '%';
      if (key === 'boardSlotsAdd' || key === 'deployedCapAdd') return effectNames[key] + ' +' + value;
      if (key === 'slagCreditValue') return effectNames[key] + ' ' + value + ' Cr';
      return effectNames[key] + ' ×' + Number(value.toPrecision(3));
    });
}

export function makePolicies(game: Game) {
  const root = hook(el('section', 'drawer-body'), 'policies');
  const summary = el('p', 'policy-summary');
  const filters = el('nav', 'chips policy-filters');
  root.append(summary, filters);
  const short = { operations: '운영', cryo: '냉각', hr: '인사', finance: '재무' };
  let category: PolicyCategory | null = null;
  const categories = [null, ...(Object.keys(POLICY_CATEGORY_META) as PolicyCategory[])];
  const pills = categories.map(key => {
    const pill = button(key ? short[key] : '전체', () => {
      category = key;
      updateFilter();
    }, 'filter');
    filters.append(pill);
    return pill;
  });
  const entries = CORPORATE_POLICIES.map(policy => {
    const card = el('article', 'inventory-card');
    const buy = button('결재', () => game.buyPolicy(policy.id), 'minor', 'policy-buy');
    buy.dataset.id = policy.id;
    const costs = el('div', 'chips');
    costs.append(chip('면허 ' + policy.unlockLicenseLevel + '급'), chip(formatCredits(policy.creditCost) + ' Cr'));
    const resource = policy.resourceCost;
    if (resource) {
      const resChip = chip(CATEGORY_INFO[resource.category].nameKo + ' ' + resource.amount, CATEGORY_INFO[resource.category].colorHex);
      resChip.classList.add('res-chip');
      resChip.prepend(resourceIcon(resource.category, 'res-chip-icon'));
      costs.append(resChip);
    }
    costs.append(buy);
    card.append(el('b', '', policy.glyph + ' ' + policy.nameKo), costs, el('p', '', policy.descKo),
      el('small', 'muted', policy.flavorKo));
    root.append(card);
    return { card, buy, policy };
  });
  function updateFilter() {
    pills.forEach((pill, i) => stateButton(pill, categories[i] === category));
    for (const { card, policy } of entries) card.hidden = !!category && policy.category !== category;
  }
  updateFilter();
  let lastPolicies = '';
  return { root, update(s: UiState) {
    const signature = '규정/' + s.policies.join('/');
    if (signature !== lastPolicies) {
      lastPolicies = signature;
      put(summary, ['시행 ' + s.policies.length + '건', ...policyEffects(s.buffs.policyStats)].join(' · '));
    }
    for (const { buy, policy } of entries) {
      const owned = s.policies.includes(policy.id), r = policy.resourceCost;
      buy.disabled = owned || s.license.level < policy.unlockLicenseLevel || s.credits < policy.creditCost
        || !!(r && s.resources[r.category] < r.amount);
      put(buy, owned ? '시행 중' : '결재');
    }
  }};
}
