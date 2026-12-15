import {
  COSMIC_SPEC_STEPS,
  INTRO_NOTICE,
  ENDING_NOTICE,
  MULTIVERSE_ENDING_NOTICE,
  RANK_BY_ID,
  formatCosmicMult,
  formatCredits,
  formatScientific,
} from '../data/index.ts';
import type { Game } from '../core/Game.ts';
import type { UiState } from './UiStore.ts';
import { button, el, hook, metric, picture, sheet } from './dom.ts';

export function notice(game: Game, s: UiState, logo: string, seal: string) {
  const ending = s.phase === 'ending',
    copy = ending ? (s.endingTier === 2 ? MULTIVERSE_ENDING_NOTICE : ENDING_NOTICE) : INTRO_NOTICE;
  const root = el('article', 'dispatch'),
    cover = el('aside', 'dispatch-cover');
  cover.append(
    el('small', 'eyebrow', 'PDC  /  은하 건설교통부'),
    picture(logo, 'dispatch-logo'),
    el('h2', '', '행성철거공사'),
    el('p', '', ending ? '전 구간 준공 기록' : '초공간 우회도로 현장 단말기'),
    el('small', 'document-no', ending ? '준공 원부  /  금장' : '인사 서식  /  제42호'),
  );
  const letter = el('section', 'letter paper');
  letter.append(
    el('small', 'eyebrow', copy.senderKo),
    el('h1', '', copy.titleKo),
    ...copy.bodyKo.map((p) => el('p', '', p)),
  );
  if (ending) {
    const actions = el('footer', 'actions');
    actions.append(button('법인 분사 검토', () => game.openModal('prestige'), 'primary', 'modal-confirm'),
      button('자유 철거 계속', () => game.confirmEnding(), 'minor'));
    letter.append(
      el('b', 'gold-award', s.endingTier === 2 ? '다중우주 철거 대장 · 최종 결재' : '보곤 금장 · 은하 재개발 공로상'),
      metric('회차', String(s.prestige + 1)),
      metric('완료 계약', s.stats.contractsCompleted + '건'),
      metric('철거 복셀', s.stats.voxelsDestroyed.toLocaleString('ko-KR') + '칸'),
      metric('누적 수입', formatCredits(s.stats.totalCreditsEarned) + ' Cr'),
      actions,
    );
  } else {
    const manual = el('ol', 'manual');
    for (const [k, v] of [
      ['채굴', '왼쪽 버튼을 누른 채 표면을 깎으십시오.'],
      ['관측', '오른쪽 드래그로 회전하고 휠로 확대하십시오.'],
      ['개조', 'Tab으로 단말기를 열어 장비를 개조하십시오.'],
    ]) {
      const li = el('li');
      li.append(el('b', '', k), ' ' + v);
      manual.append(li);
    }
    letter.append(
      manual,
      button('서명하고 첫 철거 시작', () => game.confirmIntro(), 'primary', 'modal-confirm'),
    );
  }
  letter.append(picture(seal, 'notice-seal'));
  root.append(cover, letter);
  return root;
}
export function promotion(game: Game, s: UiState) {
  const p = s.promotion!,
    r = RANK_BY_ID[p.rank],
    n = sheet('면허 ' + p.level + '급 승급', '행성철거공사 인사팀', 'paper');
  const unlockedSpec = COSMIC_SPEC_STEPS.find((step) => step.unlockLicenseLevel === p.level) ?? null;
  n.append(
    el('h2', '', r.titleKo),
    el('p', '', p.perkKo),
    el('p', '', r.promotionNoticeKo),
    ...(unlockedSpec
      ? [
          metric(
            '신규 개조 해금',
            unlockedSpec.nameKo +
              ' ' +
              formatCosmicMult(unlockedSpec.scale) +
              ' (' +
              formatScientific(unlockedSpec.scale) +
              ') · 자재과 개조 가능',
          ),
        ]
      : []),
    metric('승급 격려금', formatCredits(p.promotionBonusCredits) + ' Cr'),
    button('통지 확인', () => game.confirmReceipt(), 'primary', 'modal-confirm'),
  );
  return n;
}
