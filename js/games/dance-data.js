// =============================================================
//  댄스 안무 데이터 — 형식, 만들기, 꺼내 쓰기, 비교, 저장
// -------------------------------------------------------------
//  안무 = '시간별 관절 좌표' JSON 하나 (영상, 음악은 넣지 않아요)
//  {
//    format: 'bodygame-dance', version: 1,
//    id, title,                 안무 이름
//    song: '노래.mp3',          음악 파일 이름 (파일 자체는 저장하지 않음)
//    offset: 0,                 싱크: 안무를 음악보다 몇 초 늦게 보여 줄지 (음수면 먼저)
//    fps: 15, duration: 48.0,   1초에 몇 장면, 전체 길이(초)
//    source: 'builtin' | 'webcam' | 'video' | 'file',
//    joints: [...13개 이름],
//    frames: [[x0,y0, x1,y1, ... x12,y12, rootX, rootY], ...]
//    cues: [[시간, '동작 이름'], ...]   (있으면 '다음 동작' 이름으로 보여 줘요)
//  }
//  좌표는 '앞에서 본 모습'(관객 시점, 춤추는 사람의 오른쪽이 화면 왼쪽)이고,
//  골반 가운데를 0, 몸통 길이(어깨 가운데 ~ 골반 가운데)를 1로 맞춘 값이에요.
//  그래서 키나 서 있는 자리와 상관없이 같은 안무로 비교할 수 있어요.
//  관절이 안 보였던 장면은 null 로 저장해요.
// =============================================================
import { P } from '../core/detectors.js';

export const FORMAT = 'bodygame-dance';
export const JOINTS = ['nose', 'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist',
  'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle'];
export const J = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const MP = JOINTS.map(n => P[n]);   // MediaPipe 관절 번호
export const NJ = JOINTS.length;
export const FRAME_LEN = NJ * 2 + 2;

// 채점에 쓰는 팔다리 마디 [시작 관절, 끝 관절, 무게]
//  팔이 다리보다 훨씬 중요해요. 다리 무게가 크면 가만히 서 있어도 다리가 맞아서 점수가 나와요.
export const SEGMENTS = [
  [J.leftShoulder, J.leftElbow, 1], [J.leftElbow, J.leftWrist, 0.8],
  [J.rightShoulder, J.rightElbow, 1], [J.rightElbow, J.rightWrist, 0.8],
  [J.leftHip, J.leftKnee, 0.3], [J.leftKnee, J.leftAnkle, 0.2],
  [J.rightHip, J.rightKnee, 0.3], [J.rightKnee, J.rightAnkle, 0.2],
];
const ARM_SEGS = 4;

// 막대 인형 뼈대 (그릴 때)
export const BONES = [
  [J.leftShoulder, J.rightShoulder], [J.leftShoulder, J.leftElbow], [J.leftElbow, J.leftWrist],
  [J.rightShoulder, J.rightElbow], [J.rightElbow, J.rightWrist], [J.leftShoulder, J.leftHip],
  [J.rightShoulder, J.rightHip], [J.leftHip, J.rightHip], [J.leftHip, J.leftKnee], [J.leftKnee, J.leftAnkle],
  [J.rightHip, J.rightKnee], [J.rightKnee, J.rightAnkle],
];

// ---------------------------------------------------------
//  카메라 관절 → 앞에서 본 좌표
// ---------------------------------------------------------
/**
 * @param lm      정리된 Pose 관절 33개 (화면 기준. 거울 모드면 좌우가 뒤집혀 있음)
 * @param aspect  영상 가로/세로
 * @param mirrored  lm이 거울 모드로 뒤집혀 있는지
 * @returns { pts:[[x,y]|null ×13], hip:[x,y], torso } 또는 null (몸통이 안 보이면)
 */
