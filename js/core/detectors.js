// =============================================================
//  detectors.js — MediaPipe 모델 불러오기, 실행, 해제
// -------------------------------------------------------------
//  - 모델은 필요할 때만 불러오고, 한 번에 하나만 실행합니다.
//  - 메뉴에서 쓰는 몸(pose) 모델은 계속 들고 있고, 얼굴/손 모델은 하나만 들고 있어요.
//  - GPU로 먼저 해 보고, 안 되면 CPU로 자동 전환합니다.
//  - 파일은 저장소 안 /wasm, /models 폴더에서 먼저 찾고, 없을 때만 인터넷(CDN)에서 받습니다.
//
//  결과는 모든 게임이 같은 모양으로 받도록 정리해서 돌려줍니다.
//  좌표는 '화면 기준'입니다 (거울 모드면 이미 좌우가 뒤집힌 값).
//   x: 0(왼쪽) ~ 1(오른쪽),  y: 0(위) ~ 1(아래)
// =============================================================
import { CONFIG } from '../config.js';
import { bbox } from './util.js';

// 0.10.35를 쓰는 이유: 1.x 버전부터는 사용 통계를 Google 서버(odml.pa.googleapis.com)로 보내요.
// 학교에서 쓰므로 외부로 아무것도 보내지 않는 마지막 버전을 저장소에 넣어 둡니다.
const VERSION = '0.10.35';
const CDN_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const CDN_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const GCS = 'https://storage.googleapis.com/mediapipe-models';

const MODELS = {
  pose_lite: ['models/pose_landmarker_lite.task', `${GCS}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`],
  pose_full: ['models/pose_landmarker_full.task', `${GCS}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`],
  face: ['models/face_landmarker.task', `${GCS}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`],
  gesture: ['models/gesture_recognizer.task', `${GCS}/gesture_recognizer/gesture_recognizer/float16/latest/gesture_recognizer.task`],
};

// 파일이 실제로 있는지 살짝 물어보기
async function exists(url) {
  try {
    const r = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return r.ok;
  } catch {
    return false;
  }
}
const abs = rel => new URL(rel, document.baseURI).href;

export class Detectors {
  constructor() {
    this.vision = null;        // MediaPipe 모듈
    this.fileset = null;       // wasm 파일 위치
    this.entries = new Map();  // 'pose' | 'face' | 'gesture' → 불러온 모델
    this.activeKind = null;    // 지금 실행 중인 모델 종류
    this.queue = Promise.resolve();
    this.loading = false;
    this.source = { bundle: '-', wasm: '-', models: {} };
    this.onNotice = null;      // 안내 메시지를 띄울 함수 (main.js가 연결)
    // 속도 측정
    this.ms = 0;               // 최근 인식 1번에 걸린 시간(ms, 평균)
    this.fps = 0;              // 1초에 몇 번 인식하는지
    this._count = 0;
    this._countT = performance.now();
    this._slowSince = 0;
    this.lowRes = CONFIG.detect.resolution === 'low';
    this._small = null;        // 해상도를 낮출 때 쓰는 작은 캔버스
  }

  get active() { return this.entries.get(this.activeKind) || null; }
  get delegate() { return this.active?.delegate || '-'; }

