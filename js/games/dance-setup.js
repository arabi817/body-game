// =============================================================
//  댄스 준비 화면 (선생님이 마우스로 조작, 당토 디자인 규칙)
// -------------------------------------------------------------
//  - 안무 고르기 (기본 안무 + 이 브라우저에 저장한 안무)
//  - 음악 파일 고르기, 싱크 맞추기(미리 보기로 확인), 거울 모드
//  - 새 안무 만들기 3가지: 웹캠 녹화 / 영상 파일에서 뽑기 / JSON 불러오기
//  - JSON 내보내기, 지우기
//  개인정보: 카메라·영상은 관절 위치를 찾는 데만 쓰고, 저장하는 건 관절 좌표 숫자뿐이에요.
//  음악·영상 파일도 저장하거나 올리지 않아요 (새로 고침하면 다시 골라야 해요).
// =============================================================
import { CONFIG } from '../config.js';
import { getPref, setPref } from '../core/store.js';
import { sfx } from '../core/sound.js';
import { ICON } from '../core/art.js';
import { drawLandmarks } from '../core/draw.js';
import { strokeText, roundRectPath, clamp } from '../core/util.js';
import { builtinChoreos, listDances, saveDance, deleteDance, importChoreo, exportText, buildChoreo, fromLandmarks, poseAt } from './dance-data.js';
import { makeMusic, FileMusic } from './dance-music.js';
import { drawStage, placePose, drawAvatar } from './dance-art.js';

const musicFiles = new Map();   // 안무 id → 이번에 고른 음악 파일 (메모리에만)
let lastId = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = sec => {
  const s = Math.max(0, Math.round(sec));
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
};
const SOURCE = { builtin: '기본 안무', webcam: '웹캠으로 만듦', video: '영상에서 뽑음', file: '불러옴' };

export function open(opts) {
  const s = new DanceSetup(opts);
  s.mount();
  return s;
}

class DanceSetup {
  constructor({ root, host, mode, game, results, detectVideo, holdCamera, modelReady, onStart, onBack }) {
    Object.assign(this, { root, host, mode, game, results, detectVideo, holdCamera, modelReady, onStart, onBack });
    this.view = 'list';        // list | record | extract | review
    this.list = [];
    this.sel = null;
    this.preview = null;       // 미리 듣기 음악
    this.previewT0 = performance.now() / 1000;
    this.cap = null;           // 녹화, 뽑기 진행 상태
    this.pending = null;       // 저장 전 새 안무
    this.closed = false;
    this.mirror = getPref('danceMirror', true);
    this.offsets = getPref('danceOffsets', {});
  }

  async mount() {
    this.root.innerHTML = '<div class="ds ui"><p class="ds-loading">안무 목록을 불러오고 있어요</p></div>';
    const saved = (await listDances()).sort((a, b) => String(b.created).localeCompare(String(a.created)));
    if (this.closed) return;
    this.list = [...builtinChoreos(), ...saved];
    this.sel = this.list.find(c => c.id === lastId) || this.list[0];
    this.#renderList();
  }

  get offset() {
    const c = this.sel;
    if (!c) return 0;
    return c.builtin ? Number(this.offsets[c.id] || 0) : Number(c.offset || 0);
  }

