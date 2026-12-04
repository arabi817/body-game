// =============================================================
//  main.js — 화면 전환과 전체 흐름
// -------------------------------------------------------------
//  오프닝 → 카메라 준비 → 게임 선택(메뉴) → 인원 선택 → 게임 방법
//  → 카운트다운 → 게임 → 결과 → 다시 하기 / 메인으로
//  어느 화면에서든 ESC = 메인으로
// =============================================================
import { CONFIG, SETTING_FIELDS } from './config.js';
import { applySavedSettings, setSetting, getPath, getDefault, resetSettings, getPref, setPref, clearRecords, topRecords, countRecords } from './core/store.js';
import { Camera } from './core/camera.js';
import { PhoneCam } from './core/phonecam.js';
import { drawQr, latencyVerdict } from './phone/link.js';
import { Detectors, P } from './core/detectors.js';
import { PlayerTracker } from './core/players.js';
import { HandPointer } from './core/pointer.js';
import * as ui from './core/ui.js';
import { unlock, sfx, setVolume } from './core/sound.js';
import { DEBUG, DebugInput, debugLegend } from './core/debug.js';
import { drawCover, drawNoCamera, drawLandmarks } from './core/draw.js';
import { coverRect, deviceInfo, sleep } from './core/util.js';
import { ICON, CARD_ART, HOWTO_ART, VARIANT_ART, peopleArt } from './core/art.js';
import { GAMES, getGame } from './games/index.js';
import * as sprites from './core/sprites.js';
import { cloud } from './core/cloud.js';
import { classLabel, whoLabel } from './core/board.js';

applySavedSettings();
cloud.init(); // 학기 순위표 (설정값이 없거나 디버그 모드면 아무것도 안 해요)

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const video = $('#cam');
const canvas = $('#stage');
const ctx = canvas.getContext('2d');
const camera = new Camera(video);
const phone = new PhoneCam(video);   // 휴대폰 무선 카메라 (7단계)
const det = new Detectors();
const tracker = new PlayerTracker();
const pointer = new HandPointer($('#cursor'));
const dbg = new DebugInput();
const device = deviceInfo();
if (device.lowPower) {
  CONFIG.detect.quality = 'lite';
  if (CONFIG.detect.resolution === 'auto') det.lowRes = true;
}
det.onNotice = (msg, type) => ui.toast(msg, type);

const state = {
  screen: null,
  game: null,        // 고른 게임 정보 (games/index.js)
  mode: 1,           // 1인 / 2인
  instance: null,    // 지금 실행 중인 게임
  playing: false,    // 카운트다운이 끝나고 게임 중인지
  results: null,     // 가장 최근 인식 결과
  camOk: false,
  camSource: 'webcam', // 'webcam' | 'phone'
  runId: 0,          // 화면이 바뀌면 진행 중이던 기다림을 멈추기 위한 번호
  rect: null,        // 카메라 영상이 화면에 놓인 위치
  modal: null,
};

// =============================================================
//  게임에 넘겨주는 도구 (host)
// =============================================================
const host = {
  ui,
  sound: sfx,
  debug: DEBUG,
  get video() { return DEBUG ? null : video; },
  get mirror() { return CONFIG.camera.mirror; },
  size: () => ({ w: innerWidth, h: innerHeight }),
  // 카메라 영상이 화면에 놓인 위치 (몸 게임에서 관절 좌표 → 화면 픽셀)
  camRect: () => state.rect || coverRect(16, 9, innerWidth, innerHeight),
  toScreen(p) {
    const r = this.camRect();
    return { x: r.x + p.x * r.w, y: r.y + p.y * r.h };
  },
  drawCamera(c, dim = 0) {
    const { w, h } = this.size();
    if (DEBUG) drawNoCamera(c, w, h);
    else drawCover(c, video, CONFIG.camera.mirror, w, h);
    if (dim) { c.fillStyle = `rgba(23,19,31,${dim})`; c.fillRect(0, 0, w, h); }
  },
  finish: data => endGame(data),
  // 디버그 모드: 마우스를 손 대신 (과일 베기)
  debugMouse: () => (DEBUG && dbg.mouse.inside ? { x: dbg.mouse.x, y: dbg.mouse.y, down: dbg.mouse.down } : null),
  // 디버그 모드: 지금 누르고 있는 키 (벽 통과에서 '구멍에 맞추기')
  debugKeys: () => (DEBUG ? dbg.keys : null),
};

// =============================================================
//  모델 선택: 화면마다 어떤 인식이 필요한지
// =============================================================
function wantModel(kind, num = 1, segmentation = false) {
  if (DEBUG) return Promise.resolve();
  const opts = kind === 'gesture' ? { num: num === 2 ? 4 : 2 } : { num, segmentation };
  const cur = det.active;
  if (cur && cur.kind === kind && cur.opts.num === opts.num && !!cur.opts.segmentation === !!segmentation) return Promise.resolve();
  return det.use(kind, opts);
}
function currentKind() {
  if (['howto', 'play'].includes(state.screen) && state.game) return state.game.model;
  return 'pose';
}

// =============================================================
//  화면 전환
// =============================================================
function go(name, arg) {
  const prev = state.screen;
  if (prev && screens[prev].exit) screens[prev].exit();
  state.runId++;
  state.screen = name;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === `scr-${name}`));
  document.body.dataset.screen = name;
  pointer.pause(0.7);
  pointer.setEnabled(!!screens[name].hover && !state.modal);
  screens[name].enter?.(arg);
}
const alive = run => run === state.runId;

const screens = {};

// ---------------- 1. 오프닝 ----------------
screens.opening = {
  enter() {
    const root = $('#scr-opening');
    root.classList.remove('title');
    this.phase = 'ready';
  },
  async begin() {
    if (this.phase !== 'ready') {
      if (this.phase === 'title') go('camera');
      return;
    }
    unlock();
    this.phase = 'title';
    const run = state.runId;
    const root = $('#scr-opening');
    root.classList.add('title');
    sfx.whoosh();
    const letters = root.querySelectorAll('.op-title .ch');
    letters.forEach((el, i) => setTimeout(() => alive(run) && sfx.pop(1 + i * 0.08), 260 + i * 110));
    await sleep(260 + letters.length * 110 + 120);
    if (!alive(run)) return;
    sfx.dun();
    await sleep(500);
    if (!alive(run)) return;
    sfx.fanfare();
    await sleep(1900);
    if (alive(run)) go('camera');
  },
};

// ---------------- 2. 카메라 준비 ----------------
screens.camera = {
  hover: true,
  enter() {
    this.okFor = 0;
    $('#cam-mirror').checked = CONFIG.camera.mirror;
    if (DEBUG) {
      $('#cam-note').textContent = '디버그 모드라서 카메라 대신 키보드와 마우스로 시험해요.';
      $('#cam-select').innerHTML = '<option>디버그 모드라서 카메라를 쓰지 않아요</option>';
      $('#cam-select').disabled = true;
      return;
    }
    if (!state.camOk) startCamera();
    else fillCameraList();
    wantModel('pose', 1);
  },
  update(dt) {
    const res = state.results?.kind === 'pose' ? state.results : null;
    const pose = largestPose(res);
    const chk = DEBUG ? { level: 'green', text: '좋아요! 준비 완료', items: { full: true, dist: true, center: true } } : bodyCheck(pose);
    if (chk.level === 'green') this.okFor += dt; else this.okFor = 0;
    const level = chk.level === 'green' && this.okFor < CONFIG.check.okHoldSec ? 'yellow' : chk.level;
    const sig = $('#signal');
    if (sig.dataset.level !== level) {
      sig.dataset.level = level;
      if (level === 'green') sfx.ding();
    }
    const g = $('#guide .cap-text');
    const text = level === 'green' ? '좋아요! 준비 완료' : chk.text;
    if (g.textContent !== text) {
      g.textContent = text;
      g.dataset.text = text;
      $('#guide').dataset.level = level;
    }
    for (const li of $$('#checklist li')) li.classList.toggle('ok', !!chk.items[li.dataset.k]);
    $('#btn-cam-next').classList.toggle('ready', level === 'green');
  },
  render(c) {
    host.drawCamera(c);
    drawLandmarks(c, state.results, state.rect);
  },
};

