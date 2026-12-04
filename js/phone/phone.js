// =============================================================
//  휴대폰 카메라 페이지 (아이폰 Safari에서 열려요)
//  카메라 영상을 컴퓨터로 실시간으로만 보내요. 녹화, 저장 기능은 없어요.
//  주소: phone.html#연결번호  (컴퓨터 화면의 QR에 들어 있어요)
// =============================================================
import { CONFIG } from '../config.js';
import { loadPeer, rtcConfig, peerErrorText, hasTurn } from './link.js';

const $ = s => document.querySelector(s);
const [roomId, ...flags] = decodeURIComponent(location.hash.slice(1)).split('&');
const relayOnly = flags.includes('relay') && hasTurn();
const video = $('#video');
const box = $('#status');

let stream = null, peer = null, call = null, conn = null;
let facing = 'environment';
let wake = null;
let started = false, stopped = false;
let retryTimer = null, retries = 0;

function setStatus(state, text, sub = '') {
  box.dataset.state = state;
  $('#status-text').textContent = text;
  $('#status-sub').textContent = sub;
}

if (!/^bodygame-[a-z0-9]{6,}$/.test(roomId || '')) {
  setStatus('error', '컴퓨터 화면의 QR 코드를 찍어서 들어와 주세요', '이 주소에는 연결 번호가 없어요.');
  $('#btn-start').disabled = true;
}

// ---------- 카메라 ----------
async function openCamera() {
  const c = CONFIG.phone;
  const next = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.fps, max: c.fps } },
  });
  const track = next.getVideoTracks()[0];
  if ('contentHint' in track) track.contentHint = 'motion';
  track.addEventListener('ended', () => {
    // 아이폰은 다른 앱으로 가면 카메라를 멈춰요
    if (!stopped) setStatus('lost', '카메라가 멈췄어요', '이 화면으로 돌아오면 다시 켜요.');
  });
  const old = stream;
  stream = next;
  video.srcObject = stream;
  $('#video-box').classList.add('on');
  // 이미 연결돼 있으면 영상만 바꿔 끼우기 (다시 걸지 않음)
  const sender = call?.peerConnection?.getSenders().find(s => s.track?.kind === 'video' || !s.track);
  if (sender) await sender.replaceTrack(track);
  old?.getTracks().forEach(t => t.stop());
  sendInfo();
}

function sendInfo() {
  const s = stream?.getVideoTracks()[0]?.getSettings?.() || {};
  if (conn?.open) conn.send({ type: 'info', info: { facing, w: s.width, h: s.height, fps: s.frameRate } });
}

// ---------- 연결 ----------
async function connect() {
  const Peer = await loadPeer();
  if (!peer || peer.destroyed) {
    peer = new Peer({ config: rtcConfig(relayOnly), debug: 1 });
    peer.on('open', dial);
    peer.on('error', err => {
      if (err?.type === 'peer-unavailable') {
        setStatus('error', '컴퓨터의 연결 화면을 찾지 못했어요', '컴퓨터 화면이 열려 있는지 보고, 새로 나온 QR을 다시 찍어 주세요. 5초마다 다시 시도해요.');
        retryLater(5000, true);
        return;
      }
      setStatus('error', peerErrorText(err), '잠시 뒤에 다시 시도해요.');
      retryLater(4000, true);
    });
    peer.on('disconnected', () => {
      if (!stopped) setTimeout(() => { if (peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500);
    });
  } else if (peer.open) {
    dial();
  } else if (peer.disconnected) {
    peer.reconnect();
  }
}

function dial() {
  if (stopped || !stream) return;
  setStatus('connecting', '컴퓨터와 연결하고 있어요', relayOnly ? '중계 서버만 쓰는 시험 중이에요.' : '');
  try { call?.close(); } catch { /* 무시 */ }
  try { conn?.close(); } catch { /* 무시 */ }
  conn = peer.connect(roomId, { reliable: true });
  conn.on('open', sendInfo);
  conn.on('data', msg => {
    if (msg?.type === 'ping') { try { conn.send({ type: 'pong', t: msg.t }); } catch { /* 무시 */ } }
  });
  const c = peer.call(roomId, stream);
  call = c;
  if (!c) { retryLater(3000); return; }
  const pc = c.peerConnection;
  // 컴퓨터는 찾았는데 영상 길이 안 열리면 (학교망 방화벽)
  setTimeout(() => {
    if (call === c && !['connected', 'completed'].includes(pc.iceConnectionState) && !stopped) {
      setStatus('error', '컴퓨터는 찾았는데 영상이 가는 길이 막혔어요', 'LTE(데이터)로 연결했다면 와이파이를 켜고 컴퓨터와 같은 학교 와이파이에 연결한 뒤 이 페이지를 새로 고쳐 주세요.');
    }
  }, CONFIG.phone.iceTimeoutSec * 1000);
  pc.addEventListener('iceconnectionstatechange', () => {
    if (call !== c) return;
    const s = pc.iceConnectionState;
    if (s === 'connected' || s === 'completed') {
      retries = 0;
      setStatus('live', '컴퓨터로 영상을 보내고 있어요', '이 화면을 켜 둔 채로 휴대폰을 세워 두세요.');
      tuneSender(pc);
    }
    if (s === 'failed') retryLater(1500);
    if (s === 'disconnected') setTimeout(() => { if (call === c && pc.iceConnectionState === 'disconnected') retryLater(500); }, 2500);
  });
  c.on('close', () => { if (call === c) retryLater(1500); });
}

// 움직임이 많은 영상이라 해상도보다 부드러움을 먼저
function tuneSender(pc) {
  const sender = pc.getSenders().find(s => s.track?.kind === 'video');
  if (!sender?.getParameters) return;
  try {
    const p = sender.getParameters();
    p.degradationPreference = 'maintain-framerate';
    if (p.encodings?.[0]) p.encodings[0].maxBitrate = 2_500_000;
    sender.setParameters(p).catch(() => {});
  } catch { /* 지원하지 않는 브라우저 */ }
}

function retryLater(ms = 2000, keepStatus = false) {
  if (stopped || retryTimer) return;
  retries++;
  if (!keepStatus) setStatus('lost', '연결이 끊겼어요. 다시 연결하고 있어요', `${retries}번째 다시 시도 중이에요.`);
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    if (stopped) return;
    if (!stream || !stream.active || stream.getVideoTracks()[0]?.readyState === 'ended') {
      try { await openCamera(); } catch { /* 아래 connect에서 다시 */ }
    }
    connect();
  }, ms);
}

