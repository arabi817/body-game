// =============================================================
//  ui.js — 예능 자막, 카운트다운, 안내 메시지, 결과 화면
// =============================================================
import { sfx } from './sound.js';
import { sleep } from './util.js';
import { addRecord, renameRecord, topRecords } from './store.js';
import { cloud } from './cloud.js';
import { whoLabel } from './board.js';

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------
//  예능 자막
//  ui.caption('대박!', { color:'yellow', y:40, size:10 })
//   color: yellow | pink | sky | white | red | blue | mint
//   x, y : 화면에서의 위치 (%), size: 글자 크기 (화면 가로의 1%가 1)
//   style: 'pop'(글자만) | 'bar'(색 띠 위에 글자)
// ------------------------------------------------------------
export function caption(text, { color = 'yellow', x = 50, y = 42, size = 9, rot = null, hold = 1.1,
  style = 'pop', sub = '', sound = null } = {}) {
  const layer = $('#captions');
  const el = document.createElement('div');
  el.className = `cap cap-${style} cap-${color}`;
  const r = rot ?? (Math.random() * 8 - 4);
  el.style.cssText = `left:${x}%;top:${y}%;font-size:calc(${size} * var(--u));--rot:${r}deg`;
  el.innerHTML = `<span class="cap-text" data-text="${esc(text)}">${esc(text)}</span>` +
    (sub ? `<span class="cap-sub">${esc(sub)}</span>` : '');
  layer.appendChild(el);
  if (sound && sfx[sound]) sfx[sound]();
  const anim = el.animate([
    { transform: `translate(-50%,-50%) scale(0.2) rotate(${r - 18}deg)`, opacity: 0 },
    { transform: `translate(-50%,-50%) scale(1.22) rotate(${r + 3}deg)`, opacity: 1, offset: 0.55 },
    { transform: `translate(-50%,-50%) scale(0.94) rotate(${r}deg)`, offset: 0.8 },
    { transform: `translate(-50%,-50%) scale(1) rotate(${r}deg)`, opacity: 1 },
  ], { duration: 380, easing: 'ease-out', fill: 'forwards' });
  anim.finished.then(() => sleep(hold * 1000)).then(() => {
    const out = el.animate([
      { transform: `translate(-50%,-50%) scale(1) rotate(${r}deg)`, opacity: 1 },
      { transform: `translate(-50%,-62%) scale(1.08) rotate(${r}deg)`, opacity: 0 },
    ], { duration: 260, easing: 'ease-in', fill: 'forwards' });
    return out.finished;
  }).then(() => el.remove()).catch(() => el.remove());
  return el;
}

export function clearCaptions() {
  $('#captions').innerHTML = '';
}

// ------------------------------------------------------------
//  카운트다운 "3, 2, 1, 시작!"
// ------------------------------------------------------------
export async function countdown(stepSec = 0.85, words = ['3', '2', '1']) {
  for (const w of words) {
    caption(w, { color: 'white', size: 22, y: 46, rot: 0, hold: stepSec - 0.55 });
    sfx.beep();
    await sleep(stepSec * 1000);
  }
  caption('시작!', { color: 'yellow', size: 16, y: 46, rot: -4, hold: 0.5 });
  sfx.go();
}