  // ---------------------------------------------------------
  //  1) 목록 화면
  // ---------------------------------------------------------
  #renderList() {
    this.view = 'list';
    this.root.classList.remove('capturing');
    const c = this.sel;
    const file = c && musicFiles.get(c.id);
    const musicText = c?.builtin && !file ? '직접 만든 반주 (파일이 필요 없어요)' : file ? file.name : '아직 안 골랐어요';
    const songHint = c && !c.builtin && c.song && (!file || file.name !== c.song) ? `<small>안무에 적힌 노래: ${esc(c.song)}</small>` : '';
    const noMusic = c && !c.builtin && !file;
    this.root.innerHTML = `
      <div class="ds ui" role="region" aria-labelledby="ds-title">
        <header class="ds-head">
          <button class="dt-btn dt-btn--ghost dt-btn--s" data-act="back">${ICON.back}인원 다시 고르기</button>
          <div class="ds-head-text"><p class="ds-kicker">코너 ${this.game.no}, ${this.mode}인용</p><h2 id="ds-title">어떤 안무로 출까요?</h2></div>
        </header>
        <div class="ds-body">
          <section class="ds-list" aria-label="안무 목록">
            <h3>안무 ${this.list.length}개</h3>
            <ul class="ds-rows" role="listbox" aria-label="안무">
              ${this.list.map(ch => `
                <li><button class="ds-row" role="option" data-id="${ch.id}" aria-selected="${ch === c}">
                  <b>${esc(ch.title)}</b><small>${fmtTime(ch.duration)}, ${SOURCE[ch.source] || ''}</small>
                </button></li>`).join('')}
            </ul>
            <h3 class="ds-make-title">새 안무 만들기</h3>
            <div class="ds-make">
              <button class="dt-btn dt-btn--weak dt-btn--block" data-act="record">${ICON.camera}웹캠으로 녹화하기</button>
              <button class="dt-btn dt-btn--weak dt-btn--block" data-act="extract">${ICON.film}영상 파일에서 뽑기</button>
              <button class="dt-btn dt-btn--weak dt-btn--block" data-act="import">${ICON.upload}JSON 파일 불러오기</button>
            </div>
            <p class="ds-note">${ICON.lock}영상은 저장하지 않아요. 관절 위치 숫자만 이 브라우저에 저장해요.</p>
          </section>
          <section class="ds-detail" aria-label="고른 안무">
            <div class="ds-stage"><canvas class="ds-preview" aria-label="안무 미리 보기"></canvas></div>
            <div class="ds-fields">
              ${c?.builtin ? `<div class="ds-name"><b>${esc(c.title)}</b><small>${fmtTime(c.duration)}, 기본 안무</small></div>`
                : `<label class="ui-field"><span>안무 이름</span><input type="text" maxlength="40" data-field="title" value="${esc(c?.title)}"></label>`}
              <div class="ds-music">
                <div class="set-label"><b>음악</b><small>${esc(musicText)}</small>${songHint}</div>
                <div class="ds-music-btns">
                  <button class="dt-btn dt-btn--weak dt-btn--s" data-act="music">${ICON.music}음악 파일 고르기</button>
                  ${file ? '<button class="dt-btn dt-btn--ghost dt-btn--s" data-act="music-clear">음악 빼기</button>' : ''}
                </div>
              </div>
              <div class="set-row stack">
                <span class="set-label"><b id="ds-sync-l">싱크 맞추기</b><small>미리 보기를 틀어 놓고 동작이 박자에 맞게 옮겨요.</small></span>
                <div class="set-range"><input type="range" min="-2" max="2" step="0.05" value="${this.offset}" data-field="offset" aria-labelledby="ds-sync-l"><output>${offsetText(this.offset)}</output></div>
              </div>
              <button class="dt-btn dt-btn--outline dt-btn--s ds-play" data-act="preview">${this.preview ? `${ICON.stop}미리 보기 멈추기` : `${ICON.play}음악과 미리 보기`}</button>
              <label class="ui-switch-row"><span>거울 모드로 보여 주기</span><input type="checkbox" role="switch" class="dt-switch-l" data-field="mirror" ${this.mirror ? 'checked' : ''}></label>
              <div class="ds-actions">
                <button class="dt-btn dt-btn--ghost dt-btn--s" data-act="export">${ICON.download}JSON으로 내보내기</button>
                ${c?.builtin ? '' : `<button class="dt-btn dt-btn--ghost dt-btn--s ds-del" data-act="delete">${ICON.trash}지우기</button>`}
              </div>
              <div class="ds-confirm" aria-live="polite"></div>
            </div>
          </section>
        </div>
        <footer class="ds-foot">
          <p class="ds-foot-note">${noMusic ? '음악을 고르지 않으면 소리 없이 춰요.' : ''}</p>
          <button class="dt-btn dt-btn--primary dt-btn--l" data-act="start" ${c ? '' : 'disabled'}>이 안무로 시작하기</button>
        </footer>
      </div>
      <input type="file" hidden data-file="music" accept="audio/*,video/*">
      <input type="file" hidden data-file="json" accept=".json,application/json">`;
    this.canvas = this.root.querySelector('.ds-preview');
    this.#wireList();
  }

  #wireList() {
    const R = this.root;
    R.querySelectorAll('.ds-row').forEach(b => (b.onclick = () => {
      this.#stopPreview();
      this.sel = this.list.find(c => c.id === b.dataset.id);
      lastId = this.sel.id;
      sfx.pop();
      this.#renderList();
      this.root.querySelector(`.ds-row[data-id="${this.sel.id}"]`)?.focus();
    }));
    const act = (name, fn) => { const b = R.querySelector(`[data-act="${name}"]`); if (b) b.onclick = fn; };
    act('back', () => { this.#stopPreview(); this.onBack(); });
    act('start', () => this.#start());
    act('record', () => { this.#stopPreview(); this.#renderRecord(); });
    act('extract', () => { this.#stopPreview(); this.#renderExtract(); });
    act('import', () => R.querySelector('[data-file="json"]').click());
    act('music', () => R.querySelector('[data-file="music"]').click());
    act('music-clear', () => { musicFiles.delete(this.sel.id); this.#stopPreview(); this.#renderList(); });
    act('preview', () => (this.preview ? this.#stopPreview(true) : this.#startPreview()));
    act('export', () => this.#export());
    act('delete', () => this.#askDelete());
    R.querySelector('[data-file="music"]').onchange = e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      musicFiles.set(this.sel.id, f);
      this.#stopPreview();
      this.#renderList();
      this.host.ui.toast(`음악을 골랐어요: ${f.name}`);
    };
    R.querySelector('[data-file="json"]').onchange = async e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      if (f.size > 30 * 1024 * 1024) return this.host.ui.toast('파일이 너무 커요. 30MB보다 작은 안무 파일을 골라 주세요', 'error', 5);
      const { choreo, error } = importChoreo(await f.text());
      if (error) return this.host.ui.toast(`${error}. 내보내기로 만든 파일인지 확인해 주세요`, 'error', 5);
      await this.#addChoreo(choreo);
      this.host.ui.toast(`'${choreo.title}' 안무를 불러왔어요`);
    };
    const title = R.querySelector('[data-field="title"]');
    if (title) title.onchange = () => {
      const v = title.value.trim().slice(0, 40);
      if (!v) { title.value = this.sel.title; return; }
      this.sel.title = v;
      saveDance(this.sel);
      R.querySelector(`.ds-row[data-id="${this.sel.id}"] b`).textContent = v;
    };
    const range = R.querySelector('[data-field="offset"]');
    range.oninput = () => {
      const v = Math.round(Number(range.value) * 100) / 100;
      range.nextElementSibling.textContent = offsetText(v);
      if (this.sel.builtin) {
        this.offsets[this.sel.id] = v;
        clearTimeout(this.saveTm);
        this.saveTm = setTimeout(() => setPref('danceOffsets', this.offsets), 300);
      } else {
        this.sel.offset = v;
        clearTimeout(this.saveTm);
        this.saveTm = setTimeout(() => saveDance(this.sel), 300);
      }
    };
    R.querySelector('[data-field="mirror"]').onchange = e => {
      this.mirror = e.target.checked;
      setPref('danceMirror', this.mirror);
    };
  }

  #musicChoice(ch = this.sel) {
    const f = musicFiles.get(ch.id);
    if (f) return { kind: 'file', file: f };
    return ch.builtin ? { kind: 'synth' } : { kind: 'none' };
  }

  #start() {
    if (!this.sel) return;
    this.#stopPreview();
    sfx.pop();
    lastId = this.sel.id;
    this.onStart({ dance: { choreo: this.sel, music: this.#musicChoice(), offset: this.offset, mirror: this.mirror } });
  }

  async #addChoreo(ch) {
    const ok = await saveDance(ch);
    if (!ok) this.host.ui.toast('이 브라우저에는 저장하지 못했어요. 창을 닫기 전에 JSON으로 내보내 두세요', 'error', 6);
    this.list.splice(builtinChoreos().length, 0, ch);
    this.sel = ch;
    lastId = ch.id;
    this.#renderList();
  }

  #export() {
    const ch = this.sel;
    const blob = new Blob([exportText(ch)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${ch.title.replace(/[\\/:*?"<>|]+/g, '_')}.dance.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    this.host.ui.toast('안무 파일을 내려받았어요');
  }

  #askDelete() {
    const ch = this.sel;
    const box = this.root.querySelector('.ds-confirm');
    box.innerHTML = `<div class="confirm" role="alert"><b>'${esc(ch.title)}' 안무를 지울까요?</b>
      <p>지우면 되돌릴 수 없어요. JSON으로 내보내 두면 나중에 다시 불러올 수 있어요.</p>
      <div class="confirm-actions"><button class="dt-btn dt-btn--ghost dt-btn--s" data-no>닫기</button>
      <button class="dt-btn dt-btn--critical dt-btn--s" data-yes>안무 지우기</button></div></div>`;
    box.querySelector('[data-no]').onclick = () => (box.innerHTML = '');
    box.querySelector('[data-yes]').onclick = async () => {
      this.#stopPreview();
      await deleteDance(ch.id);
      musicFiles.delete(ch.id);
      this.list = this.list.filter(c => c !== ch);
      this.sel = this.list[0];
      this.#renderList();
      this.host.ui.toast(`'${ch.title}' 안무를 지웠어요`);
    };
    box.querySelector('[data-no]').focus();
  }

  // ---------- 미리 보기 (음악과 함께) ----------
  async #startPreview() {
    const ch = this.sel;
    const m = makeMusic(ch, this.#musicChoice());
    this.preview = m;
    this.#syncPreviewBtn();
    const ok = await m.start(0);
    if (ok === false && this.preview === m) {
      this.host.ui.toast('음악을 틀지 못했어요. 다른 파일을 골라 주세요', 'error', 4);
      this.#stopPreview(true);
    }
  }
  #stopPreview(updateBtn = false) {
    if (this.preview) this.preview.dispose();
    this.preview = null;
    this.previewT0 = performance.now() / 1000;
    if (updateBtn) this.#syncPreviewBtn();
  }
  #syncPreviewBtn() {
    const b = this.root.querySelector('[data-act="preview"]');
    if (b) b.innerHTML = this.preview ? `${ICON.stop}미리 보기 멈추기` : `${ICON.play}음악과 미리 보기`;
  }

  // ---------------------------------------------------------
  //  2) 웹캠 녹화
  // ---------------------------------------------------------
  #renderRecord(prevTitle = '') {
    this.view = 'record';
    this.root.classList.remove('capturing');
    const cfg = CONFIG.games.dance;
    this.recFile = this.recFile || null;
    this.root.innerHTML = `
      <div class="ds ui ds-narrow" role="region" aria-labelledby="ds-title">
        <header class="ds-head">
          <button class="dt-btn dt-btn--ghost dt-btn--s" data-act="cancel">${ICON.back}안무 목록으로</button>
          <div class="ds-head-text"><p class="ds-kicker">새 안무 만들기</p><h2 id="ds-title">웹캠으로 녹화하기</h2></div>
        </header>
        <div class="ds-form">
          <ol class="ds-steps">
            <li>음악 파일을 고르면 녹화할 때 같이 틀어요. 안 골라도 돼요.</li>
            <li>녹화 시작을 누르고 ${cfg.recordDelaySec}초 안에 카메라 앞 2~3m에 서요.</li>
            <li>음악이 끝나면 저절로 멈춰요. 멈추기 버튼이나 ESC로도 멈출 수 있어요.</li>
          </ol>
          <label class="ui-field"><span>안무 이름</span><input type="text" maxlength="40" data-field="title" value="${esc(prevTitle || '새 안무')}"></label>
          <div class="ds-music">
            <div class="set-label"><b>음악</b><small>${this.recFile ? esc(this.recFile.name) : '고르지 않음'}</small></div>
            <div class="ds-music-btns">
              <button class="dt-btn dt-btn--weak dt-btn--s" data-act="music">${ICON.music}음악 파일 고르기</button>
              ${this.recFile ? '<button class="dt-btn dt-btn--ghost dt-btn--s" data-act="music-clear">음악 빼기</button>' : ''}
            </div>
          </div>
          <div class="set-row stack" ${this.recFile ? 'hidden' : ''}>
            <span class="set-label"><b id="ds-len-l">녹화 길이</b><small>음악이 없을 때만 써요.</small></span>
            <div class="dt-seg" role="radiogroup" aria-labelledby="ds-len-l">
              ${[15, 30, 60].map(v => `<label><input type="radio" name="ds-len" value="${v}" ${v === (this.recLen || 30) ? 'checked' : ''}><span>${v}초</span></label>`).join('')}
            </div>
          </div>
          <p class="ds-note">${ICON.lock}영상은 저장하지 않아요. 관절 위치 숫자만 저장해요.</p>
        </div>
        <footer class="ds-foot">
          <p class="ds-foot-note">${this.host.debug ? '디버그 모드: 가짜 몸으로 녹화해요. 마우스를 누르고 움직이면 오른팔이 따라가요.' : ''}</p>
          <button class="dt-btn dt-btn--primary dt-btn--l" data-act="go">${CONFIG.games.dance.recordDelaySec}초 뒤 녹화 시작</button>
        </footer>
      </div>
      <input type="file" hidden data-file="music" accept="audio/*,video/*">`;
    const R = this.root;
    R.querySelector('[data-act="cancel"]').onclick = () => this.#renderList();
    R.querySelector('[data-act="music"]').onclick = () => R.querySelector('[data-file="music"]').click();
    const clr = R.querySelector('[data-act="music-clear"]');
    if (clr) clr.onclick = () => { this.recFile = null; this.#renderRecord(R.querySelector('[data-field="title"]').value); };
    R.querySelector('[data-file="music"]').onchange = e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (f) { this.recFile = f; this.#renderRecord(R.querySelector('[data-field="title"]').value); }
    };
    R.querySelectorAll('input[name="ds-len"]').forEach(r => (r.onchange = () => (this.recLen = Number(r.value))));
    R.querySelector('[data-act="go"]').onclick = () => {
      const title = R.querySelector('[data-field="title"]').value.trim() || '새 안무';
      this.#beginRecord(title);
    };
  }

  #beginRecord(title) {
    const cfg = CONFIG.games.dance;
    sfx.pop();
    this.cap = { kind: 'record', title, phase: 'wait', t0: performance.now() / 1000, samples: [], music: this.recFile ? new FileMusic(this.recFile) : null, len: this.recFile ? cfg.recordMaxSec : (this.recLen || 30), beeped: -1 };
    this.#showCaptureBar('녹화 멈추기');
    this.capT = 0;
    this.capDelay = cfg.recordDelaySec;
  }

  async #recordStep(dt) {
    const cap = this.cap;
    const now = performance.now() / 1000;
    if (cap.phase === 'wait') {
      const left = this.capDelay - (now - cap.t0);
      const n = Math.ceil(left);
      if (n !== cap.beeped && n > 0 && n <= 3) { cap.beeped = n; sfx.beep(); }
      if (left <= 0) {
        cap.phase = 'rec';
        sfx.go();
        cap.recT0 = now;
        if (cap.music) {
          const ok = await cap.music.start(0);
          if (!ok) { this.host.ui.toast('음악을 틀지 못해서 음악 없이 녹화해요', 'error', 4); cap.music.dispose(); cap.music = null; cap.len = 30; }
        }
      }
      return;
    }
    if (cap.phase !== 'rec') return;
    const t = cap.music ? cap.music.time : now - cap.recT0;
    const res = this.results();
    if (res && res !== cap.lastRes) {
      cap.lastRes = res;
      const pose = biggest(res);
      if (pose) {
        const f = fromLandmarks(pose.lm, res.aspect || 16 / 9, this.host.debug ? false : this.host.mirror);
        if (f) cap.samples.push({ t, ...f });
      }
    }
    cap.t = t;
    const musicEnded = cap.music && cap.music.el.ended;
    if (musicEnded || t >= cap.len) this.#endRecord();
  }

  #endRecord(cancel = false) {
    const cap = this.cap;
    if (!cap) return;
    this.cap = null;
    cap.music?.dispose();
    this.#hideCaptureBar();
    if (cancel || cap.phase !== 'rec') { this.#renderRecord(cap.title); return; }
    sfx.ding();
    const ch = buildChoreo(cap.samples, { title: cap.title, song: this.recFile?.name || '', source: 'webcam', fps: CONFIG.games.dance.recordFps });
    // 음악 시간으로 녹화했으니, 첫 장면이 음악 몇 초에 있었는지를 싱크 값으로
    if (ch && cap.samples.length) ch.offset = Math.round(Math.max(0, cap.samples[0].t) * 100) / 100;
    if (!ch) {
      this.host.ui.toast('몸이 잘 안 보여서 안무를 만들지 못했어요. 카메라 앞 2~3m에 서서 다시 녹화해 주세요', 'error', 6);
      this.#renderRecord(cap.title);
      return;
    }
    this.#renderReview(ch, this.recFile, () => this.#renderRecord(cap.title));
  }

  // ---------------------------------------------------------
  //  3) 영상 파일에서 뽑기
  // ---------------------------------------------------------
  #renderExtract() {
    this.view = 'extract';
    this.root.classList.remove('capturing');
    const f = this.exFile;
    const canRun = !this.host.debug;
    this.root.innerHTML = `
      <div class="ds ui ds-narrow" role="region" aria-labelledby="ds-title">
        <header class="ds-head">
          <button class="dt-btn dt-btn--ghost dt-btn--s" data-act="cancel">${ICON.back}안무 목록으로</button>
          <div class="ds-head-text"><p class="ds-kicker">새 안무 만들기</p><h2 id="ds-title">영상 파일에서 뽑기</h2></div>
        </header>
        <div class="ds-form">
          <ol class="ds-steps">
            <li>이 컴퓨터에 있는 춤 영상(mp4 등)을 골라요. 한 사람이 크게 나오는 영상이 좋아요.</li>
            <li>뽑기를 누르면 영상을 ${CONFIG.games.dance.extractRate}배 빠르기로 틀면서 관절을 찾아요.</li>
            <li>다 뽑으면 미리 보고 저장해요. 그 영상 소리를 음악으로 쓸 수 있어요.</li>
          </ol>
          <div class="ds-music">
            <div class="set-label"><b>영상 파일</b><small>${f ? esc(f.name) : '고르지 않음'}</small></div>
            <div class="ds-music-btns"><button class="dt-btn dt-btn--weak dt-btn--s" data-act="file">${ICON.film}영상 파일 고르기</button></div>
          </div>
          <label class="ui-field"><span>안무 이름</span><input type="text" maxlength="40" data-field="title" value="${esc(this.exTitle || (f ? f.name.replace(/\.[^.]+$/, '') : '새 안무'))}"></label>
          <label class="ui-switch-row"><span>좌우가 뒤집힌 거울 모드 연습 영상이에요</span><input type="checkbox" role="switch" class="dt-switch-l" data-field="flip" ${this.exFlip ? 'checked' : ''}></label>
          <p class="ds-note">${ICON.lock}영상은 이 컴퓨터 안에서만 읽고, 저장하거나 올리지 않아요.</p>
        </div>
        <footer class="ds-foot">
          <p class="ds-foot-note">${canRun ? '' : '디버그 모드에서는 동작 인식이 꺼져 있어서 쓸 수 없어요.'}</p>
          <button class="dt-btn dt-btn--primary dt-btn--l" data-act="go" ${f && canRun ? '' : 'disabled'}>관절 뽑기 시작</button>
        </footer>
      </div>
      <input type="file" hidden data-file="video" accept="video/*">`;
    const R = this.root;
    const keep = () => { this.exTitle = R.querySelector('[data-field="title"]').value; this.exFlip = R.querySelector('[data-field="flip"]').checked; };
    R.querySelector('[data-act="cancel"]').onclick = () => this.#renderList();
    R.querySelector('[data-act="file"]').onclick = () => R.querySelector('[data-file="video"]').click();
    R.querySelector('[data-file="video"]').onchange = e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      keep();
      if (!this.exFile || this.exTitle === this.exFile.name.replace(/\.[^.]+$/, '') || this.exTitle === '새 안무') this.exTitle = file.name.replace(/\.[^.]+$/, '');
      this.exFile = file;
      this.#renderExtract();
    };
    R.querySelector('[data-act="go"]').onclick = () => { keep(); this.#beginExtract(); };
  }

  async #beginExtract() {
    if (!this.modelReady()) {
      this.host.ui.toast('동작 인식을 준비하고 있어요. 잠시 뒤에 다시 눌러 주세요');
      return;
    }
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const url = URL.createObjectURL(this.exFile);
    v.src = url;
    const ok = await new Promise(res => {
      v.onloadeddata = () => res(true);
      v.onerror = () => res(false);
      setTimeout(() => res(v.readyState >= 2), 8000);
    });
    if (!ok || !v.videoWidth) {
      URL.revokeObjectURL(url);
      this.host.ui.toast('이 영상 파일은 열지 못했어요. mp4 파일로 바꿔서 다시 골라 주세요', 'error', 6);
      return;
    }
    sfx.pop();
    this.holdCamera(true);
    this.cap = { kind: 'extract', v, url, samples: [], lastTime: -1, flip: !!this.exFlip, title: (this.exTitle || '새 안무').trim() || '새 안무', lastPose: null };
    this.#showCaptureBar('뽑기 멈추기');
    v.playbackRate = CONFIG.games.dance.extractRate;
    try { await v.play(); } catch { /* 소리 없는 영상은 바로 재생돼요 */ }
    const onFrame = (now, meta) => {
      const cap = this.cap;
      if (!cap || cap.v !== v) return;
      this.#extractFrame(meta?.mediaTime ?? v.currentTime);
      if (!v.ended) v.requestVideoFrameCallback(onFrame);
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame);
    else this.cap.poll = true;
  }

  #extractFrame(t) {
    const cap = this.cap;
    if (!cap || t === cap.lastTime) return;
    cap.lastTime = t;
    const res = this.detectVideo(cap.v, performance.now());
    if (!res) return;
    const pose = biggest(res);
    cap.lastPose = pose;
    cap.lastAspect = res.aspect;
    if (!pose) return;
    // 인식 결과는 화면 설정에 따라 거울로 뒤집혀 나와요 → 영상 그대로의 좌우로 되돌리고, 거울 연습 영상이면 한 번 더 뒤집기
    const mirrored = this.host.mirror !== cap.flip;
    const f = fromLandmarks(pose.lm, res.aspect || 16 / 9, mirrored);
    if (f) cap.samples.push({ t, ...f });
  }

  #endExtract(cancel = false) {
    const cap = this.cap;
    if (!cap) return;
    this.cap = null;
    cap.v.pause();
    cap.v.removeAttribute('src');
    try { cap.v.load(); } catch { /* 무시 */ }
    URL.revokeObjectURL(cap.url);
    this.holdCamera(false);
    this.#hideCaptureBar();
    if (cancel && cap.samples.length < 30) { this.#renderExtract(); return; }
    const ch = buildChoreo(cap.samples, { title: cap.title, song: this.exFile.name, source: 'video', fps: CONFIG.games.dance.recordFps });
    if (!ch) {
      this.host.ui.toast('영상에서 사람을 잘 찾지 못했어요. 한 사람이 크게 나오는 영상으로 해 주세요', 'error', 6);
      this.#renderExtract();
      return;
    }
    // 처음부터 뽑았으면 영상 시간과 안무 시간이 같아서 그 영상 소리를 그대로 음악으로 쓸 수 있어요
    ch.offset = 0;
    const firstT = cap.samples[0].t;
    if (firstT > 0.05) {
      // 영상 앞부분에 사람이 없었으면 그만큼 안무를 늦게 시작
      ch.offset = Math.round(firstT * 100) / 100;
    }
    sfx.ding();
    this.#renderReview(ch, this.exFile, () => this.#renderExtract());
  }

  // ---------------------------------------------------------
  //  4) 저장하기 전에 확인
  // ---------------------------------------------------------
  #renderReview(ch, file, redo) {
    this.view = 'review';
    this.pending = { ch, file };
    this.root.classList.remove('capturing');
    this.root.innerHTML = `
      <div class="ds ui ds-review" role="region" aria-labelledby="ds-title">
        <header class="ds-head">
          <div class="ds-head-text"><p class="ds-kicker">새 안무, ${fmtTime(ch.duration)}</p><h2 id="ds-title">이대로 저장할까요?</h2></div>
        </header>
        <div class="ds-body ds-body-review">
          <div class="ds-stage"><canvas class="ds-preview" aria-label="새 안무 미리 보기"></canvas></div>
          <div class="ds-fields">
            <label class="ui-field"><span>안무 이름</span><input type="text" maxlength="40" data-field="title" value="${esc(ch.title)}"></label>
            <p class="ds-note">왼쪽 인형이 방금 만든 안무예요. 팔다리가 이상하게 튀면 다시 만들어 주세요.</p>
            <p class="ds-note">${file ? `음악: ${esc(file.name)}. 다음에 이 안무를 할 때는 같은 파일을 다시 골라야 해요.` : '음악 없이 만든 안무예요.'}</p>
          </div>
        </div>
        <footer class="ds-foot">
          <button class="dt-btn dt-btn--ghost dt-btn--l" data-act="discard">버리기</button>
          <button class="dt-btn dt-btn--weak dt-btn--l" data-act="redo">다시 만들기</button>
          <button class="dt-btn dt-btn--primary dt-btn--l" data-act="save">안무 저장하기</button>
        </footer>
      </div>`;
    this.canvas = this.root.querySelector('.ds-preview');
    this.previewT0 = performance.now() / 1000;
    const R = this.root;
    R.querySelector('[data-act="discard"]').onclick = () => { this.pending = null; this.#renderList(); };
    R.querySelector('[data-act="redo"]').onclick = () => { this.pending = null; redo(); };
    R.querySelector('[data-act="save"]').onclick = async () => {
      ch.title = R.querySelector('[data-field="title"]').value.trim().slice(0, 40) || ch.title;
      if (file) musicFiles.set(ch.id, file);
      this.pending = null;
      await this.#addChoreo(ch);
      this.host.ui.toast(`'${ch.title}' 안무를 저장했어요`);
    };
  }

  // ---------------------------------------------------------
  //  녹화·뽑기 중 아래쪽 멈춤 버튼
  // ---------------------------------------------------------
  #showCaptureBar(label) {
    this.root.classList.add('capturing');
    let bar = this.root.querySelector('.ds-capbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'ds-capbar ui';
      this.root.appendChild(bar);
    }
    bar.innerHTML = `<button class="dt-btn dt-btn--neutral dt-btn--l" data-act="stop">${ICON.stop}${label}</button>`;
    bar.querySelector('button').onclick = () => this.#stopCapture();
  }
  #hideCaptureBar() {
    this.root.classList.remove('capturing');
    this.root.querySelector('.ds-capbar')?.remove();
  }
  #stopCapture() {
    if (!this.cap) return;
    if (this.cap.kind === 'record') this.#endRecord(this.cap.phase !== 'rec');
    else this.#endExtract(false);
  }

  // ---------------------------------------------------------
  //  main.js가 부르는 것들
  // ---------------------------------------------------------
  update(dt) {
    if (this.cap?.kind === 'record') this.#recordStep(dt);
    if (this.cap?.kind === 'extract') {
      const v = this.cap.v;
      if (this.cap.poll) this.#extractFrame(v.currentTime);
      if (v.ended) this.#endExtract(false);
    }
  }

  onEscape() {
    if (this.cap) { this.#stopCapture(); return true; }
    if (this.view === 'record' || this.view === 'extract') { this.#renderList(); return true; }
    if (this.view === 'review') return true; // 실수로 날리지 않게
    return false;
  }

  render(c) {
    const { w, h } = this.host.size();
    const cap = this.cap;
    if (cap?.kind === 'extract') this.#renderExtractView(c, w, h);
    else if (cap?.kind === 'record') this.#renderRecordView(c, w, h);
    else this.host.drawCamera(c, 0.72);
    if (!cap) this.#drawPreview();
  }

  #renderRecordView(c, w, h) {
    const cap = this.cap;
    this.host.drawCamera(c, 0.15);
    drawLandmarks(c, this.results(), this.host.camRect());
    const now = performance.now() / 1000;
    if (cap.phase === 'wait') {
      const left = Math.max(0, this.capDelay - (now - cap.t0));
      strokeText(c, `${Math.ceil(left)}`, w / 2, h * 0.45, { size: h * 0.25, fill: '#FFD400' });
      strokeText(c, '카메라 앞 2~3m에 서 주세요', w / 2, h * 0.65, { size: h * 0.05, fill: '#fff', font: "'Jua'", line: 0.2 });
    } else {
      // 녹화 중 표시
      c.fillStyle = '#FF3D3D';
      c.globalAlpha = 0.6 + 0.4 * Math.sin(now * 6);
      c.beginPath();
      c.arc(h * 0.07, h * 0.07, h * 0.022, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
      const total = cap.music ? cap.music.duration || CONFIG.games.dance.recordMaxSec : cap.len;
      strokeText(c, `녹화 중 ${fmtTime(cap.t || 0)} / ${fmtTime(Math.min(total, CONFIG.games.dance.recordMaxSec))}`, h * 0.11, h * 0.07, { size: h * 0.04, fill: '#fff', font: "'Jua'", align: 'left', line: 0.2 });
      strokeText(c, `관절 ${cap.samples.length}장면 저장`, h * 0.11, h * 0.12, { size: h * 0.028, fill: 'rgba(255,255,255,.8)', font: "'Jua'", align: 'left', line: 0.2 });
    }
  }

  #renderExtractView(c, w, h) {
    const cap = this.cap;
    const v = cap.v;
    c.fillStyle = '#121418';
    c.fillRect(0, 0, w, h);
    // 영상 (맞춰 넣기)
    // 아래쪽 멈춤 버튼과 겹치지 않게 영상은 화면 높이의 68%까지
    const s = Math.min((w * 0.9) / v.videoWidth, (h * 0.68) / v.videoHeight);
    const vw = v.videoWidth * s, vh = v.videoHeight * s, x = (w - vw) / 2, y = h * 0.05;
    c.drawImage(v, x, y, vw, vh);
    // 찾은 관절 (화면 설정의 거울 모드에 맞춰 나온 값 → 영상 좌표로)
    if (cap.lastPose) {
      const lm = cap.lastPose.lm;
      const fx = p => (this.host.mirror ? 1 - p.x : p.x);
      c.strokeStyle = '#FFD400';
      c.lineWidth = Math.max(3, h * 0.006);
      c.lineCap = 'round';
      c.beginPath();
      for (const [a, b] of [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]) {
        if (lm[a].v < 0.4 || lm[b].v < 0.4) continue;
        c.moveTo(x + fx(lm[a]) * vw, y + lm[a].y * vh);
        c.lineTo(x + fx(lm[b]) * vw, y + lm[b].y * vh);
      }
      c.stroke();
    }
    // 진행 막대
    const k = v.duration ? v.currentTime / v.duration : 0;
    const bw = w * 0.5, bx = (w - bw) / 2, by = y + vh + h * 0.03;
    roundRectPath(c, bx, by, bw, h * 0.016, h * 0.008);
    c.fillStyle = 'rgba(255,255,255,.2)';
    c.fill();
    roundRectPath(c, bx, by, Math.max(h * 0.016, bw * clamp(k, 0, 1)), h * 0.016, h * 0.008);
    c.fillStyle = '#5BE7FF';
    c.fill();
    strokeText(c, `관절 뽑는 중 ${Math.round(k * 100)}%  (${cap.samples.length}장면)`, w / 2, by + h * 0.045, { size: h * 0.03, fill: '#fff', font: "'Jua'", line: 0.2 });
  }

  // 오른쪽 작은 무대에 고른 안무 미리 보기
  #drawPreview() {
    const cv = this.canvas;
    if (!cv || !cv.isConnected) return;
    const ch = this.view === 'review' ? this.pending?.ch : this.view === 'list' ? this.sel : null;
    if (!ch) return;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (!W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d');
    const now = performance.now() / 1000;
    let t;
    if (this.preview && this.view === 'list') t = this.preview.time - this.offset;
    else t = (now - this.previewT0) % (ch.duration + 1);
    const bpm = ch.bpm || 120;
    g.setTransform(1, 0, 0, 1, 0, 0);
    drawStage(g, W, H, now, Math.max(0, t) / (60 / bpm));
    const s = H * 0.17;
    const pose = poseAt(ch, clamp(t, 0, ch.duration));
    drawAvatar(g, placePose(pose, { x: W / 2, y: H * 0.6, s, mirror: this.mirror, rootScale: 0.4 }), s, { t: now });
    // 시간
    g.font = `${Math.round(H * 0.045)}px 'Jua', sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.textAlign = 'left';
    g.textBaseline = 'top';
    g.fillText(`${fmtTime(Math.max(0, t))} / ${fmtTime(ch.duration)}`, H * 0.04, H * 0.04);
    if (this.preview && this.preview.duration && this.preview.time >= this.preview.duration - 0.05) this.#stopPreview(true);
  }

  close() {
    this.closed = true;
    this.#stopPreview();
    if (this.cap?.kind === 'record') { this.cap.music?.dispose(); this.cap = null; }
    if (this.cap?.kind === 'extract') { this.cap.v.pause(); URL.revokeObjectURL(this.cap.url); this.cap = null; }
    this.holdCamera(false);
  }
}

function offsetText(v) {
  if (Math.abs(v) < 0.001) return '0초 (그대로)';
  return v > 0 ? `안무 ${v.toFixed(2)}초 늦게` : `안무 ${(-v).toFixed(2)}초 먼저`;
}

function biggest(res) {
  if (!res?.pose?.length) return null;
  return res.pose.reduce((a, b) => ((b.box?.h || 0) > (a.box?.h || 0) ? b : a));
}