  // ---------- 1) MediaPipe 본체 불러오기 ----------
  async #loadVision() {
    if (this.vision) return;
    try {
      this.vision = await import('../../wasm/vision_bundle.mjs');
      this.source.bundle = '내 저장소';
    } catch (err) {
      console.warn('[detectors] 로컬 vision_bundle.mjs를 못 불러와서 CDN을 씁니다.', err);
      this.vision = await import(CDN_BUNDLE);
      this.source.bundle = 'CDN';
    }
    const localWasm = abs('wasm');
    const useLocal = await exists(localWasm + '/vision_wasm_internal.wasm');
    this.source.wasm = useLocal ? '내 저장소' : 'CDN';
    this.fileset = await this.vision.FilesetResolver.forVisionTasks(useLocal ? localWasm : CDN_WASM);
  }

  async #modelPath(key) {
    const [local, cdn] = MODELS[key];
    if (this.source.models[key]) return this.source.models[key].url;
    const ok = await exists(abs(local));
    this.source.models[key] = { url: ok ? abs(local) : cdn, from: ok ? '내 저장소' : 'CDN' };
    return this.source.models[key].url;
  }

  #modelKey(kind, opts) {
    return kind === 'pose' ? `pose_${opts.quality}` : kind;
  }

  // ---------- 2) 모델 하나 만들기 (GPU → 실패하면 CPU) ----------
  async #create(kind, opts, forceCPU = false) {
    const V = this.vision;
    const key = this.#modelKey(kind, opts);
    const modelAssetPath = await this.#modelPath(key);
    const d = CONFIG.detect;
    const make = delegate => {
      const baseOptions = { modelAssetPath, delegate };
      if (kind === 'pose') {
        return V.PoseLandmarker.createFromOptions(this.fileset, {
          baseOptions, runningMode: 'VIDEO', numPoses: opts.num,
          minPoseDetectionConfidence: d.minDetectionConfidence,
          minPosePresenceConfidence: d.minPresenceConfidence,
          minTrackingConfidence: d.minTrackingConfidence,
          outputSegmentationMasks: !!opts.segmentation,
        });
      }
      if (kind === 'face') {
        return V.FaceLandmarker.createFromOptions(this.fileset, {
          // 얼굴 확대 인식을 쓰면 잘라낸 그림 한 장에 얼굴이 하나씩이라 1
          baseOptions, runningMode: 'VIDEO', numFaces: faceTaskNum(opts.num),
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: d.minDetectionConfidence,
          minFacePresenceConfidence: d.minPresenceConfidence,
          minTrackingConfidence: d.minTrackingConfidence,
        });
      }
      if (kind === 'gesture') {
        return V.GestureRecognizer.createFromOptions(this.fileset, {
          baseOptions, runningMode: 'VIDEO', numHands: opts.num,
          minHandDetectionConfidence: d.minDetectionConfidence,
          minHandPresenceConfidence: d.minPresenceConfidence,
          minTrackingConfidence: d.minTrackingConfidence,
        });
      }
      throw new Error('알 수 없는 모델: ' + kind);
    };
    let delegate = forceCPU ? 'CPU' : 'GPU';
    let task;
    try {
      task = await make(delegate);
    } catch (err) {
      if (delegate === 'CPU') throw err;
      console.warn(`[detectors] ${kind}: GPU로 못 켜서 CPU로 바꿉니다.`, err);
      delegate = 'CPU';
      task = await make(delegate);
    }
    return { kind, task, delegate, opts: { ...opts }, key, lastTs: 0, errors: 0 };
  }

  #close(entry) {
    try { entry.task.close(); } catch { /* 이미 닫힘 */ }
  }

  /**
   * 이 모델을 쓰겠다고 알림. 필요하면 불러오고, 지금 실행할 모델로 정함.
   * @param {'pose'|'face'|'gesture'} kind
   * @param {{num?:number, segmentation?:boolean}} opts  num = 사람(얼굴, 손) 수
   */
  use(kind, opts = {}) {
    // 여러 번 빨리 불려도 순서대로 처리
    this.queue = this.queue.then(() => this.#use(kind, opts)).catch(err => {
      console.error('[detectors] 모델 준비 실패', err);
      this.onNotice?.('동작 인식을 준비하지 못했어요. 인터넷 연결이나 파일을 확인해 주세요.', 'error');
    });
    return this.queue;
  }

  async #use(kind, opts) {
    this.loading = true;
    try {
      await this.#loadVision();
      const want = {
        num: opts.num ?? 1,
        segmentation: !!opts.segmentation,
        quality: kind === 'pose' ? CONFIG.detect.quality : '-',
      };
      let e = this.entries.get(kind);
      // 정확도(lite/full)가 바뀌었으면 새로 만들어야 함
      if (e && e.key !== this.#modelKey(kind, want)) {
        this.#close(e);
        this.entries.delete(kind);
        e = null;
      }
      if (e) {
        // 사람 수나 실루엣 옵션만 바뀌었으면 옵션만 바꾸기
        const change = {};
        if (kind === 'face') {
          if (faceTaskNum(e.opts.num) !== faceTaskNum(want.num)) change.numFaces = faceTaskNum(want.num);
          e.slots = null; // 사람 수가 바뀌면 얼굴 찾기를 처음부터
        } else if (e.opts.num !== want.num) {
          change[kind === 'pose' ? 'numPoses' : 'numHands'] = want.num;
        }
        if (kind === 'pose' && e.opts.segmentation !== want.segmentation) {
          change.outputSegmentationMasks = want.segmentation;
        }
        if (Object.keys(change).length) {
          await e.task.setOptions(change);
          e.runs = 0;
        }
        Object.assign(e.opts, want);
      } else {
        e = await this.#create(kind, want);
        this.entries.set(kind, e);
      }
      // 몸 모델과 지금 모델만 남기고 나머지는 닫아서 메모리 아끼기
      for (const [k, other] of this.entries) {
        if (k !== 'pose' && k !== kind) {
          this.#close(other);
          this.entries.delete(k);
        }
      }
      this.activeKind = kind;
      this._slowSince = 0;
    } finally {
      this.loading = false;
    }
  }

  // 지금 쓰는 모델을 '정확도' 설정에 맞게 다시 만들기 (설정이 바뀌었을 때)
  refresh() {
    const e = this.active;
    if (e) this.use(e.kind, e.opts);
  }

  // ---------- 3) 인식 실행 ----------
  #input(video, forceWidth = 0) {
    const res = CONFIG.detect.resolution;
    const low = forceWidth || res === 'low' || (res === 'auto' && this.lowRes);
    if (!low) return video;
    const w = forceWidth || CONFIG.detect.lowResWidth;
    const h = Math.round(w * video.videoHeight / video.videoWidth);
    if (!this._small) this._small = document.createElement('canvas');
    const c = this._small;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.getContext('2d').drawImage(video, 0, 0, w, h);
    return c;
  }

  /**
   * 영상 한 장면을 인식해서 정리된 결과를 돌려줌. 준비가 안 됐으면 null.
   */
  detect(video, now) {
    const e = this.active;
    if (!e || this.loading || !video.videoWidth) return null;
    let ts = Math.round(now);
    if (ts <= e.lastTs) ts = e.lastTs + 1; // 시간은 항상 앞으로만 가야 함
    e.lastTs = ts;
    const t0 = performance.now();
    let raw, zoomed = null;
    try {
      if (e.kind === 'face' && CONFIG.detect.faceZoom) {
        zoomed = this.#faceZoom(e, video, ts);
      } else {
        // 실루엣(분할 마스크)을 쓸 때는 작은 그림으로 인식 (마스크를 읽어 오는 시간이 줄어요)
        const input = this.#input(video, e.opts.segmentation ? CONFIG.detect.maskInputWidth : 0);
        raw = e.kind === 'gesture' ? e.task.recognizeForVideo(input, ts) : e.task.detectForVideo(input, ts);
      }
    } catch (err) {
      e.errors++;
      console.error('[detectors] 인식 오류', err);
      // GPU에서 계속 오류가 나면 CPU로 다시 만들기
      if (e.errors >= 3 && e.delegate === 'GPU') this.#rebuildCPU(e);
      return null;
    }
    const ms = performance.now() - t0;
    // 모델을 막 켰을 때 처음 몇 번은 원래 느려서(준비 운동) 속도 측정에서 뺌
    this._count++;
    if (now - this._countT >= 1000) {
      this.fps = (this._count * 1000) / (now - this._countT);
      this._count = 0;
      this._countT = now;
    }
    e.runs = (e.runs || 0) + 1;
    if (e.runs > 15) this.#measure(ms, now);
    const aspect = video.videoWidth / video.videoHeight;
    if (zoomed) { zoomed.ms = ms; return zoomed; }
    return normalize(e.kind, raw, CONFIG.camera.mirror, aspect, ms);
  }

  // ---------------------------------------------------------
  //  얼굴 확대 인식
  //  얼굴 모델은 셀카 거리(2m 안쪽)용이라, 멀리 서면 화면 속 얼굴이 작아서 못 찾아요.
  //  그래서 영상에서 얼굴이 있을 만한 곳을 정사각형으로 잘라 크게 키운 뒤 인식해요.
  //  - 얼굴을 찾으면: 다음 장면은 그 얼굴 둘레만 잘라서 봐요(따라가기).
  //  - 얼굴을 놓치면: 여러 곳을 돌아가며 잘라 보면서 다시 찾아요.
  //  - 2인용은 화면 왼쪽 절반(1P), 오른쪽 절반(2P)을 따로 찾아요.
  // ---------------------------------------------------------
  #faceZoom(e, video, ts) {
    const vw = video.videoWidth, vh = video.videoHeight;
    const mirror = CONFIG.camera.mirror;
    const n = Math.max(1, e.opts.num);
    if (!e.slots || e.slots.length !== n) e.slots = Array.from({ length: n }, (_, i) => ({ i, box: null, miss: 0, search: 0 }));
    const C = 384;
    if (!this._crop) {
      this._crop = document.createElement('canvas');
      this._crop.width = this._crop.height = C;
    }
    const g = this._crop.getContext('2d');
    const out = { kind: 'face', ms: 0, aspect: vw / vh, pose: [], face: [], hands: [], masks: null, crops: [] };
    let t = ts;
    for (const slot of e.slots) {
      // 화면 기준 영역 → 원래 영상(좌우 반전 전) 기준 영역
      const sx0 = n === 2 ? slot.i * 0.5 : 0, sx1 = n === 2 ? sx0 + 0.5 : 1;
      const rx0 = mirror ? 1 - sx1 : sx0, rx1 = mirror ? 1 - sx0 : sx1;
      const crop = slot.box ? trackCrop(slot.box, vw, vh) : searchCrop(slot, rx0 * vw, rx1 * vw, vw, vh);
      // 잘라낸 곳을 정사각형 캔버스에 비율을 지켜 그리기
      const sc = Math.min(C / crop.w, C / crop.h);
      const ox = (C - crop.w * sc) / 2, oy = (C - crop.h * sc) / 2;
      g.fillStyle = '#000';
      g.fillRect(0, 0, C, C);
      g.drawImage(video, crop.x, crop.y, crop.w, crop.h, ox, oy, crop.w * sc, crop.h * sc);
      const raw = e.task.detectForVideo(this._crop, t);
      t += 1;
      let found = false;
      const pts = raw.faceLandmarks?.[0];
      if (pts) {
        const lmRaw = pts.map(p => ({ x: (crop.x + (p.x * C - ox) / sc) / vw, y: (crop.y + (p.y * C - oy) / sc) / vh, z: p.z }));
        const b = bbox(lmRaw);
        // 2인용: 얼굴 가운데가 내 영역 안에 있어야 내 얼굴
        if (b && b.cx >= rx0 - 0.02 && b.cx <= rx1 + 0.02) {
          found = true;
          const size = Math.max(b.w * vw, b.h * vh);
          const k = slot.box ? 0.6 : 1;
          slot.box = slot.box
            ? { cx: slot.box.cx + (b.cx * vw - slot.box.cx) * k, cy: slot.box.cy + (b.cy * vh - slot.box.cy) * k, size: slot.box.size + (size - slot.box.size) * 0.35 }
            : { cx: b.cx * vw, cy: b.cy * vh, size };
          slot.miss = 0;
          const lm = lmRaw.map(p => ({ x: mirror ? 1 - p.x : p.x, y: p.y, z: p.z }));
          const blend = {};
          for (const c of raw.faceBlendshapes?.[0]?.categories || []) blend[c.categoryName] = c.score;
          out.face.push({ lm, blend, box: bbox(lm) });
        }
      }
      if (!found && ++slot.miss > 2) slot.box = null;
      // 디버그용: 어디를 잘라 봤는지 (화면 기준)
      const vx0 = crop.x / vw, vx1 = (crop.x + crop.w) / vw;
      out.crops.push({ x0: mirror ? 1 - vx1 : vx0, x1: mirror ? 1 - vx0 : vx1, y0: crop.y / vh, y1: (crop.y + crop.h) / vh, found });
    }
    e.lastTs = t;
    return out;
  }

  async #rebuildCPU(e) {
    if (e.rebuilding) return;
    e.rebuilding = true;
    this.loading = true;
    try {
      this.#close(e);
      const fresh = await this.#create(e.kind, e.opts, true);
      this.entries.set(e.kind, fresh);
      this.onNotice?.('그래픽 가속이 안 돼서 CPU로 인식해요. 조금 느릴 수 있어요.');
    } finally {
      this.loading = false;
    }
  }

  // 속도를 재서 너무 느리면 자동으로 가볍게
  #measure(ms, now) {
    this.ms = this.ms ? this.ms * 0.9 + ms * 0.1 : ms;
    const d = CONFIG.detect;
    if (!d.autoDowngrade) return;
    if (this.ms > d.slowMs) {
      if (!this._slowSince) this._slowSince = now;
      if (now - this._slowSince > d.slowForSec * 1000) {
        this._slowSince = 0;
        this.ms = 0;
        if (this.activeKind === 'pose' && d.quality === 'full') {
          d.quality = 'lite'; // 이번 실행 동안만 (설정 화면 값은 그대로)
          this.refresh();
          this.onNotice?.('기기가 조금 느려서 "빠름" 모드로 바꿨어요.');
        } else if (d.resolution === 'auto' && !this.lowRes) {
          this.lowRes = true;
          this.onNotice?.('기기가 조금 느려서 인식 해상도를 낮췄어요.');
        }
      }
    } else {
      this._slowSince = 0;
    }
  }

  // 모두 닫기
  closeAll() {
    for (const e of this.entries.values()) this.#close(e);
    this.entries.clear();
    this.activeKind = null;
  }
}