export function fromLandmarks(lm, aspect, mirrored, minVis = 0.5) {
  const pts = MP.map(k => {
    const p = lm[k];
    if (!p || (p.v ?? 1) < minVis) return null;
    return [(mirrored ? 1 - p.x : p.x) * aspect, p.y];
  });
  const ls = pts[J.leftShoulder], rs = pts[J.rightShoulder], lh = pts[J.leftHip], rh = pts[J.rightHip];
  if (!ls || !rs) return null;
  // 골반이 안 보이면(가까이 섰을 때) 어깨 아래로 어림
  const sc = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
  const sw = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]);
  const hip = lh && rh ? [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2] : [sc[0], sc[1] + sw * 1.45];
  const torso = Math.max(1e-3, Math.hypot(sc[0] - hip[0], sc[1] - hip[1]));
  return { pts, hip, torso };
}

// ---------------------------------------------------------
//  녹화한 장면들 → 안무 데이터
// ---------------------------------------------------------
/**
 * @param samples [{ t, pts, hip, torso }]  (fromLandmarks 결과에 시간 t를 붙인 것)
 */
export function buildChoreo(samples, { title, song = '', source = 'webcam', fps = 15, offset = 0 } = {}) {
  const ok = samples.filter(s => s && s.pts).sort((a, b) => a.t - b.t);
  if (ok.length < 4) return null;
  const t0 = ok[0].t;
  const duration = ok[ok.length - 1].t - t0;
  if (duration < 2) return null;
  const torsos = ok.map(s => s.torso).sort((a, b) => a - b);
  const T = torsos[Math.floor(torsos.length / 2)];
  const root0 = ok[0].hip;
  const n = Math.floor(duration * fps) + 1;
  const frames = [];
  let j = 0;
  const r3 = v => Math.round(v * 1000) / 1000;
  for (let f = 0; f < n; f++) {
    const t = t0 + f / fps;
    while (j < ok.length - 2 && ok[j + 1].t < t) j++;
    const a = ok[j], b = ok[Math.min(j + 1, ok.length - 1)];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const frame = [];
    for (let i = 0; i < NJ; i++) {
      const pa = a.pts[i] && [a.pts[i][0] - a.hip[0], a.pts[i][1] - a.hip[1]];
      const pb = b.pts[i] && [b.pts[i][0] - b.hip[0], b.pts[i][1] - b.hip[1]];
      const p = pa && pb ? [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k] : pa || pb;
      frame.push(p ? r3(p[0] / T) : null, p ? r3(p[1] / T) : null);
    }
    const hx = a.hip[0] + (b.hip[0] - a.hip[0]) * k, hy = a.hip[1] + (b.hip[1] - a.hip[1]) * k;
    frame.push(r3((hx - root0[0]) / T), r3((hy - root0[1]) / T));
    frames.push(frame);
  }
  return {
    format: FORMAT, version: 1, id: newId(), title: title || '새 안무', song, offset, fps,
    duration: Math.round(((n - 1) / fps) * 100) / 100, source, created: new Date().toISOString(),
    joints: JOINTS, frames,
  };
}

export const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------------------------------------------------------
//  t초의 자세 꺼내기 (장면 사이는 부드럽게 이어 줌)
// ---------------------------------------------------------
/** @returns { pts:[[x,y]|null ×13], root:[x,y] } */
export function poseAt(ch, t) {
  const F = ch.frames;
  const x = Math.min(Math.max(t, 0), ch.duration) * ch.fps;
  const i = Math.min(F.length - 1, Math.floor(x));
  const a = F[i], b = F[Math.min(F.length - 1, i + 1)];
  const k = x - i;
  const pts = [];
  for (let n = 0; n < NJ; n++) {
    const ax = a[n * 2], ay = a[n * 2 + 1], bx = b[n * 2], by = b[n * 2 + 1];
    if (ax == null && bx == null) pts.push(null);
    else if (ax == null) pts.push([bx, by]);
    else if (bx == null) pts.push([ax, ay]);
    else pts.push([ax + (bx - ax) * k, ay + (by - ay) * k]);
  }
  const ra = [a[NJ * 2] ?? 0, a[NJ * 2 + 1] ?? 0], rb = [b[NJ * 2] ?? 0, b[NJ * 2 + 1] ?? 0];
  return { pts, root: [ra[0] + (rb[0] - ra[0]) * k, ra[1] + (rb[1] - ra[1]) * k] };
}

