// =============================================================
//  sprites.js — 그림 파일로 바꾸기
// -------------------------------------------------------------
//  img 폴더에 아래 SLOTS의 이름으로 PNG 파일을 넣으면, 코드로 그린 그림 대신 그 파일을 써요.
//  파일이 없으면 지금처럼 코드로 그린 그림이 나와요. (하나씩 골라 바꿀 수 있어요)
//  예: img/flappy-bird.png 를 넣으면 '입 벌려 날아라'의 새가 그 그림으로 바뀌어요.
//  이름표와 권장 크기는 img/README.md, 확인은 art-check.html 에서 해요.
// =============================================================

// 표정 보기 그림 이름 (파일 이름은 모두 소문자)
export const facePic = id => `face-ex-${{ winkL: 'wink-left', winkR: 'wink-right' }[id] || id}`;

const GAME_NAME = { run: '50m 달리기', face: '표정 따라하기', fruit: '과일 베기', rps: 'AI 가위바위보', flappy: '입 벌려 날아라', wall: '벽 통과', dance: '댄스', box: '권투' };

// kind: card(메뉴 카드) | howto(게임 방법) | variant(방식 고르기) | bg(게임 배경) | sprite(게임 속 그림)
// size: 권장 크기(px). clear: 배경이 투명한 PNG를 권해요
const S = (name, game, kind, label, size, clear = true, note = '') => ({ name, game, kind, label, size, clear, note });

export const SLOTS = [
  // ---------- 메뉴 카드 (8) ----------
  ...Object.entries(GAME_NAME).map(([id, t]) => S(`card-${id}`, id, 'card', `메뉴 카드: ${t}`, [600, 420])),
  // ---------- 게임 방법 그림 ----------
  ...Object.entries(GAME_NAME).map(([id, t]) => S(`howto-${id}`, id, 'howto', `게임 방법 그림: ${t}`, [840, 520])),
  S('howto-box-fight', 'box', 'howto', '게임 방법 그림: 권투, 곰 복서와 대결', [840, 520]),
  S('howto-box-duel', 'box', 'howto', '게임 방법 그림: 권투, 2인 펀치 대결', [840, 520]),
  // ---------- 방식 고르기 카드 ----------
  ...[['rps', 'versus', 'AI와 대결'], ['rps', 'streak', '연승 챌린지'], ['rps', 'lose', 'AI한테 져라'], ['rps', 'mjp', '묵찌빠'],
    ['wall', 'solo', '벽 10개 도전'], ['wall', 'make', '벽 만들기'], ['wall', 'versus', '2인 대결'], ['wall', 'coop', '2인 협동'],
    ['box', 'mitt', '미트 치기'], ['box', 'fight', '곰 복서와 대결'], ['box', 'mitt2', '2인 미트 치기'], ['box', 'duel', '2인 펀치 대결'],
  ].map(([g, v, t]) => S(`variant-${g}-${v}`, g, 'variant', `방식 카드: ${GAME_NAME[g]}, ${t}`, [600, 360])),
  // ---------- 게임 배경 (화면 전체, 16:9) ----------
  ...['face', 'fruit', 'rps', 'flappy', 'wall', 'dance', 'box'].map(id => S(`bg-${id}`, id, 'bg', `배경: ${GAME_NAME[id]}`, [1920, 1080], false,
    id === 'flappy' ? '하늘, 언덕, 학교 대신 나와요. 땅과 책 기둥은 그대로예요.' : id === 'box' ? '링 바닥과 줄까지 그려 주세요.' : '')),
  // ---------- 게임 속 그림 ----------
  S('flappy-bird', 'flappy', 'sprite', '새 (1P, 혼자 할 때)', [512, 512], true, '오른쪽을 보는 새. 정사각형 가운데에 꽉 차게.'),
  S('flappy-bird-2', 'flappy', 'sprite', '새 (2P)', [512, 512], true, '없으면 1P 새 그림을 같이 써요.'),
  ...[['watermelon', '수박'], ['orange', '오렌지'], ['apple', '사과'], ['lemon', '레몬'], ['kiwi', '키위'], ['gold', '황금 과일'], ['bomb', '폭탄']]
    .map(([id, t]) => S(`fruit-${id}`, 'fruit', 'sprite', `과일 베기: ${t}`, [512, 512], true, id === 'bomb' ? '' : '베면 그림이 반으로 잘려 나가요.')),
  S('rps-robot-head', 'rps', 'sprite', '로봇 머리 (보통)', [768, 512], true, '가로가 긴 머리. 귀와 안테나까지 넣어도 돼요.'),
  S('rps-robot-head-happy', 'rps', 'sprite', '로봇 머리 (이겼을 때)', [768, 512], true, '없으면 보통 머리를 써요.'),
  S('rps-robot-head-sad', 'rps', 'sprite', '로봇 머리 (졌을 때)', [768, 512], true, '없으면 보통 머리를 써요.'),
  ...[['open', '입 크게 벌리기'], ['smile', '활짝 웃기'], ['winkL', '왼쪽 눈 윙크', '화면에서 왼쪽 눈을 감은 얼굴'], ['winkR', '오른쪽 눈 윙크', '화면에서 오른쪽 눈을 감은 얼굴'],
    ['brow', '눈썹 올리기'], ['puff', '볼 빵빵'], ['pucker', '입술 쭉'], ['frown', '찡그리기'], ['tongue', '메롱']]
    .map(([id, t, note]) => S(facePic(id), 'face', 'sprite', `표정 보기 그림: ${t}`, [512, 512], true, note || '동그란 얼굴이 정사각형에 꽉 차게.')),
  S('box-pad', 'box', 'sprite', '미트 (과녁)', [512, 512], true, '정면에서 본 둥근 미트.'),
  S('box-glove', 'box', 'sprite', '권투 장갑 (빨강, 1P)', [512, 512], true, '손목이 아래, 엄지가 오른쪽. 왼손은 좌우를 뒤집어 써요.'),
  S('box-glove-blue', 'box', 'sprite', '권투 장갑 (파랑, 2P와 곰)', [512, 512], true, '없으면 빨강 장갑을 같이 써요.'),
  S('box-bear-face', 'box', 'sprite', '곰 복서 얼굴', [512, 512], true, '귀까지 들어간 정면 곰 얼굴. 몸과 팔은 코드로 그려요.'),
  S('box-bear-face-hurt', 'box', 'sprite', '곰 복서 얼굴 (맞았을 때)', [512, 512], true, '없으면 보통 얼굴을 써요.'),
  S('dance-avatar-head', 'dance', 'sprite', '댄스 아바타 얼굴', [512, 512], true, '정면 얼굴(머리카락 포함). 몸과 팔다리는 코드로 그려요.'),
];
export const GAME_NAMES = GAME_NAME;

