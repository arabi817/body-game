// =============================================================
//  그림 바꾸기 확인 페이지 (art-check.html)
//  바꿀 수 있는 그림마다: 파일 이름, 권장 크기, 지금 보이는 그림(내 그림 또는 기본 그림)
// =============================================================
import * as sprites from './core/sprites.js';
import { CARD_ART, HOWTO_ART, VARIANT_ART } from './core/art.js';
import { drawExprFace } from './core/draw.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = ['run', 'face', 'fruit', 'rps', 'flappy', 'wall', 'dance', 'box'];
const KIND = { card: '메뉴 카드', howto: '게임 방법', variant: '방식 카드', bg: '배경', sprite: '게임 속 그림' };

let filter = 'all';

// 기본 그림 (코드로 그린 것) 미리 보기
function defaultSvg(slot) {
  const n = slot.name;
  if (slot.kind === 'card') return CARD_ART[slot.game] || '';
  if (slot.kind === 'howto') {
    const v = n.replace(`howto-${slot.game}`, '').replace(/^-/, '');
    // 게임과 같은 순서: 방법 그림 → 메뉴 카드 그림 파일 → 코드 카드 그림
    return (v && HOWTO_ART[`${slot.game}.${v}`]) || HOWTO_ART[slot.game] || sprites.imgHtml(`card-${slot.game}`, 'ac-img') || CARD_ART[slot.game] || '';
  }
  if (slot.kind === 'variant') {
    const v = n.replace(`variant-${slot.game}-`, '');
    return VARIANT_ART[`${slot.game}.${v}`] || VARIANT_ART[v] || '';
  }
  return '';
}

// 게임 속 그림의 기본 모습을 캔버스에 (게임 파일의 그리기 함수를 그대로 불러 써요)
async function drawDefault(slot, canvas) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  const n = slot.name;
  try {
    if (n.startsWith('flappy-bird')) {
      const { drawBird, SKINS, R } = await import('./games/flappy.js');
      const i = n.endsWith('-2') ? 1 : 0;
      const k = (H * 0.32) / R;
      g.save();
      g.translate(W / 2, H / 2);
      g.scale(k, k);
      drawBird(g, 0, 0, 0, { skin: SKINS[i], id: i, jaw: 0, alive: true }, 1, 0);
      g.restore();
    } else if (n.startsWith('fruit-')) {
      const { drawFruit, drawBomb, FRUITS, GOLD } = await import('./games/fruit.js');
      const id = n.slice(6);
      if (id === 'bomb') drawBomb(g, W / 2, H / 2, H * 0.36, 0, 0);
      else drawFruit(g, W / 2, H / 2, H * 0.36, id === 'gold' ? GOLD : FRUITS.find(f => f.id === id), 0, 0);
    } else if (n.startsWith('rps-robot-head')) {
      const { drawRobot } = await import('./games/rps-art.js');
      const mood = n.endsWith('happy') ? 'happy' : n.endsWith('sad') ? 'sad' : 'idle';
      drawRobot(g, W / 2, H * 1.25, H * 1.15, { mood, t: 0 });
    } else if (n.startsWith('face-ex-')) {
      const { EXPRS } = await import('./games/face.js');
      const e = EXPRS.find(x => sprites.facePic(x.id) === n);
      if (e) drawExprFace(g, W / 2, H / 2, H * 0.42, e.pic(true));
    } else if (n === 'box-pad') {
      const { drawPad } = await import('./games/box.js');
      drawPad(g, { x: W / 2, y: H / 2, r: H * 0.36, color: '#FFD400', age: 1, life: 2, hit: false }, 0);
    } else if (n.startsWith('box-glove')) {
      const { drawGlove } = await import('./games/box-art.js');
      drawGlove(g, W / 2, H * 0.45, H * 0.4, n.endsWith('blue') ? '#2F7BFF' : '#FF4747');
    } else if (n.startsWith('box-bear-face')) {
      const { drawBearFront } = await import('./games/box-art.js');
      drawBearFront(g, W / 2, H * 1.95, H * 1.7, { mood: 'idle', guard: 0, hurt: n.endsWith('hurt') ? 1 : 0, t: 0 });
    } else if (n === 'dance-avatar-head') {
      const { drawAvatar, placePose } = await import('./games/dance-art.js');
      const { builtinChoreos, poseAt } = await import('./games/dance-data.js');
      const s = H * 0.6;
      drawAvatar(g, placePose(poseAt(builtinChoreos()[0], 0), { x: W / 2, y: H * 1.45, s, mirror: true, rootScale: 0 }), s, { t: 1 });
    }
  } catch (err) {
    console.warn('[art-check] 기본 그림을 못 그렸어요', n, err);
  }
}