// ---------- 화면 꺼짐 막기 ----------
async function keepAwake() {
  const el = $('#wake');
  if (!('wakeLock' in navigator)) { el.textContent = '이 휴대폰은 화면 꺼짐 막기를 지원하지 않아요. 자동 잠금을 직접 꺼 주세요.'; return; }
  try {
    wake = await navigator.wakeLock.request('screen');
    el.textContent = '화면 꺼짐 막기가 켜져 있어요.';
    wake.addEventListener('release', () => { if (!stopped) el.textContent = '화면 꺼짐 막기가 풀렸어요. 화면을 한 번 눌러 주세요.'; });
  } catch {
    el.textContent = '화면 꺼짐 막기를 켜지 못했어요. 자동 잠금을 직접 꺼 주세요.';
  }
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !started || stopped) return;
  keepAwake();
  if (!stream?.active || stream.getVideoTracks()[0]?.readyState === 'ended') {
    try { await openCamera(); } catch { /* 무시 */ }
    connect();
  }
});
document.addEventListener('click', () => { if (started && !stopped && !wake) keepAwake(); });

// ---------- 버튼 ----------
$('#btn-start').addEventListener('click', async () => {
  const btn = $('#btn-start');
  btn.disabled = true;
  stopped = false;
  setStatus('connecting', '카메라를 켜고 있어요', '카메라 허용 창이 나오면 허용을 눌러 주세요.');
  try {
    await openCamera();
  } catch (e) {
    btn.disabled = false;
    const denied = e?.name === 'NotAllowedError';
    setStatus('error', denied ? '카메라를 허용하지 않았어요' : '카메라를 켜지 못했어요',
      denied ? '주소창의 aA 버튼, 웹 사이트 설정에서 카메라를 허용으로 바꾼 뒤 다시 눌러 주세요.' : '다른 앱이 카메라를 쓰고 있으면 끄고 다시 눌러 주세요.');
    return;
  }
  started = true;
  btn.hidden = true;
  $('#btn-flip').hidden = false;
  $('#btn-stop').hidden = false;
  keepAwake();
  try {
    await connect();
  } catch {
    setStatus('error', '연결 프로그램을 받지 못했어요', '인터넷 연결을 확인하고 새로 고침해 주세요.');
  }
});

$('#btn-flip').addEventListener('click', async () => {
  facing = facing === 'environment' ? 'user' : 'environment';
  try { await openCamera(); } catch {
    facing = facing === 'environment' ? 'user' : 'environment';
    setStatus(box.dataset.state, $('#status-text').textContent, '다른 카메라로 바꾸지 못했어요.');
  }
});

$('#btn-stop').addEventListener('click', () => {
  stopped = true;
  clearTimeout(retryTimer);
  retryTimer = null;
  try { call?.close(); } catch { /* 무시 */ }
  try { conn?.close(); } catch { /* 무시 */ }
  try { peer?.destroy(); } catch { /* 무시 */ }
  peer = call = conn = null;
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  video.srcObject = null;
  $('#video-box').classList.remove('on');
  try { wake?.release(); } catch { /* 무시 */ }
  wake = null;
  $('#wake').textContent = '';
  setStatus('idle', '연결을 끊었어요', '다시 하려면 카메라 켜고 연결하기를 눌러 주세요.');
  $('#btn-start').hidden = false;
  $('#btn-start').disabled = false;
  $('#btn-flip').hidden = true;
  $('#btn-stop').hidden = true;
  started = false;
});

// 테스트용 (자동 시험에서 상태 확인)
window.__phone = { get state() { return box.dataset.state; }, get call() { return call; } };