const loaded = new Map();   // 이름 → <img>
const tried = new Map();    // 이름 → Promise
let base = 'img/';
// 시험용: 주소에 ?imgbase=폴더이름 을 붙이면 그 폴더의 그림으로 (영문 소문자 폴더 이름만)
try {
  const q = new URLSearchParams(location.search).get('imgbase');
  if (q && /^[a-z0-9-]{1,30}$/.test(q)) base = `${q}/`;
} catch { /* 무시 */ }

/** 그림 파일 폴더 바꾸기 (시험용) */
export function setBase(b) { base = b.endsWith('/') ? b : b + '/'; }

/** 이름들의 그림 파일을 불러오기 (없으면 조용히 넘어가요) */
export function load(names) {
  return Promise.all(names.map(n => {
    if (!tried.has(n)) {
      tried.set(n, new Promise(res => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => { if (im.naturalWidth) loaded.set(n, im); res(true); };
        im.onerror = () => res(false);
        im.src = `${base}${n}.png`;
      }));
    }
    return tried.get(n);
  }));
}
/** 게임 하나에 쓰는 그림 전부 불러오기 */
export const loadGame = id => load(SLOTS.filter(s => s.game === id && s.kind !== 'card').map(s => s.name));
/** 메뉴 카드 그림 전부 */
export const loadCards = () => load(SLOTS.filter(s => s.kind === 'card').map(s => s.name));

export const has = n => loaded.has(n);
export const get = n => loaded.get(n) || null;
/** 여러 이름 중 먼저 있는 것 */
export const first = (...names) => names.find(n => loaded.has(n)) || null;

/** 화면(DOM)에 넣을 <img>. 없으면 '' */
export function imgHtml(n, cls = 'art-img') {
  const im = loaded.get(n);
  return im ? `<img class="${cls}" src="${im.src}" alt="" draggable="false">` : '';
}

/**
 * 캔버스에 그림 그리기 (가로세로 비율을 지키며 w×h 상자 안에 꽉 차게)
 * @returns 그렸으면 true (없으면 false → 코드 그림으로 그리기)
 */
export function draw(ctx, n, cx, cy, w, h, { rot = 0, flip = false, alpha = 1 } = {}) {
  const im = loaded.get(n);
  if (!im) return false;
  const k = Math.min(w / im.naturalWidth, h / im.naturalHeight);
  const dw = im.naturalWidth * k, dh = im.naturalHeight * k;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  return true;
}

/** 배경: 화면(w×h)을 빈틈없이 덮게 */
export function drawBg(ctx, n, w, h) {
  const im = loaded.get(n);
  if (!im) return false;
  const k = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const dw = im.naturalWidth * k, dh = im.naturalHeight * k;
  ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return true;
}
