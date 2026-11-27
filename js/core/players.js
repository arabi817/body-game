// =============================================================
//  players.js — 인식된 사람을 1P / 2P에 배정
// -------------------------------------------------------------
//  2인용: 화면을 세로로 반 나눠서
//    화면 왼쪽에 있는 사람 = 1P(빨강), 오른쪽에 있는 사람 = 2P(파랑)
//  1인용: 화면 가운데에 가장 가까운 사람 한 명
// =============================================================
import { CONFIG } from '../config.js';
import { P } from './detectors.js';

function makePlayer(id, mode) {
  return {
    id,
    label: `${id + 1}P`,
    color: CONFIG.players.colors[id],
    side: mode === 1 ? 'all' : id === 0 ? 'left' : 'right',
    present: false,    // 지금 보이는지 (잠깐 안 보이는 건 봐줌)
    seen: false,       // 이번 장면에서 실제로 찾았는지
    missingFor: 99,    // 안 보인 지 몇 초
    seenFor: 0,        // 보인 지 몇 초
    pose: null,        // 몸 관절 (pose 모델일 때)
    face: null,        // 얼굴 (face 모델일 때)
    hands: [],         // 손 (gesture 모델일 때, 최대 2개)
  };
}

// 사람(또는 얼굴·손)이 화면에서 어디쯤 있는지 (x 좌표)
function centerX(kind, det) {
  if (kind === 'pose') {
    const lm = det.lm;
    const pts = [lm[P.leftShoulder], lm[P.rightShoulder], lm[P.leftHip], lm[P.rightHip]].filter(p => p.v > 0.3);
    if (pts.length) return pts.reduce((s, p) => s + p.x, 0) / pts.length;
  }
  return det.box ? det.box.cx : 0.5;
}

export class PlayerTracker {
  constructor() {
    this.reset(1, 'pose');
  }

  /** @param {1|2} mode  @param {'pose'|'face'|'gesture'} kind */
  reset(mode, kind) {
    this.mode = mode;
    this.kind = kind;
    this.list = [makePlayer(0, mode)];
    if (mode === 2) this.list.push(makePlayer(1, mode));
    this.crowded = null; // 두 사람이 한쪽에 몰려 있으면 'left' / 'right'
  }

  update(results, dt) {
    const kind = this.kind;
    const dets = !results ? [] : kind === 'pose' ? results.pose : kind === 'face' ? results.face : results.hands;
    const withX = dets.map(d => ({ d, x: centerX(kind, d) }));
    const assigned = this.list.map(() => []);

    if (this.mode === 1) {
      // 가운데에 가장 가까운 사람 (손은 두 개까지)
      withX.sort((a, b) => Math.abs(a.x - 0.5) - Math.abs(b.x - 0.5));
      assigned[0] = withX.slice(0, kind === 'gesture' ? 2 : 1);
      this.crowded = null;
    } else {
      const left = withX.filter(o => o.x < 0.5).sort((a, b) => Math.abs(a.x - 0.25) - Math.abs(b.x - 0.25));
      const right = withX.filter(o => o.x >= 0.5).sort((a, b) => Math.abs(a.x - 0.75) - Math.abs(b.x - 0.75));
      const per = kind === 'gesture' ? 2 : 1;
      assigned[0] = left.slice(0, per);
      assigned[1] = right.slice(0, per);
      const many = kind === 'gesture' ? 3 : 2;
      this.crowded = left.length >= many && !right.length ? 'left' : right.length >= many && !left.length ? 'right' : null;
    }

    this.list.forEach((p, i) => {
      const got = assigned[i].map(o => o.d);
      p.seen = got.length > 0;
      p.pose = kind === 'pose' ? got[0] || null : null;
      p.face = kind === 'face' ? got[0] || null : null;
      p.hands = kind === 'gesture' ? got : [];
      if (p.seen) {
        p.missingFor = 0;
        p.seenFor += dt;
      } else {
        p.missingFor += dt;
        p.seenFor = 0;
      }
      // 잠깐 놓친 건 봐주기
      if (p.seen && p.seenFor >= CONFIG.players.resumeHoldSec) p.present = true;
      if (!p.seen && p.missingFor > CONFIG.players.missingGraceSec) p.present = false;
    });
  }

  // 모두 보이는지, 아니면 어떤 안내를 띄울지
  status() {
    const missing = this.list.filter(p => !p.present);
    if (!missing.length) return { ok: true };
    const what = this.kind === 'face' ? '얼굴이 카메라에 보이게' : this.kind === 'gesture' ? '손이 카메라에 보이게' : '몸 전체가 카메라에 보이게';
    if (this.mode === 1) {
      return { ok: false, title: '화면에 안 보여요!', sub: `${what} 카메라 앞에 서 주세요` };
    }
    if (missing.length === 2) return { ok: false, title: '두 사람 모두 안 보여요!', sub: `${what} 서 주세요` };
    const who = missing[0];
    let sub = who.id === 0 ? '1P는 화면 왼쪽에 서 주세요' : '2P는 화면 오른쪽에 서 주세요';
    if (this.crowded) sub = `두 사람이 한쪽에 몰려 있어요. ${sub}`;
    return { ok: false, title: `${who.label}가 안 보여요!`, sub, who: who.id };
  }
}
