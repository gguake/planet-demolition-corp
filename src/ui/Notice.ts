import { GATE_TOOLS, getTool } from '../data/index.ts';
import {
  INTRO_NOTICE,
  ENDING_NOTICE,
  MULTIVERSE_ENDING_NOTICE,
  RANK_BY_ID,
  formatCredits,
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
      ['관측', '오른쪽 드래그로 회전하고, 휠 버튼 드래그나 WASD로 이동하며, 휠로 확대하십시오. R을 누르면 원위치합니다. 터치 화면은 빈 공간에서 한 손가락으로 회전하고 두 손가락으로 이동·확대합니다.'],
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
  n.append(
    el('h2', '', r.titleKo),
    el('p', '', p.perkKo),
    el('p', '', r.promotionNoticeKo),
    metric('승급 격려금', formatCredits(p.promotionBonusCredits) + ' Cr'),
    button('통지 확인', () => game.confirmReceipt(), 'primary', 'modal-confirm'),
  );
  return n;
}

export function cosmicNotice(game: Game, refresh: () => void) {
  if (game.state.pendingGrandfatherChoice) {
    const root = sheet('장비 규격 전면 개편에 따른 경과 조치 안내', '행성철거공사 자산관리과', 'paper');
    root.append(el('p', '', '개정된 장비 규격(rev 6)에 따라 폐지·상한 조정된 구형 개조 비용(' + formatCredits(game.state.migrationRefund) + ' Cr 및 소요 자원)을 100% 환급했습니다. 면허 11급 이상 경과 조치로 특1종 중장비 1종을 무상 선택해 즉시 운용하실 수 있습니다.'));
    for (const id of GATE_TOOLS) {
      const t = getTool(id);
      root.append(button(t.nameKo, () => { if (game.chooseGrandfatherTool(id)) refresh(); }, 'primary'), el('p', '', t.descKo));
    }
    return root;
  }
  const root = sheet('구형 장비 일괄 불용처분 및 소액 천체 취급 중단 고시', '행성철거공사 자산관리과 · 영업기획팀 합동', 'paper');
  for (const line of ["특1종 중장비 형식승인 완료 및 철거 면허 11급 승급을 축하드립니다.", "금일부로 행성·항성계 이하(1~5등급) 현장은 \"소액 천체 수의계약 취급 중단\" 대상에 편입되어 수주 게시판에서 제외됩니다.", "기존 행성급 구형 장비 13종은 내구연한 만료에 따라 본사 로비 전시관으로 일괄 불용처분되었습니다. 향후 은하권 이상의 현장에서는 특1종 중장비만 운용할 수 있습니다.", "단, 격리 수용소와 생체 잠재력 재평가 기록 및 본사 지원 설비는 그대로 승계됩니다. 신설 법인으로 분사할 경우 구형 장비 신품이 다시 지급됩니다."]) root.append(el('p', '', line));
  root.append(button('고시 확인 (은하권 착공)', () => {
    game.state.cosmicTransitionSeen = true;
    game.save();
    refresh();
  }, 'primary'));
  return root;
}