function previewBox(slot) {
  const own = sprites.has(slot.name);
  const ratio = `${slot.size[0]} / ${slot.size[1]}`;
  let inner;
  if (own) inner = sprites.imgHtml(slot.name, 'ac-img');
  else if (slot.kind === 'bg') inner = '<span class="ac-empty">지금은 코드로 그린 배경이에요</span>';
  else if (slot.kind === 'sprite') inner = `<canvas class="ac-canvas" data-slot="${slot.name}" width="${Math.round(240 * slot.size[0] / slot.size[1])}" height="240"></canvas>`;
  else inner = defaultSvg(slot);
  return `<div class="ac-preview ${slot.kind} ${own ? 'own' : ''}" style="aspect-ratio:${ratio}">${inner}</div>`;
}

function render() {
  const groups = ORDER.filter(id => filter === 'all' || filter === id);
  const own = sprites.SLOTS.filter(s => sprites.has(s.name)).length;
  $('#summary').innerHTML = `바꾼 그림 <b>${own}개</b>, 바꿀 수 있는 그림 ${sprites.SLOTS.length}개`;
  $('#groups').innerHTML = groups.map(id => {
    const list = sprites.SLOTS.filter(s => s.game === id);
    const n = list.filter(s => sprites.has(s.name)).length;
    return `<section class="ac-group" aria-labelledby="g-${id}">
      <h2 id="g-${id}">${esc(sprites.GAME_NAMES[id])} <small>${n ? `${n}개 바꿈` : ''}</small></h2>
      <ul class="ac-list">
        ${list.map(s => `<li class="ac-item">
          ${previewBox(s)}
          <div class="ac-meta">
            <span class="ac-badge ${sprites.has(s.name) ? 'own' : ''}">${sprites.has(s.name) ? '내 그림' : '기본 그림'}</span>
            <b>${esc(s.label)}</b>
            <span class="ac-name"><code>${s.name}.png</code><button class="dt-btn dt-btn--ghost dt-btn--xs" data-copy="${s.name}.png" type="button">이름 복사</button></span>
            <small>${KIND[s.kind]}, 권장 ${s.size[0]}×${s.size[1]}${s.clear ? ', 배경 투명' : ', 배경까지 채우기'}</small>
            ${s.note ? `<small>${esc(s.note)}</small>` : ''}
          </div>
        </li>`).join('')}
      </ul>
    </section>`;
  }).join('');
  document.querySelectorAll('canvas[data-slot]').forEach(c => drawDefault(sprites.SLOTS.find(s => s.name === c.dataset.slot), c));
  document.querySelectorAll('[data-copy]').forEach(b => (b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '복사했어요'; } catch { b.textContent = '복사 안 됨'; }
    setTimeout(() => (b.textContent = '이름 복사'), 1500);
  }));
}

function renderChips() {
  const opts = [['all', '전체'], ...ORDER.map(id => [id, sprites.GAME_NAMES[id]])];
  $('#chips').innerHTML = opts.map(([v, t]) => `<label class="dt-chip"><input type="radio" name="ac-game" value="${v}" ${v === filter ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('');
  $('#chips').querySelectorAll('input').forEach(i => (i.onchange = () => { filter = i.value; render(); }));
}

renderChips();
render();
await sprites.load(sprites.SLOTS.map(s => s.name));
render();