async function startCamera(deviceId = null, { forceWebcam = false } = {}) {
  // 지난번에 휴대폰 카메라를 썼으면 웹캠 대신 휴대폰을 기다려요 (같은 연결 번호라 휴대폰이 저절로 다시 붙어요)
  if (!DEBUG && !deviceId && !forceWebcam && getPref('cameraSource', 'webcam') === 'phone') {
    $('#cam-error').hidden = true;
    phone.start();
    updatePhoneUi();
    return true;
  }
  if (phone.on) phone.stop();
  if (state.camSource === 'phone') { state.camSource = 'webcam'; state.camOk = false; }
  setPref('cameraSource', 'webcam');
  $('#cam-error').hidden = true;
  $('#cam-note').textContent = '카메라를 켜는 중이에요…';
  const saved = deviceId || getPref('camera', null);
  let res = await camera.start(saved);
  if (!res.ok && saved && !deviceId) res = await camera.start(null); // 저장된 카메라가 없으면 기본 카메라
  if (!res.ok) {
    state.camOk = false;
    $('#cam-error').hidden = false;
    $('#cam-error p').textContent = res.message;
    $('#btn-cam-retry').focus({ preventScroll: true });
    $('#cam-note').textContent = '';
    $('#cam-select').innerHTML = '<option>카메라를 켜지 못했어요</option>';
    return false;
  }
  state.camOk = true;
  if (camera.deviceId) setPref('camera', camera.deviceId);
  await fillCameraList();
  $('#cam-note').textContent = '';
  camera.onLost = () => {
    state.camOk = false;
    ui.toast('카메라 연결이 끊겼어요. 케이블을 확인한 뒤 카메라 준비 화면에서 다시 켜 주세요', 'error', 6);
  };
  return true;
}

async function fillCameraList() {
  const list = await camera.listDevices();
  for (const sel of [$('#cam-select'), $('#set-cam-select')]) {
    if (!sel) continue;
    sel.innerHTML = (list.map(d => `<option value="${d.deviceId}">${escapeHtml(d.label)}</option>`).join('') || '<option value="">웹캠 없음</option>') +
      '<option value="__phone">휴대폰 카메라 (무선)</option>';
    if (state.camSource === 'phone') sel.value = '__phone';
    else if (camera.deviceId) sel.value = camera.deviceId;
  }
}

// ---------------- 휴대폰 무선 카메라 (7단계) ----------------
function wirePhone() {
  phone.addEventListener('stream', async e => {
    const first = state.camSource !== 'phone';
    await camera.useStream(e.detail.stream);
    state.camOk = true;
    state.camSource = 'phone';
    setPref('cameraSource', 'phone');
    lastVideoTime = -1;
    $('#cam-error').hidden = true;
    phone.watchVideo();
    updatePhoneUi();
    fillCameraList();
    if (first) ui.toast('휴대폰 카메라로 바꿨어요');
  });
  for (const t of ['state', 'latency']) phone.addEventListener(t, updatePhoneUi);
  phone.addEventListener('newid', () => { if (state.modal === 'modal-phone') drawPhoneQr(); });
  phone.addEventListener('lost', () => {
    if (state.camSource === 'phone' && state.screen !== 'play') ui.toast('휴대폰 연결이 끊겼어요. 휴대폰 화면이 켜져 있는지 봐 주세요', 'error', 5);
  });
  phone.addEventListener('back', () => { if (state.camSource === 'phone') ui.toast('휴대폰이 다시 연결됐어요'); });
}

function drawPhoneQr() {
  const url = phone.url;
  if (!url) return;
  drawQr($('#pm-qr'), url, 220).catch(() => ui.toast('QR을 그리지 못했어요. 인터넷 연결을 확인해 주세요', 'error', 5));
}

function phoneLatencyText() {
  if (phone.latency == null) return '지연 시간을 재고 있어요';
  return `지연 약 ${Math.round(phone.latency)}ms (${phone.latencyHow}), ${latencyVerdict(phone.latency).text}`;
}

// 카메라 준비 화면 안내 줄과 휴대폰 연결 창을 지금 상태로
function updatePhoneUi() {
  const st = phone.state;
  if ((phone.on || state.camSource === 'phone') && !DEBUG) {
    const note = {
      loading: '휴대폰 연결을 준비하고 있어요',
      waiting: '휴대폰 카메라를 기다리고 있어요. 휴대폰에서 연결 페이지를 열어 주세요',
      connecting: '휴대폰과 연결하고 있어요',
      live: `휴대폰 카메라를 쓰고 있어요. ${phoneLatencyText()}`,
      lost: '휴대폰 연결이 끊겼어요. 다시 연결되면 이어져요',
      error: phone.text,
    }[st];
    // 웹캠을 쓰는 중에 휴대폰을 기다리기만 할 때는 안내 줄을 바꾸지 않아요
    if (state.camSource === 'phone' || !state.camOk) $('#cam-note').textContent = note || '';
  }
  const box = $('#pm-status');
  if (!box) return;
  box.dataset.state = st === 'off' ? 'loading' : st;
  const sub = {
    waiting: 'QR을 찍고 휴대폰에서 연결하기를 눌러 주세요.',
    live: phoneLatencyText(),
    lost: '휴대폰 화면이 켜져 있는지 확인해 주세요. 다시 연결되면 저절로 이어져요.',
    error: (phone.text || '').includes('막혔') ? '휴대폰이 LTE(데이터)면 와이파이를 켜고 학교 와이파이에 연결한 뒤 휴대폰 페이지를 새로 고쳐 주세요.' : '',
  }[st] || '';
  $('#pm-status-text').textContent = st === 'live' ? '휴대폰 카메라를 쓰고 있어요' : phone.text || '연결을 준비하고 있어요';
  $('#pm-status-sub').textContent = sub;
  $('#pm-done').hidden = st !== 'live';
  $('#pm-webcam').hidden = state.camSource !== 'phone' && getPref('cameraSource', 'webcam') !== 'phone';
}

function largestPose(res) {
  if (!res || !res.pose.length) return null;
  return res.pose.reduce((a, b) => ((b.box?.h || 0) > (a.box?.h || 0) ? b : a));
}

