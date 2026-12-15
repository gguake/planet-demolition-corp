import { setTooltip } from './Tooltip.ts';
import type { ContractModifierId } from '../data/index.ts';
import { combineModifierEffects } from '../data/index.ts';
import { between, mulberry32 } from '../core/rng.ts';
import type { Receipt } from '../core/EventBus.ts';
import { RECEIPT_FOOTERS, RECEIPT_STAMPS, UI_TEXT, formatCredits } from '../data/index.ts';
import { button, chip, el, metric, modifierChip, picture, priceLabel, seconds, sheet } from './dom.ts';
const sample: Receipt = {
  templateId: 'asteroid_c',
  targetName: '견본 소행성',
  noticeNumber: '견본 제42호',
  elapsedSec: 42,
  targetSec: 60,
  voxelIncome: 80,
  contractReward: 120,
  baseContractReward: 100,
  speedBonus: true,
  consumableSpend: 0,
  net: 200,
  xpGained: 1,
  levelUps: [],
  stamps: [...RECEIPT_STAMPS],
  footerKo: RECEIPT_FOOTERS[0],
};
export function receipt(data: Receipt | null, seal: string, done: () => void, modifiers: readonly ContractModifierId[]) {
  const r = data ?? sample,
    root = sheet('철거 완료 정산서', '행성철거공사  /  회계과', 'paper receipt');
  const base = r.baseContractReward;
  root.append(
    picture(seal, 'receipt-seal'),
    el('h2', '', r.targetName),
    el('small', '', r.noticeNumber + ' · ' + seconds(r.elapsedSec)),
    metric(UI_TEXT.receiptVoxelIncome, formatCredits(r.voxelIncome) + ' Cr'),
    metric(UI_TEXT.receiptContractReward, formatCredits(base) + ' Cr'),
    metric(UI_TEXT.receiptSpeedBonus, formatCredits(r.contractReward - base) + ' Cr'),
    metric(UI_TEXT.receiptConsumables, r.consumableSpend ? '−' + priceLabel(r.consumableSpend) + ' Cr' : '없음'),
    metric(UI_TEXT.receiptNet, formatCredits(r.net) + ' Cr'),
    chip('면허 +' + r.xpGained + ' XP'),
  );
  if (modifiers.length) {
    const row = el('div', 'chips'), effects = combineModifierEffects(modifiers);
    row.append(...modifiers.map(modifierChip));
    root.append(row, el('small', '', `적용 특약 · 보상 ×${effects.rewardMult.toFixed(2)} · 경험 ×${effects.xpMult.toFixed(2)} · 소모품 ×${effects.costMult.toFixed(2)}`));
  }
  for (const p of r.levelUps) root.append(chip('승급 · 면허 ' + p.level + '급'));
  const stamps = el('div', 'stamps');
  const tilt = mulberry32(Math.round(r.elapsedSec * 1000));
  for (const st of r.stamps) {
    const b = el('span', 'stamp', st.textKo);
    b.style.color = st.colorHex;
    b.style.transform = 'rotate(' + between(tilt, st.rotationDeg).toFixed(1) + 'deg)';
    setTooltip(b, st.subtextKo + '\n행성철거공사 준공 감사 기준에 따라 자동 날인되었습니다.', '공식 검인 · 「' + st.textKo + '」');
    stamps.append(b);
  }
  root.append(
    stamps,
    ...(r.scaleVoxels ? [el('p', '', '규모 환산 비고: 이번 은하 현장 1건 = 구형 항성계 현장 × ' + r.scaleVoxels.toLocaleString('ko-KR') + '건 분량')] : []),
    el('p', 'receipt-quote', r.footerKo),
    button(data ? '다음 계약 게시판 열기' : '견본 닫기', done, 'primary', 'modal-confirm'),
  );
  return root;
}