// ---------------------------------------------------------
//  두 자세 비교 (팔다리 마디의 방향 각도 차이, 몸 크기·위치와 상관없음)
// ---------------------------------------------------------
const ang = (pts, a, b) => (pts[a] && pts[b] ? Math.atan2(pts[b][1] - pts[a][1], pts[b][0] - pts[a][0]) : null);
const angDiff = (x, y) => {
  let d = Math.abs(x - y) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return (d * 180) / Math.PI;
};
/** 기준 자세 각도 미리 계산 */
export function segAngles(pts) {
  return SEGMENTS.map(([a, b]) => ang(pts, a, b));
}
/**
 * @returns 평균 각도 차이(도), 비교할 팔이 모자라면 null
 */
export function poseError(refAng, stuAng, minArms = 3) {
  let sum = 0, wsum = 0, arms = 0, refArms = 0;
  SEGMENTS.forEach(([, , w], i) => {
    const r = refAng[i], s = stuAng[i];
    if (r == null) return;
    if (i < ARM_SEGS) refArms++;
    if (s == null) return;
    if (i < ARM_SEGS) arms++;
    sum += angDiff(r, s) * w;
    wsum += w;
  });
  if (refArms < minArms) return { err: null, judge: false };          // 기준 안무 팔이 안 보이는 구간은 채점 안 함
  if (arms < minArms || !wsum) return { err: 180, judge: true };      // 학생 팔이 안 보이면 Miss
  return { err: sum / wsum, judge: true };
}

// ---------------------------------------------------------
//  가져오기 / 내보내기
// ---------------------------------------------------------
export function validate(obj) {
  if (!obj || typeof obj !== 'object') return '안무 파일이 아니에요';
  if (obj.format !== FORMAT) return "'몸으로 게임하기' 안무 파일이 아니에요";
  if (!Array.isArray(obj.frames) || obj.frames.length < 4) return '안무 장면이 너무 적어요';
  if (!(obj.fps > 0 && obj.fps <= 60)) return '안무 파일의 장면 수(fps)가 이상해요';
  if (obj.frames.some(f => !Array.isArray(f) || f.length !== FRAME_LEN || f.some(v => v !== null && typeof v !== 'number'))) return '안무 파일 안의 좌표가 이상해요';
  return '';
}
export function importChoreo(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { error: 'JSON 파일을 읽지 못했어요' }; }
  const err = validate(obj);
  if (err) return { error: err };
  const ch = {
    format: FORMAT, version: 1, id: newId(), title: String(obj.title || '불러온 안무').slice(0, 40), song: String(obj.song || ''),
    offset: Number(obj.offset) || 0, fps: obj.fps, duration: (obj.frames.length - 1) / obj.fps, source: 'file',
    created: obj.created || new Date().toISOString(), joints: JOINTS, frames: obj.frames,
    cues: Array.isArray(obj.cues) ? obj.cues.filter(c => Array.isArray(c) && typeof c[0] === 'number').map(c => [c[0], String(c[1]).slice(0, 20)]) : undefined,
  };
  return { choreo: ch };
}
export function exportText(ch) {
  const { format, version, title, song, offset, fps, duration, source, created, joints, cues } = ch;
  const head = JSON.stringify({ format, version, title, song, offset, fps, duration, source, created, joints, cues }, null, 1).slice(0, -2);
  // 장면은 한 줄에 하나씩 (파일을 열어 봐도 읽기 쉽게)
  return `${head},\n "frames": [\n${ch.frames.map(f => '  ' + JSON.stringify(f)).join(',\n')}\n ]\n}\n`;
}

// ---------------------------------------------------------
//  저장소 (IndexedDB, 이 브라우저 안에만 저장)
// ---------------------------------------------------------
const DB_NAME = 'bodygame', STORE = 'dances';
let dbp = null;
let memory = new Map(); // IndexedDB를 못 쓰는 브라우저(사생활 보호 모드 등)에서는 메모리에만
function openDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('no idb'));
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }).catch(e => { dbp = null; throw e; });
  }
  return dbp;
}
function tx(mode, fn) {
  return openDb().then(db => new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  }));
}
export async function listDances() {
  try { return (await tx('readonly', s => s.getAll())) || []; } catch { return [...memory.values()]; }
}
export async function saveDance(ch) {
  try { await tx('readwrite', s => s.put(ch)); return true; } catch { memory.set(ch.id, ch); return false; }
}
export async function deleteDance(id) {
  try { await tx('readwrite', s => s.delete(id)); } catch { memory.delete(id); }
}