// 실루엣 마스크 → 가로 MASK_W칸 격자 (값 0~255, 거울 모드면 좌우를 뒤집어 화면 기준으로)
export const MASK_W = 128;
function maskToGrid(m, mirror) {
  const src = m.getAsFloat32Array();
  const sw = m.width, sh = m.height;
  const gw = MASK_W, gh = Math.max(1, Math.round((MASK_W * sh) / sw));
  const data = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(sh - 1, Math.floor(((gy + 0.5) * sh) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const vx = mirror ? gw - 1 - gx : gx;
      const sx = Math.min(sw - 1, Math.floor(((vx + 0.5) * sw) / gw));
      data[gy * gw + gx] = Math.max(0, Math.min(255, src[sy * sw + sx] * 255));
    }
  }
  return { w: gw, h: gh, data };
}

// 얼굴 확대 인식을 쓰면 모델에는 얼굴 1개만 찾게 함
function faceTaskNum(num) {
  return CONFIG.detect.faceZoom ? 1 : num;
}
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

// 찾은 얼굴 둘레를 정사각형으로 (얼굴 크기의 faceZoomMargin배)
function trackCrop(box, vw, vh) {
  const s = clampN(box.size * CONFIG.detect.faceZoomMargin, vh * 0.22, Math.min(vw, vh));
  return { x: clampN(box.cx - s / 2, 0, vw - s), y: clampN(box.cy - s * 0.48, 0, vh - s), w: s, h: s };
}