// 몸이 화면에 잘 보이는지 검사 → 신호등 색과 안내 문구
function bodyCheck(pose) {
  const items = { full: false, dist: false, center: false };
  if (!pose) return { level: 'red', text: '화면 앞에 서 주세요', items };
  const c = CONFIG.check, lm = pose.lm;
  const vis = i => lm[i].v >= c.minVisibility && lm[i].x > c.edgeMargin && lm[i].x < 1 - c.edgeMargin &&
    lm[i].y > c.edgeMargin && lm[i].y < 1 - c.edgeMargin;
  if (!vis(P.leftShoulder) || !vis(P.rightShoulder)) return { level: 'red', text: '몸이 잘 안 보여요', items };
  const head = vis(P.nose);
  const feet = vis(P.leftAnkle) && vis(P.rightAnkle);
  items.full = head && feet;
  const cx = (lm[P.leftShoulder].x + lm[P.rightShoulder].x + lm[P.leftHip].x + lm[P.rightHip].x) / 4;
  items.center = Math.abs(cx - 0.5) <= c.centerTolerance;
  const top = lm[P.nose].y;
  const bottom = Math.max(lm[P.leftAnkle].y, lm[P.rightAnkle].y);
  items.dist = items.full && bottom - top >= c.minBodyHeight;
  if (!items.full) return { level: 'yellow', text: '한 발 뒤로!', items };
  if (!items.dist) return { level: 'yellow', text: '한 발 앞으로!', items };
  if (!items.center) return { level: 'yellow', text: cx < 0.5 ? '가운데로! →' : '← 가운데로!', items };
  return { level: 'green', text: '좋아요! 준비 완료', items };
}

// ---------------- 3. 게임 선택 (메인) ----------------
screens.menu = {
  hover: true,
  enter() {
    state.game = null;
    state.variant = null;
    state.setupOpts = null;
    setDebugLegend('pose');
    // 카메라 준비 화면을 건너뛰고 왔으면 여기서 카메라 켜기
    if (!DEBUG && !state.camOk && !camera.stream) {
      startCamera().then(ok => { if (!ok) ui.toast('카메라를 켜지 못했어요. 오른쪽 위 카메라 버튼을 눌러 확인해 주세요', 'error', 6); });
    }
    wantModel('pose', 1);
  },
  render(c) {
    host.drawCamera(c);
  },
};

// ---------------- 그림 파일로 바꾸기 (img 폴더, js/core/sprites.js) ----------------
//  파일이 있으면 그 그림, 없으면 코드로 그린 그림
function cardArt(id) {
  return sprites.imgHtml(`card-${id}`) || CARD_ART[id] || '';
}
function howtoArt(g, v) {
  return (v && sprites.imgHtml(`howto-${g.id}-${v.id}`)) || (v && HOWTO_ART[`${g.id}.${v.id}`]) ||
    sprites.imgHtml(`howto-${g.id}`) || HOWTO_ART[g.id] || cardArt(g.id);
}
// 그림 파일을 늦게 받았을 때 지금 화면의 그림 바꿔 끼우기
function refreshCardArt() {
  $$('#cards .card').forEach(el => {
    const art = el.querySelector('.card-art');
    if (art && sprites.has(`card-${el.dataset.game}`)) art.innerHTML = cardArt(el.dataset.game);
  });
}
function refreshGameArt(g) {
  if (state.game !== g) return;
  if (state.screen === 'variant') screens.variant.enter();
  if (state.screen === 'howto') $('#howto-art').innerHTML = howtoArt(g, currentVariant());
}

function buildMenu() {
  const partName = { body: '몸', hand: '손', face: '얼굴' };
  $('#cards').innerHTML = GAMES.map(g => `
    <button class="card ${g.ready ? '' : 'soon'}" data-game="${g.id}" ${g.ready ? 'data-hover' : ''} style="--c:${g.color}">
      <span class="card-no">코너 ${g.no}</span>
      ${g.beta ? '<span class="card-beta">베타</span>' : ''}
      <span class="card-art">${cardArt(g.id)}</span>
      <span class="card-title">${g.title}</span>
      <span class="card-desc">${g.desc}</span>
      <span class="card-tags">
        ${g.parts.map(p => `<span class="tag">${ICON[p]}${partName[p]}</span>`).join('')}
        <span class="tag plain">1~2인</span>
      </span>
      ${g.heavy && device.lowPower ? '<span class="card-heavy">이 기기에선 느릴 수 있어요</span>' : ''}
      <span class="card-dwell"></span>
    </button>`).join('');
  $$('#cards .card').forEach(el => {
    el.addEventListener('click', () => {
      unlock();
      const g = getGame(el.dataset.game);
      if (!g.ready) {
        sfx.warn();
        ui.toast(`'${g.title}'은 아직 준비 중이에요`);
        return;
      }
      sfx.pop();
      state.game = g;
      go('players');
    });
  });
}

// ---------------- 4. 인원 선택 ----------------
screens.players = {
  hover: true,
  enter() {
    const g = state.game;
    $('#players-no').textContent = `코너 ${g.no}`;
    sprites.loadGame(g.id).then(() => refreshGameArt(g));
    $('#players-title').textContent = g.title;
    $('#scr-players').style.setProperty('--c', g.color);
  },
  render(c) {
    host.drawCamera(c, 0.35);
  },
};

// ---------------- 4-1. 방식 고르기 (1인용에 여러 방식이 있는 게임) ----------------
screens.variant = {
  hover: true,
  enter() {
    const g = state.game;
    const root = $('#scr-variant');
    root.style.setProperty('--c', g.color);
    $('#variant-no').textContent = `코너 ${g.no}, ${state.mode}인용`;
    $('#variant-title').textContent = g.title;
    $('#variant-list').innerHTML = variantsOf(g, state.mode).map(v => `
      <button class="vchoice" data-v="${v.id}" data-hover>
        <span class="vchoice-art">${sprites.imgHtml(`variant-${g.id}-${v.id}`) || VARIANT_ART[`${g.id}.${v.id}`] || VARIANT_ART[v.id] || ''}</span>
        <b>${v.title}</b>
        <span>${v.desc}</span>
        <span class="card-dwell"></span>
      </button>`).join('');
    $$('#variant-list .vchoice').forEach(b => (b.onclick = () => {
      sfx.pop();
      state.variant = b.dataset.v;
      go(state.game.setup ? 'setup' : 'howto');
    }));
  },
  render(c) {
    host.drawCamera(c, 0.35);
  },
};

// 인원에 맞는 방식 목록 (1인 variants, 2인 variants2)
function variantsOf(g, mode) {
  return (mode === 2 ? g?.variants2 : g?.variants) || null;
}
function currentVariant() {
  return variantsOf(state.game, state.mode)?.find(v => v.id === state.variant) || null;
}

// 디버그 모드 키 안내를 게임에 맞게
function setDebugLegend(kind, gameId = '') {
  if (!DEBUG) return;
  const items = debugLegend(kind, gameId);
  $('#debug-panel').innerHTML = '<b>디버그 모드</b>' +
    items.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('') + '<span><kbd>ESC</kbd> 메인으로</span>';
}