// ------------------------------------------------------------
//  작은 안내 (화면 아래)
// ------------------------------------------------------------
// 1~2줄, 3초 뒤 사라짐. 문제가 생긴 경우(error)에만 앞에 경고 아이콘
const WARN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.1"/></svg>';
let toastTimer = 0;
export function toast(msg, type = 'info', sec = 3) {
  const el = $('#toast');
  el.innerHTML = (type === 'error' ? WARN_SVG : '') + `<span>${esc(msg)}</span>`;
  el.className = `ui on ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'ui'), sec * 1000);
}

// ------------------------------------------------------------
//  불러오는 중 표시
// ------------------------------------------------------------
export function loading(on, msg = '준비 중이에요') {
  const el = $('#loading');
  el.hidden = !on;
  if (on) el.querySelector('.loading-msg').textContent = msg;
}

// ------------------------------------------------------------
//  일시정지 안내 ("2P가 안 보여요!")
// ------------------------------------------------------------
let pauseShown = null;
export function pause(info) {
  const el = $('#pause');
  if (!info) {
    el.hidden = true;
    pauseShown = null;
    return;
  }
  const key = info.title + info.sub + (info.who ?? '');
  if (pauseShown === key) return;
  if (!pauseShown) sfx.warn();
  pauseShown = key;
  el.hidden = false;
  el.dataset.who = info.who ?? '';
  const t = el.querySelector('.pause-title');
  t.textContent = info.title;
  t.dataset.text = info.title;
  el.querySelector('.pause-sub').textContent = info.sub || '';
}

// ------------------------------------------------------------
//  결과 화면
// ------------------------------------------------------------
//  data = {
//    gameId, gameTitle, mode: 1|2,
//    unit: '개',                      점수 뒤에 붙는 말
//    higherIsBetter: true,           점수가 클수록 좋은지
//    format: n => String(n),          점수를 글자로 (달리기 기록 등)
//    players: [{ score, title }],     1인용은 한 명
//    winner: 0 | 1 | -1(무승부)        2인용만
//  }
//  onAgain(), onMenu() : 버튼을 눌렀을 때
// 창이 낮아서 아래 버튼이 잘리면, 그 화면만 크기 단위(--u)를 줄여서 딱 맞춰요
// (--u는 화면 비율만 보고 정해져서, 내용이 많은 결과 화면은 16:9에서도 아래가 넘칠 수 있어요)
function unitPx(el) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:calc(100 * var(--u));height:0';
  el.appendChild(probe);
  const px = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return px;
}
export function fitScreen(root, lastSel) {
  root.style.removeProperty('--u');
  for (let i = 0; i < 4; i++) {
    const last = root.querySelector(lastSel);
    if (!last || !root.classList.contains('on')) return;
    const need = last.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(last).marginBottom) || 0) - root.getBoundingClientRect().top;
    const have = root.clientHeight;
    if (need <= have + 0.5) return;
    root.style.setProperty('--u', `${(unitPx(root) * have / need).toFixed(2)}px`);
  }
}
let fitBound = false;

export async function showResult(data, { onAgain, onMenu }) {
  const root = $('#scr-result');
  const fmt = data.format || (n => String(n));
  const two = data.mode === 2;
  root.className = 'screen on';
  root.classList.toggle('two', two);

  // 기록 저장 (닉네임은 나중에 바꿀 수 있음). 기록판은 recordKey (없으면 게임 id)
  const board = data.recordKey || data.gameId;
  const ids = data.noRecord ? [] : data.players.map((p, i) => addRecord(board, p.score, {
    higherIsBetter: data.higherIsBetter !== false,
    label: two ? `${i + 1}P` : '',
    text: p.text || '',
  }));
  // 학기 순위표에도 올리기 (선생님이 로그인한 컴퓨터만)
  const semester = !data.noRecord && cloud.ready();
  if (semester) ids.forEach((id, i) => cloud.submit({
    id, board, score: data.players[i].score, higherIsBetter: data.higherIsBetter !== false,
    label: two ? `${i + 1}P` : '', text: data.players[i].text || '',
  }));

  const panels = data.players.map((p, i) => `
    <div class="res-player ${two ? (i ? 'p2' : 'p1') : 'solo'}" data-i="${i}">
      ${two ? `<div class="res-label">${i + 1}P</div>` : ''}
      <div class="res-crown" aria-hidden="true">${CROWN_SVG}</div>
      <div class="res-score ${p.text ? 'text' : ''}"><b>${p.text ? esc(p.text) : '0'}</b><small>${esc(data.unit || '')}</small></div>
      <div class="res-title"><span class="res-title-tag">칭호</span><span class="res-title-text">${esc(p.title || '')}</span></div>
      ${p.note ? `<p class="res-note">${esc(p.note)}</p>` : ''}
      <label class="res-nick" ${data.noRecord ? 'hidden' : ''}>
        <span>${semester ? '닉네임 (선택, 실명 말고 별명)' : '닉네임 (선택)'}</span>
        <input type="text" maxlength="10" placeholder="${two ? `${i + 1}P` : '익명'}" data-id="${ids[i]}" autocomplete="off">
      </label>
    </div>`).join('');

  root.innerHTML = `
    <div class="res-bg"></div>
    <div class="res-head">
      <span class="res-tag">결과 발표</span>
      <h2>${esc(data.gameTitle)}</h2>
      ${data.subtitle ? `<p class="res-sub">${esc(data.subtitle)}</p>` : ''}
    </div>
    <div class="res-body">
      <div class="res-players">${panels}</div>
      <aside class="res-top" ${data.noRecord ? 'hidden' : ''}>
        <h3>${semester ? '이번 학기 TOP 5 <small>전체 반</small>' : '오늘의 TOP 5'}</h3>
        <ol class="res-top-list"></ol>
      </aside>
    </div>
    <div class="res-winner" hidden></div>
    <div class="res-actions">
      <button class="btn btn-yellow" data-hover id="res-again">다시 하기</button>
      <button class="btn btn-white" data-hover id="res-menu">메인으로</button>
    </div>`;

  // 이번 학기 순위(전체 반)를 받으면 그걸로, 못 받으면 이 컴퓨터의 오늘 기록으로
  let semList = null;
  const renderTop = () => {
    const list = semList || topRecords(board, 5);
    root.querySelector('.res-top-list').innerHTML = list.length
      ? list.map(r => `<li class="${ids.includes(r.id) ? 'me' : ''}"><span class="nick">${esc(semList ? whoLabel(r) : r.nick || r.label || '익명')}</span><b>${esc(r.text || fmt(r.score))}</b></li>`).join('')
      : '<li class="empty">아직 기록이 없어요</li>';
  };
  renderTop();
  fitScreen(root, '.res-actions');
  if (!fitBound) {
    fitBound = true;
    let t = 0;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { const r = $('#scr-result'); if (r.classList.contains('on')) fitScreen(r, '.res-actions'); }, 150); });
  }
  const fetchTop = async () => {
    const res = await cloud.top(board, 5);
    if (!res || !root.isConnected || !root.classList.contains('on')) return;
    semList = res.list;
    renderTop();
  };
  if (semester) { fetchTop(); setTimeout(fetchTop, 2500); }

  root.querySelectorAll('.res-nick input').forEach(inp => {
    inp.addEventListener('input', () => {
      renameRecord(inp.dataset.id, inp.value.trim());
      if (semester) {
        cloud.rename(inp.dataset.id, inp.value);
        if (semList) semList = semList.map(r => (r.id === inp.dataset.id ? { ...r, nick: inp.value.trim() } : r));
      }
      renderTop();
    });
    // 입력 중에는 단축키(스페이스, ESC 등)가 게임으로 가지 않게
    inp.addEventListener('keydown', e => e.stopPropagation());
  });
  root.querySelector('#res-again').onclick = onAgain;
  root.querySelector('#res-menu').onclick = onMenu;

  // ---- 연출: 두구두구 → 점수 → 칭호 → (2인) 승자 ----
  await sleep(250);
  sfx.drumroll(1.2);
  await sleep(1250);
  root.querySelectorAll('.res-score b').forEach((b, i) => { if (!data.players[i].text) countUp(b, data.players[i].score, fmt); });
  root.classList.add('show-score');
  await sleep(700);
  root.classList.add('show-title');
  sfx.dun();
  await sleep(600);
  if (two) {
    const w = data.winner;
    const box = root.querySelector('.res-winner');
    box.hidden = false;
    root.classList.add('show-winner');
    if (w === -1) {
      box.innerHTML = `<span class="cap-text" data-text="무승부!">무승부!</span>`;
      box.className = 'res-winner draw';
      sfx.aww();
    } else {
      box.innerHTML = `<span class="cap-text" data-text="${w + 1}P 승리!">${w + 1}P 승리!</span>`;
      box.className = `res-winner p${w + 1}`;
      root.querySelector(`.res-player[data-i="${w}"]`).classList.add('win');
      sfx.cheer();
    }
  } else {
    sfx.cheer();
  }
}

function countUp(el, target, fmt) {
  const isNum = typeof target === 'number' && Number.isFinite(target);
  if (!isNum) { el.textContent = fmt(target); return; }
  const t0 = performance.now(), dur = 600;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur);
    const v = target * (1 - Math.pow(1 - k, 3));
    el.textContent = k < 1 ? fmt(Number.isInteger(target) ? Math.round(v) : Math.round(v * 100) / 100) : fmt(target);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const CROWN_SVG = `<svg viewBox="0 0 120 80"><path d="M10 70 L18 22 L42 46 L60 10 L78 46 L102 22 L110 70 Z" fill="#FFD400" stroke="#17131F" stroke-width="7" stroke-linejoin="round"/><circle cx="18" cy="20" r="7" fill="#FF3D8B" stroke="#17131F" stroke-width="5"/><circle cx="60" cy="9" r="7" fill="#2EC4FF" stroke="#17131F" stroke-width="5"/><circle cx="102" cy="20" r="7" fill="#FF3D8B" stroke="#17131F" stroke-width="5"/></svg>`;