// 얼굴을 놓쳤을 때 돌아가며 볼 곳: 영역 전체, 가운데 크게, 여러 곳 작게
function searchCrop(slot, x0, x1, vw, vh) {
  const rw = x1 - x0;
  const cands = [{ x: x0, y: 0, w: rw, h: vh }];
  const big = Math.min(rw, vh) * 0.75;
  cands.push({ x: x0 + (rw - big) / 2, y: clampN(vh * 0.4 - big / 2, 0, vh - big), w: big, h: big });
  const small = Math.min(rw, vh) * (rw > vh ? 0.5 : 0.55);
  const spots = rw > vh * 1.2 ? [0.2, 0.4, 0.6, 0.8] : [0.28, 0.72];
  for (const f of spots) {
    cands.push({ x: clampN(x0 + rw * f - small / 2, x0, x1 - small), y: clampN(vh * 0.36 - small / 2, 0, vh - small), w: small, h: small });
  }
  return cands[slot.search++ % cands.length];
}

// =============================================================
//  결과 정리: 모든 게임이 같은 모양으로 받게
// =============================================================
//  {
//    kind, ms, aspect,
//    pose:  [{ lm:[33개 {x,y,z,v}], box }],
//    face:  [{ lm:[478개 {x,y,z}], blend:{ jawOpen:0.3, ... }, box }],
//    hands: [{ lm:[21개], gesture:'Victory', score:0.9, handed:'Left', box }],
//    masks: (벽 통과용 실루엣, 4단계)
//  }
export function normalize(kind, raw, mirror, aspect, ms = 0) {
  const fx = mirror ? x => 1 - x : x => x;
  const out = { kind, ms, aspect, pose: [], face: [], hands: [], masks: null };
  if (kind === 'pose') {
    (raw.landmarks || []).forEach((pts, k) => {
      const lm = pts.map(p => ({ x: fx(p.x), y: p.y, z: p.z, v: p.visibility ?? 1 }));
      const pose = { lm, box: bbox(lm, 0.5) || bbox(lm) };
      // 몸 실루엣: 작은 격자(화면 기준, 0~255)로 바꿔 두고 원본은 바로 닫기
      const m = raw.segmentationMasks?.[k];
      if (m) {
        try { pose.mask = maskToGrid(m, mirror); } catch (err) { console.warn('[detectors] 실루엣 읽기 실패', err); }
      }
      out.pose.push(pose);
    });
    for (const m of raw.segmentationMasks || []) { try { m.close(); } catch { /* 이미 닫힘 */ } }
  } else if (kind === 'face') {
    (raw.faceLandmarks || []).forEach((pts, i) => {
      const lm = pts.map(p => ({ x: fx(p.x), y: p.y, z: p.z }));
      const blend = {};
      for (const c of raw.faceBlendshapes?.[i]?.categories || []) blend[c.categoryName] = c.score;
      out.face.push({ lm, blend, box: bbox(lm) });
    });
  } else if (kind === 'gesture') {
    (raw.landmarks || []).forEach((pts, i) => {
      const lm = pts.map(p => ({ x: fx(p.x), y: p.y, z: p.z }));
      const g = raw.gestures?.[i]?.[0];
      const h = raw.handedness?.[i]?.[0];
      out.hands.push({ lm, gesture: g?.categoryName || 'None', score: g?.score || 0, handed: h?.categoryName || '', box: bbox(lm) });
    });
  }
  return out;
}

// 몸(pose) 관절 번호 이름표 (게임 코드 읽기 쉽게)
export const P = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftPinky: 17, rightPinky: 18,
  leftIndex: 19, rightIndex: 20, leftThumb: 21, rightThumb: 22,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28, leftHeel: 29, rightHeel: 30, leftFoot: 31, rightFoot: 32,
};

// 몸 막대 인형을 그릴 때 이을 관절 쌍
export const POSE_BONES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [15, 19], [16, 20],
];