// ---------------- 4-2. 게임별 준비 화면 (댄스: 안무와 음악 고르기) ----------------
//  게임 정보에 setup: () => import('./xxx-setup.js') 가 있으면 인원(방식) 다음에 이 화면을 보여요.
//  준비 모듈의 open()이 화면을 그리고, 고른 것을 onStart(옵션)으로 넘겨 주면 게임 방법으로 가요.
screens.setup = {
  async enter() {
    const g = state.game;
    const run = state.runId;
    const root = $('#scr-setup');
    root.innerHTML = '';
    root.style.setProperty('--c', g.color);
    setDebugLegend('pose', g.id + '-setup');
    wantModel('pose', 1);
    const mod = await g.setup();
    if (!alive(run)) return;
    this.ctl = mod.open({
      root, host, mode: state.mode, game: g,
      results: () => state.results,
      detectVideo: (v, now) => (DEBUG ? null : det.detect(v, now)),
      holdCamera: on => { state.holdCam = !!on; if (!on) lastVideoTime = -1; },
      modelReady: () => DEBUG || (!!det.active && det.active.kind === 'pose' && !det.loading),
      onStart: opts => { state.setupOpts = opts; go('howto'); },
      onBack: () => { sfx.pop(); go(variantsOf(g, state.mode) ? 'variant' : 'players'); },
    });
  },
  update(dt) {
    this.ctl?.update?.(dt);
  },
  render(c) {
    if (this.ctl?.render) this.ctl.render(c);
    else host.drawCamera(c, 0.72);
  },
  onEscape() {
    return !!this.ctl?.onEscape?.();
  },
  exit() {
    this.ctl?.close?.();
    this.ctl = null;
    state.holdCam = false;
    $('#scr-setup').innerHTML = '';
  },
};

// ---------------- 5. 게임 방법 ----------------
screens.howto = {
  enter() {
    const g = state.game;
    const run = state.runId;
    const root = $('#scr-howto');
    root.style.setProperty('--c', g.color);
    root.classList.toggle('two', state.mode === 2);
    const v = currentVariant();
    $('#howto-no').textContent = `코너 ${g.no}, ${state.mode}인용${v ? `, ${v.title}` : ''}`;
    setDebugLegend(g.model, g.id);
    $('#howto-title').textContent = g.title;
    $('#howto-art').innerHTML = howtoArt(g, v);
    const steps = Array.isArray(v?.howto) ? v.howto : g.howto || [];
    $('#howto-steps').innerHTML = steps.map(s => `<li>${s}</li>`).join('');
    const extra = v ? (typeof v.howto === 'string' ? v.howto : v.howtoSub) : state.mode === 2 ? g.howto2 : g.howto1;
    $('#howto-two').textContent = extra || '';
    $('#howto-two').hidden = !extra;
    $('#howto-safety').hidden = !g.safety;
    $('#howto-dist').textContent = `TV에서 ${g.distance || '1.5~3m'} 떨어져 서요`;
    $('#howto-heavy').hidden = !(g.heavy && device.lowPower);
    $('#scr-howto .presence').hidden = g.waitPresence === false;
    const bar = $('#howto-progress i');
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = `howtoBar ${CONFIG.flow.howtoSec}s linear forwards`;

    tracker.reset(state.mode, g.model);
    this.ready = false;
    this.skip = false;
    const loadAll = Promise.all([g.load(), wantModel(g.model, state.mode, !!g.segmentation)]);
    loadAll.then(([mod]) => { if (alive(run)) { this.module = mod; this.ready = true; } });
    (async () => {
      const t0 = performance.now();
      while (alive(run)) {
        const elapsed = (performance.now() - t0) / 1000;
        if ((elapsed >= CONFIG.flow.howtoSec || this.skip) && this.ready) break;
        if (elapsed >= CONFIG.flow.howtoSec && !this.ready) ui.loading(true, '동작 인식을 준비하고 있어요');
        await sleep(100);
      }
      ui.loading(false);
      if (alive(run)) go('play', this.module);
    })();
  },
  update() {
    for (const p of tracker.list) $(`#pres-${p.id + 1}`)?.classList.toggle('ok', p.present);
  },
  render(c) {
    host.drawCamera(c, 0.55);
  },
  exit() {
    ui.loading(false);
  },
};

// ---------------- 6~7. 카운트다운 + 게임 ----------------
screens.play = {
  async enter(mod) {
    const g = state.game;
    const run = state.runId;
    state.playing = false;
    ui.clearCaptions();
    // 다시 하기로 바로 왔을 때도 모델과 게임 파일 준비
    if (!mod || !det.active || det.active.kind !== g.model || !!det.active.opts.segmentation !== !!g.segmentation) {
      ui.loading(true, '준비 중이에요');
      tracker.reset(state.mode, g.model);
      [mod] = await Promise.all([g.load(), wantModel(g.model, state.mode, !!g.segmentation)]);
      ui.loading(false);
      if (!alive(run)) return;
    } else if (tracker.mode !== state.mode || tracker.kind !== g.model) {
      tracker.reset(state.mode, g.model);
    }
    sprites.loadGame(g.id);
    host.options = { variant: currentVariant() ? state.variant : null, ...(state.setupOpts || {}) };
    setDebugLegend(g.model, g.id);
    const inst = new mod.default();
    inst.init(host);
    inst.start(tracker.list);
    state.instance = inst;
    // 모두 보일 때까지 기다렸다가 카운트다운
    while (alive(run) && g.waitPresence !== false && !tracker.status().ok) {
      ui.pause(tracker.status());
      await sleep(100);
    }
    ui.pause(null);
    if (!alive(run)) return;
    await sleep(300);
    if (!g.noCountdown) await ui.countdown(CONFIG.flow.countdownStepSec);
    if (!alive(run)) return;
    state.playing = true;
  },
  update(dt) {
    const inst = state.instance;
    if (!inst || !state.playing) return;
    // 휴대폰 카메라가 끊기면 게임을 멈추고 안내 (다시 연결되면 이어서)
    if (!DEBUG && state.camSource === 'phone' && phone.lost) {
      if (!this.phonePaused) { this.phonePaused = true; inst.pause?.(true); }
      ui.pause({ title: '휴대폰 연결이 끊겼어요', sub: '휴대폰 화면이 켜져 있는지 확인해 주세요. 다시 연결되면 이어서 해요' });
      return;
    }
    if (this.phonePaused) { this.phonePaused = false; inst.pause?.(false); }
    const st = tracker.status();
    if (!st.ok && state.game.pauseWhenMissing !== false) {
      ui.pause(st);
      return;
    }
    ui.pause(null);
    inst.update({ players: tracker.list, results: state.results, mode: state.mode }, dt);
  },
  render(c) {
    if (state.instance) state.instance.render(c);
    else host.drawCamera(c, 0.6);
    if ((DEBUG || CONFIG.view.showLandmarks) && !state.game?.ownLandmarks) drawLandmarks(c, state.results, state.rect);
  },
  exit() {
    state.playing = false;
    state.instance?.end();
    state.instance = null;
    ui.pause(null);
    ui.loading(false);
    ui.clearCaptions();
  },
};

function endGame(data) {
  if (state.screen !== 'play') return;
  state.playing = false;
  const g = state.game;
  const v = currentVariant();
  // 협동처럼 2인이 한 팀인 결과는 forceMode: 1 로 한 칸만 보여 줌
  setTimeout(() => go('result', { ...data, gameId: g.id, gameTitle: g.title, subtitle: data.subtitle || (v ? v.title : ''), mode: data.forceMode || state.mode }), 50);
}

// ---------------- 8. 결과 ----------------
screens.result = {
  hover: true,
  enter(data) {
    wantModel('pose', 1);
    ui.showResult(data, {
      onAgain: () => { sfx.pop(); go('play'); },
      onMenu: () => { sfx.pop(); go('menu'); },
    });
  },
  render(c) {
    host.drawCamera(c, 0.4);
  },
};

