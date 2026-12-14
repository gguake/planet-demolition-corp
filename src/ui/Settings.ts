import type { Game } from '../core/Game.ts';
import type { AudioManager } from '../audio/AudioManager.ts';
import { UI_TEXT } from '../data/index.ts';
import { el, button, sheet, put } from './dom.ts';

export function settings(game: Game, audio: AudioManager, soundOnly: boolean) {
  const root = sheet(soundOnly ? '소리 / BGM' : '현장 단말기 설정', '행성철거공사  /  방송실');
  const prefs = game.state.settings,
    volume = el('input'),
    value = el('output'),
    row = el('label', 'setting');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.value = String(Math.round(prefs.sfxVolume * 100));
  const volumeText = () => put(value, Math.round(prefs.sfxVolume * 100) + '%');
  volumeText();
  volume.oninput = () => {
    audio.setSfxVolume(Number(volume.value) / 100);
    volumeText();
  };
  volume.onchange = () => game.save();
  row.append(el('b', '', '전체 음량'), volume, value);
  root.append(row);
  function toggle(label: string, initial: boolean, set: (v: boolean) => void, autoSave = true) {
    const r = el('label', 'setting'),
      check = el('input');
    check.type = 'checkbox';
    check.checked = initial;
    check.onchange = () => {
      set(check.checked);
      if (autoSave) game.save();
    };
    r.append(el('span', '', label), check);
    root.append(r);
  }
  toggle('우주 엘리베이터 뮤작 (BGM)', prefs.music, (v) => audio.setMusic(v));
  if (!soundOnly) {
    toggle('마우스 올리기 채굴 (곡괭이·드릴 · 단축키 H)', prefs.hoverMine, (v) => game.setHoverMine(v), false);
    toggle('동작 줄이기', prefs.reducedMotion, (v) => {
      prefs.reducedMotion = v;
      document.body.dataset.reducedMotion = String(v);
    });
    const save = button(
      '수동 저장',
      () => {
        const ok = game.save();
        game.bus.emit('toast', {
          textKo: ok ? '현장 기록을 저장했습니다.' : '저장 공간을 확인하십시오.',
          tone: ok ? 'good' : 'bad',
        });
      },
      'minor',
    );
    let armed = false;
    const reset = button(
      UI_TEXT.resetSave,
      () => {
        if (armed) {
          game.resetSave();
          return;
        }
        armed = true;
        put(reset, '기록 삭제 확정');
        warning.hidden = false;
      },
      'danger',
    );
    const warning = el('p', 'warn', UI_TEXT.resetConfirm);
    warning.hidden = true;
    root.append(save, reset, warning);
  }
  root.append(button('닫기', () => game.openModal(null), 'primary'));
  return root;
}
