// =============================================================
//  휴대폰 카메라 연결 시험 페이지 (컴퓨터 쪽)
//  학교망에서 휴대폰 영상이 오는지, 지연이 얼마인지 게임에 붙이기 전에 확인해요.
// =============================================================
import { CONFIG } from '../config.js';
import { ICON } from '../core/art.js';
import { PhoneReceiver, phoneUrl, drawQr, latencyVerdict, hasTurn, probeNetwork } from './link.js';

const $ = s => document.querySelector(s);
const video = $('#video');
let rx = null;
let latSamples = [];      // 화면에 실제로 보인 프레임 기준 지연 (브라우저가 알려 줄 때)
let lastStats = null;

$('#privacy').innerHTML = `${ICON.lock}<span>영상은 실시간으로만 받고 저장하지 않아요. 연결 도우미(PeerJS 공개 서버)는 연결 정보만 주고받고 영상은 지나가지 않아요.</span>`;
$('#relay-row').hidden = !hasTurn();

// 이 컴퓨터가 바깥 주소를 찾을 수 있는지 (학교망이 UDP를 막았는지)
probeNetwork().then(r => {
  $('#s-net').textContent = r.stun ? `바깥 주소 찾기 됨` : '바깥 주소 찾기 막힘';
  if (!r.stun) $('#s-net').title = '학교망이 UDP를 막은 것 같아요. 같은 와이파이나 핫스팟에서만 연결될 수 있어요';
}).catch(() => ($('#s-net').textContent = '점검하지 못했어요'));

function setStatus(state, text, sub = '') {
  $('#status').dataset.state = state;
  $('#status-text').textContent = text;
  $('#status-sub').textContent = sub;
}
function overlay(title, sub = '') {
  const o = $('#overlay');
  o.hidden = !title;
  $('#overlay-title').textContent = title || '';
  $('#overlay-sub').textContent = sub;
}

async function start() {
  rx?.close();
  video.srcObject = null;
  latSamples = [];
  const relayOnly = $('#relay').checked;
  rx = new PhoneReceiver({ relayOnly });
  const url = phoneUrl(rx.id, relayOnly);
  $('#url').textContent = url;
  drawQr($('#qr'), url).catch(() => { $('#url').textContent = `QR을 그리지 못했어요. 휴대폰에서 이 주소를 직접 열어 주세요: ${url}`; });
  overlay('휴대폰을 기다리고 있어요', 'QR을 찍고 휴대폰에서 연결하기를 눌러 주세요.');
  rx.addEventListener('state', e => {
    const { state, text } = e.detail;
    const sub = {
      waiting: relayOnly ? '중계 서버만 쓰는 시험 중이에요.' : '',
      error: '',
      lost: '휴대폰 화면이 켜져 있는지 확인해 주세요. 다시 연결되면 저절로 이어져요.',
    }[state] || '';
    setStatus(state, text, sub);
    if (state === 'error') overlay('연결하지 못했어요', text);
    if (state === 'lost') overlay('휴대폰 연결이 끊겼어요', sub);
    if (state === 'live') overlay('');
    $('#s-drops').textContent = `${rx.drops}번`;
  });
  rx.addEventListener('blocked', () => {
    const sub = '휴대폰과 컴퓨터가 서로 다른 망(LTE와 학교망 등)이라 직접 연결이 막혔어요. 휴대폰을 학교 와이파이에 연결하고 휴대폰 페이지를 새로 고쳐 다시 시험해 보세요.';
    overlay('영상이 오는 길이 막혔어요', sub);
    setStatus('error', '휴대폰은 찾았는데 영상이 오는 길이 막혔어요', sub);
    $('#verdict').dataset.level = 'slow';
    $('#verdict').textContent = '이 망에서는 직접 연결이 안 돼요. 중계 서버가 필요해요';
  });
  rx.addEventListener('stream', e => {
    video.srcObject = e.detail.stream;
    video.play().catch(() => {});
    watchFrames();
  });
  await rx.start();
}

// 프레임이 올 때마다: 멈춤 감지 + (가능하면) 찍은 때부터 화면에 보일 때까지 시간
function watchFrames() {
  if (!video.requestVideoFrameCallback) return;
  const cb = (now, meta) => {
    rx?.frameTick();
    if (meta.captureTime && meta.expectedDisplayTime) {
      const ms = meta.expectedDisplayTime - meta.captureTime;
      if (ms > 0 && ms < 5000) {
        latSamples.push(ms);
        if (latSamples.length > 60) latSamples.shift();
      }
    }
    video.requestVideoFrameCallback(cb);
  };
  video.requestVideoFrameCallback(cb);
}

// 1초마다 숫자 새로 쓰기
setInterval(async () => {
  if (!rx) return;
  if (!video.requestVideoFrameCallback && video.readyState >= 2) rx.frameTick();
  rx.checkStall();
  if (rx.state !== 'live') return;
  const s = await rx.stats();
  lastStats = s;
  let lat = null, how = '추정';
  if (latSamples.length >= 10) {
    const sorted = [...latSamples].sort((a, b) => a - b);
    lat = sorted[Math.floor(sorted.length / 2)];
    how = '측정';
  } else if (s.rtt != null || s.pingRtt != null) {
    // 휴대폰에서 찍고 보내는 데 약 50ms + 망 편도 + 받는 쪽 버퍼 + 풀기 + 화면 1장
    const oneWay = (s.rtt ?? s.pingRtt) / 2;
    lat = 50 + oneWay + (s.jitterMs || 0) + (s.decodeMs || 0) + 16;
  }
  $('#lat-label').textContent = `지연 시간 (${how})`;
  $('#s-lat').textContent = lat != null ? `약 ${Math.round(lat)}ms` : '-';
  const v = latencyVerdict(lat);
  $('#verdict').dataset.level = v.level;
  $('#verdict').textContent = lat != null ? v.text : '재는 중이에요';
  $('#s-route').textContent = s.route === 'relay' ? '중계 서버 거침' : s.route === 'direct' ? (s.local === 'host' && s.remote === 'host' ? '같은 망 직접 연결' : '직접 연결') : '-';
  const rtt = s.rtt ?? s.pingRtt;
  $('#s-rtt').textContent = rtt != null ? `${Math.round(rtt)}ms` : '-';
  $('#s-res').textContent = s.w ? `${s.w}×${s.h}, ${Math.round(s.fps || 0)}fps` : '-';
  $('#s-rate').textContent = s.kbps != null ? `${(s.kbps / 1000).toFixed(1)}Mbps` : '-';
}, 1000);

// 눈으로 재는 시계 (1/1000초)
const t0 = performance.now();
function tick() {
  if (!$('#clock').hidden) $('#clock-num').textContent = ((performance.now() - t0) / 1000).toFixed(3);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
$('#clock-on').addEventListener('change', e => { $('#clock').hidden = !e.target.checked; });

$('#relay').addEventListener('change', () => start());
$('#btn-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#url').textContent);
    $('#btn-copy').textContent = '복사했어요';
  } catch {
    $('#btn-copy').textContent = '복사하지 못했어요';
  }
  setTimeout(() => ($('#btn-copy').textContent = '주소 복사하기'), 2000);
});
addEventListener('pagehide', () => rx?.close());

start();

// 테스트용
window.__ct = { get rx() { return rx; }, get stats() { return lastStats; }, get lat() { return latSamples; } };