// =============================================================
//  설정 창, 기록 창 (선생님 화면, 당토 디자인 규칙)
//  - 바꾸면 바로 적용돼요. 따로 "저장" 버튼이 없어요.
//  - 지우기처럼 되돌릴 수 없는 일은 창 안에서 한 번 더 물어봐요.
// =============================================================
function openModal(id) {
  closeModal();
  const dlg = $(`#${id}`);
  state.modal = id;
  pointer.setEnabled(false);
  if (id === 'modal-settings') buildSettings(true);
  if (id === 'modal-records') buildRecords();
  if (id === 'modal-phone') { phone.start(); drawPhoneQr(); updatePhoneUi(); }
  if (!dlg.open) dlg.showModal();
}
function closeModal() {
  if (!state.modal) return;
  const dlg = $(`#${state.modal}`);
  state.modal = null;
  if (dlg.open) dlg.close();
  pointer.setEnabled(!!screens[state.screen]?.hover);
}

const ALL_FIELDS = () => Object.values(SETTING_FIELDS).flat();
const fieldOf = path => ALL_FIELDS().find(f => f.path === path) || { path, type: 'toggle' };
const showValue = (f, v) => (f.type === 'choice' ? (f.options.find(o => o[0] === v)?.[1] ?? v) : f.type === 'toggle' ? (v ? '켜짐' : '꺼짐') : f.format ? f.format(v) : v);

// 바뀐 값이면 처음 값을 회색 글자로 알려 줌
function hintHtml(f, v) {
  const def = getDefault(f.path);
  if (v !== def && def !== undefined) return `<small class="changed">처음 값은 ${escapeHtml(showValue(f, def))}</small>`;
  return f.hint ? `<small>${f.hint}</small>` : '';
}

function fieldHtml(f) {
  const v = getPath(CONFIG, f.path);
  const id = 'set-' + f.path.replace(/\./g, '-');
  const label = `<span class="set-label"><b id="${id}-l">${f.label}</b>${hintHtml(f, v)}</span>`;
  if (f.type === 'toggle') {
    return `<label class="set-row" data-path="${f.path}">${label}
      <input type="checkbox" role="switch" class="dt-switch-l" aria-labelledby="${id}-l" ${v ? 'checked' : ''}></label>`;
  }
  if (f.type === 'choice') {
    return `<div class="set-row" data-path="${f.path}">${label}
      <div class="dt-seg" role="radiogroup" aria-labelledby="${id}-l">${f.options.map(([val, txt]) =>
        `<label><input type="radio" name="${id}" value="${val}" ${val === v ? 'checked' : ''}><span>${txt}</span></label>`).join('')}</div></div>`;
  }
  // range: 이름과 값은 윗줄, 막대는 아랫줄
  return `<div class="set-row stack" data-path="${f.path}">${label}
    <div class="set-range"><input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}" aria-labelledby="${id}-l"><output>${escapeHtml(showValue(f, v))}</output></div></div>`;
}

