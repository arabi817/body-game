// =============================================================
//  휴대폰 무선 카메라 연결 (컴퓨터 쪽 받기 + 공통 도구)
// -------------------------------------------------------------
//  흐름: 컴퓨터가 무작위 번호로 PeerJS 서버에 '대기' → QR에 휴대폰 주소(#번호)
//        → 휴대폰이 같은 번호로 전화 걸기(영상) + 데이터 통로(지연 재기)
//  영상은 휴대폰 → 컴퓨터로 바로(또는 암호화된 채로 중계 서버를 거쳐) 가고, 어디에도 저장하지 않아요.
// =============================================================
import { CONFIG } from '../config.js';

const loaded = new Map();
export function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.crossOrigin = 'anonymous';
      s.onload = () => res();
      s.onerror = () => { loaded.delete(src); rej(new Error('load')); };
      document.head.appendChild(s);
    }));
  }
  return loaded.get(src);
}
export async function loadPeer() {
  if (!window.Peer) await loadScript(CONFIG.phone.peerjsUrl);
  return window.Peer;
}

export function makeId() {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return 'bodygame-' + [...a].map(b => (b % 36).toString(36)).join('');
}
export const hasTurn = () => (CONFIG.phone.turnServers || []).length > 0;
export function rtcConfig(relayOnly = false) {
  return { iceServers: [...CONFIG.phone.iceServers, ...(CONFIG.phone.turnServers || [])], iceTransportPolicy: relayOnly && hasTurn() ? 'relay' : 'all' };
}

/**
 * 이 컴퓨터의 망 점검: STUN으로 바깥 주소를 찾을 수 있는지 (UDP가 막혔는지)
 * @returns { stun: true|false, ms }
 */
export async function probeNetwork(timeoutMs = 5000) {
  const t0 = performance.now();
  const pc = new RTCPeerConnection({ iceServers: CONFIG.phone.iceServers });
  pc.createDataChannel('probe');
  let stun = false;
  const done = new Promise(res => {
    pc.onicecandidate = e => {
      if (!e.candidate) return res();
      if (/ typ srflx /.test(e.candidate.candidate)) { stun = true; res(); }
    };
    setTimeout(res, timeoutMs);
  });
  await pc.setLocalDescription(await pc.createOffer());
  await done;
  pc.close();
  return { stun, ms: Math.round(performance.now() - t0) };
}
/** 휴대폰이 열 주소 (내 컴퓨터에서 시험할 때도 휴대폰은 배포된 https 주소를 열어요) */
export function phoneUrl(id, relayOnly = false) {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  const base = local ? CONFIG.phone.publicBase : new URL('./', location.href).href;
  return `${base}phone.html#${id}${relayOnly ? '&relay' : ''}`;
}

/** QR 코드 그리기 (이 컴퓨터 안에서 그려요. 주소를 밖으로 보내지 않음) */
export async function drawQr(canvas, text, px = 260) {
  if (!window.qrcode) await loadScript(CONFIG.phone.qrUrl);
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), quiet = 3;
  const cell = Math.floor(px / (n + quiet * 2));
  const size = cell * (n + quiet * 2);
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#111';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
}

// PeerJS 오류 → 선생님이 읽을 안내
export function peerErrorText(err) {
  const t = err?.type || '';
  if (t === 'network' || t === 'socket-error' || t === 'socket-closed' || t === 'server-error')
    return '연결 도우미 서버(PeerJS)에 접속하지 못했어요. 학교망에서 막혔을 수 있어요. 휴대폰 핫스폿에 컴퓨터를 연결해 시험해 보세요';
  if (t === 'browser-incompatible') return '이 브라우저는 실시간 영상 연결을 못 해요. 크롬이나 엣지로 열어 주세요';
  if (t === 'peer-unavailable') return '상대 화면을 찾지 못했어요. QR을 다시 찍어 주세요';
  if (t === 'unavailable-id') return '연결 번호가 겹쳤어요. 새로 고침해 주세요';
  return `연결 중에 문제가 생겼어요 (${t || '알 수 없음'})`;
}

// ---------------------------------------------------------
//  컴퓨터 쪽: 휴대폰 영상 받기
//  이벤트: state {state, text}, stream {stream}, lost, back
//  state: loading | waiting | connecting | live | lost | error
// ---------------------------------------------------------
export class PhoneReceiver extends EventTarget {
  constructor({ relayOnly = false, id = null } = {}) {
    super();
    this.relayOnly = relayOnly;
    // 예전 번호를 다시 쓰면, 그 번호를 기억하는 휴대폰이 저절로 다시 붙어요
    this.id = id && /^bodygame-[a-z0-9]{6,}$/.test(id) ? id : makeId();
    this.idRetries = 0;
    this.state = 'loading';
    this.stream = null;
    this.pc = null;
    this.conn = null;
    this.call = null;
    this.drops = 0;
    this.pingRtt = null;
    this.phoneInfo = {};
    this.lastFrameAt = 0;
    this.closed = false;
  }