// ---------------------------------------------------------
//  기본 안무: '신나는 교실 체조' (직접 만든 동작, 120 BPM, 48초)
//  자세를 '팔다리 각도'로 적고, 박자마다 다음 자세로 움직여요.
// ---------------------------------------------------------
//  각도 적는 법 (오른쪽 팔다리 기준, 왼쪽은 좌우를 뒤집어 같은 숫자로)
//   90 = 아래로, 180 = 바깥쪽 옆으로, -90 = 위로, 0 = 몸 안쪽으로
const BASE = {
  nose: [0, -1.42], lsh: [0.42, -1], rsh: [-0.42, -1], lhip: [0.2, 0], rhip: [-0.2, 0],
  ua: 0.6, fa: 0.55, th: 0.82, sh: 0.8,
};
const STAND = { R: [100, 95], L: [100, 95], RL: [95, 92], LL: [95, 92], dy: 0, lean: 0 };
const pose = o => ({ ...STAND, ...o });
const PO = {
  stand: pose({}),
  clapUp: pose({ R: [-70, -69], L: [-70, -69] }),
  T: pose({ R: [180, 180], L: [180, 180] }),
  hips: pose({ R: [120, 40], L: [120, 40] }),
  upR: pose({ R: [-135, -135], L: [120, 40] }),
  upL: pose({ L: [-135, -135], R: [120, 40] }),
  punchR: pose({ R: [180, 180], L: [120, -60] }),
  punchL: pose({ L: [180, 180], R: [120, -60] }),
  vUp: pose({ R: [-115, -110], L: [-115, -110] }),
  squat: pose({ R: [120, 40], L: [120, 40], RL: [130, 60], LL: [130, 60], dy: 0.3 }),
  leanR: pose({ R: [-75, -20], L: [120, 40], lean: 14 }),
  leanL: pose({ L: [-75, -20], R: [120, 40], lean: -14 }),
  swimA: pose({ R: [-95, -95], L: [95, 95] }),
  swimB: pose({ L: [-95, -95], R: [95, 95] }),
  heartA: pose({ R: [-105, -35], L: [-105, -35], lean: -8 }),
  heartB: pose({ R: [-105, -35], L: [-105, -35], lean: 8 }),
  stepR: pose({ R: [180, 180], L: [180, 180], RL: [118, 100] }),
  stepL: pose({ R: [180, 180], L: [180, 180], LL: [118, 100] }),
  discoR: pose({ R: [-120, -125], L: [60, 40] }),
  discoL: pose({ L: [-120, -125], R: [60, 40] }),
  star: pose({ R: [-150, -150], L: [-150, -150], RL: [110, 108], LL: [110, 108] }),
};
// [마디 수, A 자세, B 자세, 동작 이름]
const ROUTINE = [
  [2, 'stand', 'stand', '준비'],
  [2, 'clapUp', 'stand', '머리 위로 박수'],
  [2, 'T', 'hips', '팔 벌리기'],
  [2, 'upR', 'upL', '한 팔씩 위로'],
  [2, 'punchR', 'punchL', '옆으로 펀치'],
  [2, 'vUp', 'squat', '만세하고 앉기'],
  [2, 'leanR', 'leanL', '옆구리 늘리기'],
  [2, 'swimA', 'swimB', '수영'],
  [2, 'heartA', 'heartB', '하트'],
  [2, 'stepR', 'stepL', '스텝'],
  [2, 'discoR', 'discoL', '디스코'],
  [1, 'clapUp', 'stand', '머리 위로 박수'],
  [1, 'star', 'star', '마무리 포즈'],
];
export const BUILTIN_BPM = 120;