// 설정은 묶음(탭)으로: 기본, 학기 순위표, 게임마다 하나. 고른 묶음만 보여요
// fresh = 방금 연 것. 게임을 고르는 중이거나 그 게임 화면에서 열면 그 게임 묶음부터
function buildSettings(fresh = false) {
  const games = GAMES.filter(g => g.ready && SETTING_FIELDS[g.id]);
  const tabs = [['common', '기본'], ...(cloud.state.enabled ? [['cloud', '학기 순위표']] : []), ...games.map(g => [g.id, g.title])];
  const inGame = ['players', 'variant', 'setup', 'howto', 'play', 'result'].includes(state.screen) && state.game && SETTING_FIELDS[state.game.id];
  if (fresh && inGame) state.settingsTab = state.game.id;
  if (!tabs.some(t => t[0] === state.settingsTab)) state.settingsTab = 'common';
  const tab = state.settingsTab;
  const show = k => (k === tab ? '' : 'hidden');
  $('#settings-tabs').innerHTML = `<div class="rec-chips" role="group" aria-label="설정 묶음">${tabs.map(([k, t]) =>
    `<button type="button" class="dt-chip dt-chip--s" data-tab="${k}" aria-pressed="${k === tab}">${t}</button>`).join('')}</div>`;
  const common = SETTING_FIELDS.common.filter(f => !f.game || getGame(f.game)?.ready);
  const detectNow = det.active
    ? `지금 ${({ pose: '몸', face: '얼굴', gesture: '손' })[det.active.kind]} 인식 중이고, ${det.delegate === 'GPU' ? '그래픽 가속(GPU)' : 'CPU'}로 돌아가요.`
    : DEBUG ? '디버그 모드라서 가짜 인식을 써요.' : '아직 인식을 준비하고 있어요.';
  $('#settings-body').innerHTML = `
    <section class="set-group" data-tab="common" ${show('common')}>
      <div class="set-group-head"><h3>카메라</h3></div>
      <label class="set-row stack">
        <span class="set-label"><b>쓸 카메라</b><small>${DEBUG ? '디버그 모드에서는 카메라를 쓰지 않아요.' : '카메라가 여러 개면 여기서 바꿔요.'}</small></span>
        <select id="set-cam-select" ${DEBUG ? 'disabled' : ''}><option>${DEBUG ? '디버그 모드' : '카메라를 찾고 있어요'}</option></select>
      </label>
      ${fieldHtml({ path: 'camera.mirror', label: '거울 모드 (좌우 반전)', type: 'toggle', hint: '학생이 거울을 보듯 움직일 수 있어요.' })}
    </section>
    <section class="set-group" data-tab="common" ${show('common')}>
      <div class="set-group-head"><h3>인식과 화면</h3></div>
      ${common.map(fieldHtml).join('')}
      <p class="set-info">${detectNow}</p>
    </section>
    ${games.map(g => `
      <section class="set-group" data-tab="${g.id}" ${show(g.id)}>
        <div class="set-group-head"><h3>${g.title}</h3>
          <button type="button" class="dt-btn dt-btn--ghost dt-btn--xs" data-reset="games.${g.id}.">처음 값으로 되돌리기</button></div>
        ${SETTING_FIELDS[g.id].map(fieldHtml).join('')}
      </section>`).join('')}
    ${cloud.state.enabled ? `<section class="set-group" data-tab="cloud" ${show('cloud')}>
      <div class="set-group-head"><h3>학기 순위표</h3></div>
      <div id="cloud-box"></div>
    </section>` : ''}
    <section class="set-group" data-tab="common" ${show('common')}>
      <div class="set-group-head"><h3>되돌리기와 지우기</h3></div>
      <div class="set-actions">
        <button type="button" class="dt-btn dt-btn--weak dt-btn--s" data-ask="reset">모든 설정 처음 값으로</button>
        <button type="button" class="dt-btn dt-btn--outline dt-btn--s" data-ask="clear">기록 모두 지우기</button>
      </div>
      <div id="set-confirm"></div>
      <p class="set-info">판정 수치의 처음 값은 <code>js/config.js</code> 파일에 있어요. 여기서 바꾼 값은 이 브라우저에만 저장돼요.</p>
    </section>`;

  if (!DEBUG) fillCameraList();
  renderCloudBox(true);
  $$('#settings-tabs [data-tab]').forEach(b => b.addEventListener('click', () => {
    state.settingsTab = b.dataset.tab;
    $$('#settings-tabs [data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $$('#settings-body .set-group[data-tab]').forEach(sec => (sec.hidden = sec.dataset.tab !== b.dataset.tab));
    $('#settings-body').scrollTop = 0;
  }));
  if (fresh) $('#settings-body').scrollTop = 0;
  $('#set-cam-select')?.addEventListener('change', e => {
    const v = e.target.value;
    if (v === '__phone') { openModal('modal-phone'); return; }
    if (v) startCamera(v);
  });

  $$('#settings-body .set-row[data-path]').forEach(row => {
    const path = row.dataset.path;
    const f = fieldOf(path);
    const commit = val => {
      setSetting(path, val);
      const small = row.querySelector('.set-label small');
      const fresh = hintHtml(f, val);
      if (small) small.outerHTML = fresh || '';
      else if (fresh) row.querySelector('.set-label').insertAdjacentHTML('beforeend', fresh);
      onSettingChanged(path, val);
    };
    row.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', () => commit(r.value)));
    const range = row.querySelector('input[type=range]');
    range?.addEventListener('input', () => {
      const v = Number(range.value);
      row.querySelector('output').textContent = showValue(f, v);
      commit(v);
    });
    const sw = row.querySelector('input[role=switch]');
    sw?.addEventListener('change', () => commit(sw.checked));
  });

  $$('#settings-body [data-reset]').forEach(b => b.addEventListener('click', () => {
    resetSettings(b.dataset.reset);
    buildSettings();
    ui.toast('처음 값으로 되돌렸어요');
  }));

  // 되돌릴 수 없는 일은 창 안에서 한 번 더 물어보기
  $$('#settings-body [data-ask]').forEach(b => b.addEventListener('click', () => {
    const kind = b.dataset.ask;
    const n = countRecords();
    if (kind === 'clear' && !n) {
      askInline('#set-confirm', { title: '지울 기록이 없어요', desc: '게임을 마치면 기록이 쌓여요.' });
      return;
    }
    askInline('#set-confirm', kind === 'reset'
      ? { title: '바꾼 설정을 모두 처음 값으로 되돌릴까요?', desc: '기록은 그대로 남아요.', ok: '처음 값으로 되돌리기', critical: false,
        run: () => { resetSettings(''); setVolume(CONFIG.sound.volume); det.refresh(); buildSettings(); ui.toast('모든 설정을 처음 값으로 되돌렸어요'); } }
      : { title: `모든 게임의 기록 ${n}개를 지울까요?`, desc: '지운 뒤에는 되돌릴 수 없어요.', ok: `기록 ${n}개 지우기`, critical: true,
        run: () => { clearRecords(); $('#set-confirm').innerHTML = ''; ui.toast(`기록 ${n}개를 지웠어요`); } });
  }));
}

// 창 안에 확인 상자를 펼침 (대화상자를 겹쳐 띄우지 않기 위해)
function askInline(sel, { title, desc, ok, critical = true, run }) {
  const box = $(sel);
  box.innerHTML = `<div class="confirm ${ok && critical ? '' : 'info'}" role="alert"><b>${escapeHtml(title)}</b><p>${escapeHtml(desc)}</p>
    <div class="confirm-actions"><button type="button" class="dt-btn dt-btn--weak dt-btn--s" data-no>닫기</button>
    ${ok ? `<button type="button" class="dt-btn dt-btn--s ${critical ? 'dt-btn--critical' : 'dt-btn--neutral'}" data-yes>${escapeHtml(ok)}</button>` : ''}</div></div>`;
  box.querySelector('[data-no]').onclick = () => (box.innerHTML = '');
  const yes = box.querySelector('[data-yes]');
  if (yes) { yes.onclick = run; yes.focus(); } else box.querySelector('[data-no]').focus();
}

function onSettingChanged(path, val) {
  if (path === 'sound.volume') { unlock(); setVolume(val); sfx.pop(); }
  if (path === 'detect.quality') det.refresh();
  if (path === 'detect.resolution') det.lowRes = val === 'low';
  if (path === 'camera.mirror') $('#cam-mirror').checked = val;
}

// ---------------- 학기 순위표: 로그인, 지금 수업하는 반 ----------------
const GRADES = [1, 2, 3], ROOMS = Array.from({ length: 15 }, (_, i) => i + 1);
function classPickerHtml(p) {
  const [g = '', r = ''] = (cloud.getClass() || '').split('-');
  return `<div class="class-picks">
    <select id="${p}-grade" aria-label="학년"><option value="">학년 미정</option>${GRADES.map(x => `<option value="${x}" ${String(x) === g ? 'selected' : ''}>${x}학년</option>`).join('')}</select>
    <select id="${p}-room" aria-label="반"><option value="">반 미정</option>${ROOMS.map(x => `<option value="${x}" ${String(x) === r ? 'selected' : ''}>${x}반</option>`).join('')}</select></div>`;
}
function bindClassPicker(p) {
  const g = $(`#${p}-grade`), r = $(`#${p}-room`);
  if (!g || !r) return;
  const commit = () => cloud.setClass(g.value && r.value ? `${g.value}-${r.value}` : '');
  g.onchange = commit;
  r.onchange = commit;
}
// 반을 다른 곳에서 바꿨을 때 선택 상자 값만 맞추기
function syncClassPickers() {
  const [g = '', r = ''] = (cloud.getClass() || '').split('-');
  for (const p of ['set-cls', 'cam-cls']) {
    if ($(`#${p}-grade`)) { $(`#${p}-grade`).value = g; $(`#${p}-room`).value = r; }
  }
}

let cloudBoxSig = '';
function renderCloudBox(force = false) {
  const box = $('#cloud-box');
  if (!box) return;
  const st = cloud.state;
  const sig = `${st.user?.email || ''}|${st.error}|${st.pending}`;
  if (!force && sig === cloudBoxSig) return;
  cloudBoxSig = sig;
  box.innerHTML = !st.user ? `
      <p class="set-info">선생님 구글 계정으로 로그인한 컴퓨터의 기록을 한 순위표로 모아요. 로그인하면 결과 화면에 이번 학기 전체 반 순위가 나와요.</p>
      <div class="set-actions"><button type="button" class="dt-btn dt-btn--primary dt-btn--s" id="cloud-login">구글 계정으로 로그인</button></div>` : `
      <div class="set-row"><span class="set-label"><b>로그인됨</b><small>${escapeHtml(st.user.email)}</small></span>
        <button type="button" class="dt-btn dt-btn--weak dt-btn--s" id="cloud-logout">이 컴퓨터에서 로그아웃</button></div>
      ${st.error === 'denied' ? `<div class="confirm" role="alert"><b>이 계정은 순위표를 쓸 수 없어요</b><p>순위표에 등록된 선생님 메일로 다시 로그인해요.</p></div>` : ''}
      <div class="set-row stack"><span class="set-label"><b>지금 수업하는 반</b><small>기록 옆에 반 이름으로 붙어요. 수업하는 반이 바뀌면 여기나 카메라 준비 화면에서 바꿔요.</small></span>
        ${classPickerHtml('set-cls')}</div>
      <div class="set-tip"><b>지메일이 열려 있지 않게 해 두세요</b>
        <p>함께 쓰는 컴퓨터라 브라우저에 구글 계정이 로그인되어 있으면 학생이 지메일을 열 수 있어요. 구글 계정만 로그아웃해도 게임 로그인은 그대로 남아요.</p>
        <button type="button" class="dt-btn dt-btn--weak dt-btn--s" id="cloud-google-out">구글 로그아웃 창 열기</button></div>
      ${st.pending ? `<p class="set-info">아직 못 올린 기록이 ${st.pending}개 있어요. 인터넷이 다시 연결되면 저절로 올라가요.</p>` : ''}`;
  $('#cloud-login')?.addEventListener('click', () => cloud.signIn()
    .then(r => { if (r === 'blocked') ui.toast('로그인 창이 막혔어요. 주소창 오른쪽에서 팝업을 허용하고 다시 눌러 주세요'); })
    .catch(e => { console.warn('[cloud] 로그인 실패', e?.code || e); ui.toast('로그인하지 못했어요. 다시 눌러 주세요'); }));
  $('#cloud-logout')?.addEventListener('click', () => cloud.signOut());
  $('#cloud-google-out')?.addEventListener('click', () => window.open('https://accounts.google.com/Logout', '_blank', 'noopener'));
  bindClassPicker('set-cls');
}

// 카메라 준비 패널: 로그인했을 때만 '지금 수업하는 반'
let camClassSig = '';
function renderCamClass() {
  const box = $('#cam-class');
  if (!box) return;
  const on = cloud.ready();
  const sig = String(on);
  if (sig === camClassSig) { syncClassPickers(); return; }
  camClassSig = sig;
  box.hidden = !on;
  box.innerHTML = on ? `<span>지금 수업하는 반 (학기 순위표)</span>${classPickerHtml('cam-cls')}` : '';
  bindClassPicker('cam-cls');
}
cloud.onChange(() => { renderCloudBox(); renderCamClass(); syncClassPickers(); });

// ---------------- 기록 창 ----------------
function buildRecords(active = null) {
  // 기록판: 게임마다 하나 이상 (가위바위보는 방식마다 따로)
  const boards = GAMES.filter(g => g.ready).flatMap(g => g.boards || [{ key: g.id, title: g.title }]);
  const cur = boards.some(b => b.key === (active || state.recordsTab)) ? active || state.recordsTab : boards[0]?.key;
  state.recordsTab = cur;
  const g = boards.find(b => b.key === cur);
  // 학기 순위표(로그인했을 때)와 이 컴퓨터의 오늘 기록
  const semOn = cloud.ready();
  const scope = semOn ? state.recordsScope || 'sem' : 'today';
  const list = topRecords(cur, 5);
  const todayHtml = list.length
    ? `<ol class="rec-list">${list.map((r, i) => `<li><span class="rank ${i ? '' : 'first'}">${i + 1}</span><span class="nick">${escapeHtml(r.nick || r.label || '익명')}</span><span class="score">${escapeHtml(r.text || String(r.score))}</span></li>`).join('')}</ol>
       <div class="set-actions"><button type="button" class="dt-btn dt-btn--ghost dt-btn--s" id="rec-clear">이 게임 기록 지우기</button></div>`
    : `<div class="rec-empty"><b>오늘은 아직 기록이 없어요</b>게임을 마치면 점수가 여기에 쌓여요.</div>`;
  $('#records-body').innerHTML = `
    ${semOn ? `<div class="dt-seg rec-scope" role="radiogroup" aria-label="기록 범위">
        <label><input type="radio" name="rec-scope" value="sem" ${scope === 'sem' ? 'checked' : ''}><span>이번 학기 (전체 반)</span></label>
        <label><input type="radio" name="rec-scope" value="today" ${scope === 'today' ? 'checked' : ''}><span>오늘 (이 컴퓨터)</span></label></div>`
      : cloud.state.enabled ? '<p class="set-info">설정에서 선생님 구글 계정으로 로그인하면 이번 학기 전체 반 순위가 보여요.</p>' : ''}
    ${boards.length > 1 ? `<div class="rec-chips">${boards.map(x =>
      `<button type="button" class="dt-chip dt-chip--s" data-g="${x.key}" aria-pressed="${x.key === cur}">${x.title}</button>`).join('')}</div>`
      : `<div class="set-group-head"><h3>${g.title}</h3></div>`}
    ${scope === 'sem' ? '<div id="rec-sem"><p class="set-info">이번 학기 순위를 불러오고 있어요</p></div>' : todayHtml}
    <div id="rec-confirm"></div>`;
  $$('#records-body .rec-chips button').forEach(b => b.addEventListener('click', () => buildRecords(b.dataset.g)));
  $('#records-body .rec-chips [aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  $$('#records-body input[name="rec-scope"]').forEach(r => r.addEventListener('change', () => { state.recordsScope = r.value; buildRecords(cur); }));
  const clear = $('#rec-clear');
  if (clear) clear.onclick = () => {
    const n = countRecords(cur);
    askInline('#rec-confirm', {
      title: `'${g.title}' 기록 ${n}개를 지울까요?`, desc: '이 컴퓨터의 오늘 기록만 지워요. 지운 뒤에는 되돌릴 수 없어요.', ok: `기록 ${n}개 지우기`,
      run: () => { clearRecords(cur); buildRecords(cur); ui.toast(`기록 ${n}개를 지웠어요`); },
    });
  };
  if (scope === 'sem') fillSemesterRecords(cur);
}

// 기록 창의 이번 학기 순위 (줄마다 지우기: 장난스러운 닉네임 같은 것)
async function fillSemesterRecords(cur) {
  const res = await cloud.top(cur, 20);
  const box = $('#rec-sem');
  if (!box || state.recordsTab !== cur) return;
  if (!res) {
    box.innerHTML = '<div class="rec-empty"><b>순위를 불러오지 못했어요</b>인터넷 연결을 확인하고 기록 창을 다시 열어 주세요.</div>';
    return;
  }
  if (!res.list.length) {
    box.innerHTML = '<div class="rec-empty"><b>이번 학기에는 아직 기록이 없어요</b>게임을 마치면 점수가 여기에 쌓여요.</div>';
    return;
  }
  box.innerHTML = `<ol class="rec-list">${res.list.map((r, i) => `<li><span class="rank ${i ? '' : 'first'}">${i + 1}</span>
    <span class="nick">${escapeHtml(whoLabel(r))}</span><span class="score">${escapeHtml(r.text || String(r.score))}</span>
    <button type="button" class="dt-btn dt-btn--ghost dt-btn--xs" data-del="${i}" aria-label="${escapeHtml(whoLabel(r))} 기록 지우기">지우기</button></li>`).join('')}</ol>`;
  box.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', () => {
    const r = res.list[+btn.dataset.del];
    askInline('#rec-confirm', {
      title: `'${whoLabel(r)}' 기록을 순위표에서 지울까요?`, desc: '장난스러운 닉네임 같은 기록을 지울 때 써요. 지운 뒤에는 되돌릴 수 없어요.', ok: '기록 지우기',
      run: async () => {
        const ok = await cloud.remove(cur, res.sem, r.id);
        $('#rec-confirm').innerHTML = '';
        buildRecords(cur);
        ui.toast(ok ? '순위표에서 지웠어요' : '지우지 못했어요. 인터넷 연결을 확인해 주세요');
      },
    });
  }));
}

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// =============================================================
//  매 화면(프레임)마다 도는 반복
// =============================================================
let last = performance.now();
let lastVideoTime = -1;
let fpsCount = 0, fpsT = last, renderFps = 0;
let dpr = 1;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function loop(now) {
  step(now);
  requestAnimationFrame(loop);
}