  #set(state, text = '') {
    this.state = state;
    this.dispatchEvent(new CustomEvent('state', { detail: { state, text } }));
  }

  async start() {
    let Peer;
    try { Peer = await loadPeer(); } catch {
      this.#set('error', '연결 프로그램(PeerJS)을 받지 못했어요. 인터넷 연결을 확인해 주세요');
      return;
    }
    if (this.closed) return;
    this.Peer = Peer;
    this.#openPeer();
    this.pingTimer = setInterval(() => this.#ping(), 1000);
  }

  #openPeer() {
    if (this.closed) return;
    const Peer = this.Peer;
    try { this.peer?.destroy(); } catch { /* 무시 */ }
    this.peer = new Peer(this.id, { config: rtcConfig(this.relayOnly), debug: 1 });
    this.peer.on('open', () => {
      this.idRetries = 0;
      if (this.state !== 'live' && this.state !== 'lost' && this.state !== 'connecting') this.#set('waiting', '휴대폰을 기다리고 있어요');
    });
    this.peer.on('error', err => {
      const t = err?.type;
      if (t === 'peer-unavailable') return;
      // 방금 새로 고침해서 서버가 예전 번호를 아직 들고 있으면 잠시 뒤 같은 번호로 다시
      if (t === 'unavailable-id' && this.idRetries < 10) {
        this.idRetries++;
        this.#set('loading', '연결 번호를 다시 받는 중이에요');
        setTimeout(() => this.#openPeer(), 3000);
        return;
      }
      if (t === 'unavailable-id') { this.id = makeId(); this.dispatchEvent(new Event('newid')); setTimeout(() => this.#openPeer(), 500); return; }
      if (this.state === 'live') return; // 영상은 이미 오고 있으면 서버 오류는 무시
      this.#set('error', peerErrorText(err));
      // 학교망이 잠깐 끊긴 경우를 위해 10초 뒤 다시
      if (['network', 'socket-error', 'socket-closed', 'server-error'].includes(t)) setTimeout(() => { if (!this.closed && this.state === 'error') this.#openPeer(); }, 10000);
    });
    this.peer.on('disconnected', () => {
      // 서버와의 연결만 끊긴 것 (영상은 계속될 수 있음). 새 휴대폰이 붙을 수 있게 다시 접속
      if (!this.closed) setTimeout(() => { try { this.peer.reconnect(); } catch { /* 무시 */ } }, 1500);
    });
    this.peer.on('call', call => this.#onCall(call));
    this.peer.on('connection', conn => this.#onConn(conn));
  }

  #onCall(call) {
    // 새 휴대폰(또는 다시 연결)이 오면 예전 것은 닫기
    if (this.call && this.call !== call) { try { this.call.close(); } catch { /* 무시 */ } }
    this.call = call;
    this.everConnected = false;
    if (this.state !== 'lost') this.#set('connecting', '휴대폰과 연결하고 있어요');
    call.answer();
    this.pc = call.peerConnection;
    call.on('stream', stream => {
      this.stream = stream;
      this.lastFrameAt = performance.now();
      this.dispatchEvent(new CustomEvent('stream', { detail: { stream } }));
    });
    const pc = call.peerConnection;
    // 신호는 오갔는데 영상 길이 안 열리면: 학교망 방화벽이 막은 것
    clearTimeout(this.iceTimer);
    this.iceTimer = setTimeout(() => {
      if (this.call === call && !this.everConnected) {
        this.blocked = true;
        this.#set('error', '휴대폰은 찾았는데 영상이 오는 길이 막혔어요');
        this.dispatchEvent(new Event('blocked'));
      }
    }, CONFIG.phone.iceTimeoutSec * 1000);
    pc.addEventListener('iceconnectionstatechange', () => {
      if (this.call !== call) return;
      const s = pc.iceConnectionState;
      if (s === 'connected' || s === 'completed') {
        this.everConnected = true;
        clearTimeout(this.iceTimer);
        this.#goLive();
      }
      if (s === 'failed' && !this.everConnected) {
        clearTimeout(this.iceTimer);
        this.blocked = true;
        this.#set('error', '휴대폰은 찾았는데 영상이 오는 길이 막혔어요');
        this.dispatchEvent(new Event('blocked'));
      } else if ((s === 'disconnected' || s === 'failed') && this.everConnected) this.markLost();
    });
    call.on('close', () => { if (this.call === call) this.markLost(); });
  }

  #onConn(conn) {
    if (this.conn && this.conn !== conn) { try { this.conn.close(); } catch { /* 무시 */ } }
    this.conn = conn;
    conn.on('data', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'pong') this.pingRtt = performance.now() - msg.t;
      if (msg.type === 'info') this.phoneInfo = { ...this.phoneInfo, ...msg.info };
    });
  }

  #ping() {
    if (this.conn?.open) { try { this.conn.send({ type: 'ping', t: performance.now() }); } catch { /* 무시 */ } }
  }

  /** 화면이 멈췄는지 확인 (영상이 lostSec 동안 안 오면 끊긴 것) */
  frameTick() {
    this.lastFrameAt = performance.now();
    // 끊긴 뒤에 늦게 도착한 장면 하나로 '다시 연결됨'이 되지 않게, 영상 길이 열려 있을 때만
    const ice = this.pc?.iceConnectionState;
    if ((this.state === 'lost' || this.state === 'connecting') && (ice === 'connected' || ice === 'completed')) this.#goLive();
  }
  #goLive() {
    if (this.state === 'live') return;
    const back = this.state === 'lost';
    this.#set('live', back ? '휴대폰 영상을 다시 받고 있어요' : '휴대폰 영상을 받고 있어요');
    if (back) this.dispatchEvent(new Event('back'));
  }
  checkStall() {
    if (this.state === 'live' && performance.now() - this.lastFrameAt > CONFIG.phone.lostSec * 1000) this.markLost();
  }
  markLost() {
    if (this.state === 'lost' || this.closed) return;
    this.drops++;
    this.#set('lost', '휴대폰 연결이 끊겼어요');
    this.dispatchEvent(new Event('lost'));
  }

  /** 연결 상태 숫자 모으기 */
  async stats() {
    const out = { rtt: null, jitterMs: null, decodeMs: null, fps: null, w: null, h: null, kbps: null, route: null, local: null, remote: null, pingRtt: this.pingRtt };
    const pc = this.pc;
    if (!pc) return out;
    let rep;
    try { rep = await pc.getStats(); } catch { return out; }
    let pair = null;
    const byId = new Map();
    rep.forEach(r => byId.set(r.id, r));
    rep.forEach(r => {
      if (r.type === 'transport' && r.selectedCandidatePairId) pair = byId.get(r.selectedCandidatePairId);
    });
    if (!pair) rep.forEach(r => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (pair) {
      if (pair.currentRoundTripTime != null) out.rtt = pair.currentRoundTripTime * 1000;
      const lc = byId.get(pair.localCandidateId), rc = byId.get(pair.remoteCandidateId);
      out.local = lc?.candidateType;
      out.remote = rc?.candidateType;
      out.route = lc?.candidateType === 'relay' || rc?.candidateType === 'relay' ? 'relay' : 'direct';
    }
    rep.forEach(r => {
      if (r.type !== 'inbound-rtp' || r.kind !== 'video') return;
      if (r.jitterBufferEmittedCount) out.jitterMs = (r.jitterBufferDelay / r.jitterBufferEmittedCount) * 1000;
      if (r.framesDecoded) out.decodeMs = (r.totalDecodeTime / r.framesDecoded) * 1000;
      out.fps = r.framesPerSecond ?? null;
      out.w = r.frameWidth ?? null;
      out.h = r.frameHeight ?? null;
      const now = r.timestamp, bytes = r.bytesReceived;
      if (this._lastBytes && now > this._lastBytes.t) out.kbps = ((bytes - this._lastBytes.b) * 8) / (now - this._lastBytes.t);
      this._lastBytes = { t: now, b: bytes };
    });
    return out;
  }

  close() {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.iceTimer);
    try { this.call?.close(); } catch { /* 무시 */ }
    try { this.conn?.close(); } catch { /* 무시 */ }
    try { this.peer?.destroy(); } catch { /* 무시 */ }
    this.stream = null;
  }
}

/** 지연(ms)으로 판정 문구 */
export function latencyVerdict(ms) {
  if (ms == null) return { level: 'none', text: '재는 중이에요' };
  if (ms <= CONFIG.phone.goodMs) return { level: 'good', text: '게임에 쓰기 좋아요' };
  if (ms <= CONFIG.phone.okMs) return { level: 'ok', text: '쓸 수는 있어요. 빠른 게임은 조금 늦게 느껴져요' };
  return { level: 'slow', text: '느려요. 게임에 쓰기 어려워요' };
}