function fk(p) {
  const rad = d => (d * Math.PI) / 180;
  const dir = (deg, side) => { const a = rad(side === 'R' ? deg : 180 - deg); return [Math.cos(a), Math.sin(a)]; };
  const pts = new Array(NJ).fill(null);
  const L = (o, deg, len, side) => { const d = dir(deg, side); return [o[0] + d[0] * len, o[1] + d[1] * len]; };
  // 윗몸 (기울이기: 골반 가운데를 축으로 돌림)
  const c = Math.cos(rad(p.lean)), s = Math.sin(rad(p.lean));
  const rot = q => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
  const rsh = rot(BASE.rsh), lsh = rot(BASE.lsh);
  pts[J.rightShoulder] = rsh;
  pts[J.leftShoulder] = lsh;
  pts[J.nose] = rot(BASE.nose);
  const re = L(rsh, p.R[0], BASE.ua, 'R'), le = L(lsh, p.L[0], BASE.ua, 'L');
  pts[J.rightElbow] = re;
  pts[J.leftElbow] = le;
  pts[J.rightWrist] = L(re, p.R[1], BASE.fa, 'R');
  pts[J.leftWrist] = L(le, p.L[1], BASE.fa, 'L');
  pts[J.rightHip] = BASE.rhip;
  pts[J.leftHip] = BASE.lhip;
  const rk = L(BASE.rhip, p.RL[0], BASE.th, 'R'), lk = L(BASE.lhip, p.LL[0], BASE.th, 'L');
  pts[J.rightKnee] = rk;
  pts[J.leftKnee] = lk;
  pts[J.rightAnkle] = L(rk, p.RL[1], BASE.sh, 'R');
  pts[J.leftAnkle] = L(lk, p.LL[1], BASE.sh, 'L');
  return pts;
}

function mixPose(a, b, k) {
  const m = (x, y) => x + (y - x) * k;
  const m2 = (x, y) => [m(x[0], y[0]), m(x[1], y[1])];
  return { R: m2(a.R, b.R), L: m2(a.L, b.L), RL: m2(a.RL, b.RL), LL: m2(a.LL, b.LL), dy: m(a.dy, b.dy), lean: m(a.lean, b.lean) };
}

let builtinCache = null;
export function builtinChoreos() {
  if (builtinCache) return builtinCache;
  const beat = 60 / BUILTIN_BPM;
  const keys = [];      // 박자마다 자세
  const cues = [];
  let b = 0;
  for (const [bars, A, B, name] of ROUTINE) {
    cues.push([Math.round(b * beat * 100) / 100, name]);
    for (let i = 0; i < bars * 4; i++, b++) keys.push(PO[i % 2 === 0 ? A : B]);
  }
  keys.push(PO.star);
  const fps = 15;
  const duration = (keys.length - 1) * beat;
  const frames = [];
  const r3 = v => Math.round(v * 1000) / 1000;
  for (let f = 0; f <= Math.round(duration * fps); f++) {
    const t = f / fps;
    const k = Math.min(keys.length - 2, Math.floor(t / beat));
    const u = t / beat - k;
    // 박자 앞쪽 45%는 멈춰 있다가, 나머지 동안 다음 자세로 (박자에 딱 맞춰 도착)
    const e0 = Math.min(1, Math.max(0, (u - 0.45) / 0.55));
    const e = e0 * e0 * (3 - 2 * e0);
    const p = mixPose(keys[k], keys[k + 1], e);
    const pts = fk(p);
    const bounce = 0.035 * (1 - Math.cos(u * Math.PI * 2)) / 2;
    const frame = [];
    for (const q of pts) frame.push(r3(q[0]), r3(q[1]));
    frame.push(0, r3(p.dy + bounce));
    frames.push(frame);
  }
  builtinCache = [{
    format: FORMAT, version: 1, id: 'builtin-gym', title: '신나는 교실 체조', song: '', offset: 0, fps,
    duration: Math.round(duration * 100) / 100, source: 'builtin', builtin: true, bpm: BUILTIN_BPM,
    created: '2026-11-27T00:00:00.000Z', joints: JOINTS, frames, cues,
  }];
  return builtinCache;
}