function step(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = Math.max(last, now);
  resize();
  const w = innerWidth, h = innerHeight;
  state.rect = DEBUG || !video.videoWidth
    ? coverRect(16, 9, w, h)
    : coverRect(video.videoWidth, video.videoHeight, w, h);

  // 1) 동작 인식
  const kind = currentKind();
  if (DEBUG) {
    dbg.screenToNorm = (x, y) => ({ x: (x - state.rect.x) / state.rect.w, y: (y - state.rect.y) / state.rect.h });
    const mode = ['howto', 'play'].includes(state.screen) ? state.mode : 1;
    state.results = dbg.results(kind, mode, dt, 16 / 9);
  } else if (!state.holdCam && camera.ready && det.active && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const r = det.detect(video, now);
    if (r) state.results = r;
  }

  // 2) 1P/2P 배정
  if (state.results && state.results.kind === tracker.kind) tracker.update(state.results, dt);

  // 3) 손 커서
  if (pointer.enabled) {
    const useMouse = DEBUG && dbg.mouse.inside;
    const pose = state.results?.kind === 'pose' ? largestPose(state.results) : null;
    pointer.update(dt, useMouse ? null : pose, state.results?.aspect || 16 / 9, useMouse ? dbg.mouse : null);
  }

  // 4) 화면별 진행
  const scr = screens[state.screen];
  scr?.update?.(dt);

  // 5) 그리기
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  scr?.render?.(ctx);
  if (DEBUG || CONFIG.view.showFps) drawFps(w);

  fpsCount++;
  if (now - fpsT >= 1000) {
    renderFps = (fpsCount * 1000) / (now - fpsT);
    fpsCount = 0;
    fpsT = now;
  }
}

function drawFps(w) {
  const lines = [
    `화면 ${renderFps.toFixed(0)}fps`,
    state.camSource === 'phone' ? `휴대폰 지연 ${phone.latency != null ? `약 ${Math.round(phone.latency)}ms` : '재는 중'}` : '',
    DEBUG ? '인식: 디버그(가짜)' : `인식 ${det.fps.toFixed(0)}fps, ${det.ms.toFixed(0)}ms`,
    DEBUG ? '' : `${det.active?.kind || '-'}, ${det.delegate}, ${CONFIG.detect.quality}${det.lowRes ? ', 작은 그림' : ''}`,
  ].filter(Boolean);
  ctx.save();
  ctx.font = "15px 'Jua', sans-serif";
  const bw = 230, bh = lines.length * 20 + 12;
  const y0 = innerHeight - bh - 10; // 오른쪽 아래 (버튼을 가리지 않게)
  ctx.fillStyle = 'rgba(23,19,31,.72)';
  ctx.fillRect(w - bw - 10, y0, bw, bh);
  ctx.fillStyle = '#5BE7FF';
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, w - bw, y0 + 7 + i * 20));
  ctx.restore();
}

// =============================================================
//  버튼과 키보드 연결
// =============================================================
function wire() {
  // 아이콘 채우기
  $$('[data-icon]').forEach(el => (el.innerHTML = ICON[el.dataset.icon] + el.innerHTML));
  $('#pchoice-1 .pchoice-art').innerHTML = peopleArt(1);
  $('#pchoice-2 .pchoice-art').innerHTML = peopleArt(2);
  buildMenu();
  sprites.loadCards().then(refreshCardArt);

  // 아무 곳이나 처음 누르면 소리 켜기
  addEventListener('pointerdown', unlock, { once: false, passive: true });

  $('#scr-opening').addEventListener('click', () => screens.opening.begin());
  $('#btn-cam-next').onclick = () => { unlock(); sfx.pop(); go('menu'); };
  $('#btn-cam-retry').onclick = () => startCamera(null, { forceWebcam: true });
  $('#btn-cam-phone').onclick = () => openModal('modal-phone');
  $('#btn-cam-phone2').onclick = () => openModal('modal-phone');
  $('#pm-done').onclick = () => closeModal();
  $('#pm-renew').onclick = () => { phone.start({ renew: true }); drawPhoneQr(); updatePhoneUi(); };
  $('#pm-webcam').onclick = () => { closeModal(); startCamera(null, { forceWebcam: true }); };
  wirePhone();
  $('#cam-select').addEventListener('change', e => {
    const v = e.target.value;
    if (v === '__phone') { openModal('modal-phone'); return; }
    if (v) startCamera(v);
  });
  $('#cam-mirror').addEventListener('change', e => { setSetting('camera.mirror', e.target.checked); });

  $('#btn-settings').onclick = () => openModal('modal-settings');
  $('#btn-cam-settings').onclick = () => openModal('modal-settings');
  $('#btn-records').onclick = () => openModal('modal-records');
  $('#btn-camera').onclick = () => go('camera');
  $$('dialog.sheet [data-close]').forEach(b => (b.onclick = closeModal));
  $$('dialog.sheet').forEach(d => {
    // 뒤 막(창 바깥)을 누르면 닫기
    d.addEventListener('click', e => { if (e.target === d) closeModal(); });
    // ESC 등으로 닫혔을 때도 상태를 맞춤
    d.addEventListener('close', () => { if (state.modal === d.id) { state.modal = null; pointer.setEnabled(!!screens[state.screen]?.hover); } });
  });

  $('#btn-players-back').onclick = () => { sfx.pop(); go('menu'); };
  $$('#scr-players .pchoice').forEach(b => (b.onclick = () => {
    sfx.pop();
    state.mode = Number(b.dataset.mode);
    go(variantsOf(state.game, state.mode) ? 'variant' : state.game.setup ? 'setup' : 'howto');
  }));
  $('#btn-variant-back').onclick = () => { sfx.pop(); go('players'); };
  $('#scr-howto').addEventListener('click', () => (screens.howto.skip = true));

  addEventListener('keydown', e => {
    if (e.target.closest?.('input, select, textarea')) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (state.modal) return closeModal();
      if (screens[state.screen]?.onEscape?.()) return;
      if (state.screen !== 'menu' && state.screen !== 'opening') { unlock(); go('menu'); }
      else if (state.screen === 'opening') { unlock(); go('menu'); }
      return;
    }
    if (state.screen === 'opening' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      screens.opening.begin();
    } else if (state.screen === 'howto' && e.code === 'Space') {
      e.preventDefault();
      screens.howto.skip = true;
    } else if (e.code === 'Space') {
      e.preventDefault(); // 화면이 스크롤되거나 버튼이 눌리지 않게
    }
  });

  // 디버그 안내
  if (DEBUG) {
    $('#debug-panel').hidden = false;
    document.body.classList.add('debug');
    setDebugLegend('pose');
  }
  // 아이폰/아이패드: 터치 조작
  if (device.touch) document.body.classList.add('touch');
}

// =============================================================
//  시작!
// =============================================================
wire();
go('opening');
requestAnimationFrame(loop);
// 카메라를 켜기 전부터 MediaPipe 파일을 미리 받아 두기 (시간 절약)
if (!DEBUG) wantModel('pose', 1);

// 콘솔에서 상태를 볼 수 있게 (문제 확인용)
window.__game = { state, det, tracker, camera, CONFIG, dbg, go, phone };
// 디버그 모드: 시간을 빨리 감아서 시험 (예: __game.advance(2) = 2초 진행)
if (DEBUG) {
  window.__game.advance = (sec, fps = 30) => {
    let t = Math.max(last, performance.now());
    for (let i = 0; i < Math.round(sec * fps); i++) { t += 1000 / fps; step(t); }
  };
}
