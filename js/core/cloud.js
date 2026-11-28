// =============================================================
//  cloud.js — 학기 순위표 (Firebase): 선생님 구글 로그인, 기록 올리기, 순위 읽기, 줄 지우기
//  - 설정값(js/cloud-config.js)이 없거나 디버그 모드(?debug=1)면 꺼져서, 이 컴퓨터의 오늘 TOP 5만 써요.
//  - 로그인한 컴퓨터의 기록만 올려요. 인터넷이 끊기면 대기 목록에 두었다가 다시 연결되면 올려요.
//  - 올리는 것은 점수, 닉네임, 반, 날짜뿐이에요. 영상과 사진은 절대 올리지 않아요.
//  순위 계산은 board.js (순수 함수), 보안 규칙은 tools/firebase/firestore.rules.template
// =============================================================
import { FIREBASE_CONFIG } from '../cloud-config.js';
import { DEBUG } from './debug.js';
import { getPref, setPref } from './store.js';
import { semesterKey, mergeTop, renameInTop, removeFromTop, queueAdd, queueRename } from './board.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.3.0/';
const getQueue = () => getPref('cloudQueue', []);
const setQueue = q => setPref('cloudQueue', q);

let fb = null;                  // { au, fs, auth, db } (Firebase 모듈과 연결)
const listeners = new Set();
const recent = new Map();       // 올린 기록 id → { board, sem, higherIsBetter } (닉네임 바꾸기용)
const renameTimers = new Map();
let flushing = false, flushAgain = false;

function emit() {
  cloud.state.pending = getQueue().length;
  for (const fn of listeners) { try { fn(cloud.state); } catch (e) { console.warn('[cloud]', e); } }
}
const denied = e => e?.code === 'permission-denied' || /permission/i.test(e?.message || '');
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const topRef = (sem, board) => fb.fs.doc(fb.db, 'tops', `${sem}__${board}`);

// 대기 목록의 기록 하나 올리기: 기록 한 줄 + 기록판 상위 20개 문서 (트랜잭션)
async function upload(item) {
  const { fs, db } = fb;
  const { id, board, sem, score, higherIsBetter, text, label, nick, cls, at } = item;
  // at은 컴퓨터 시각(숫자): 다시 올려도 내용이 같아서 보안 규칙(바꿀 수 있는 칸 제한)에 안 걸려요
  await fs.setDoc(fs.doc(db, 'scores', id), { board, sem, score, higherIsBetter, text, label, nick, cls, at });
  await fs.runTransaction(db, async tx => {
    const ref = topRef(sem, board);
    const snap = await tx.get(ref);
    const cur = snap.exists() ? snap.data() : {};
    const hib = cur.higherIsBetter ?? higherIsBetter;
    tx.set(ref, { higherIsBetter: hib, list: mergeTop(cur.list || [], { id, score, text, label, nick, cls, at }, hib) });
  });
}

async function flush() {
  if (!cloud.ready()) return;
  if (flushing) { flushAgain = true; return; }
  flushing = true;
  try {
    for (const item of getQueue()) {
      try {
        await withTimeout(upload(item), 15000);
      } catch (e) {
        if (denied(e)) cloud.state.error = 'denied';
        console.warn('[cloud] 올리기 실패, 나중에 다시 해요', e?.code || e?.message);
        break;
      }
      const now = getQueue().find(q => q.id === item.id);
      setQueue(getQueue().filter(q => q.id !== item.id));
      // 올리는 사이에 닉네임을 바꿨으면 그것도 반영
      if (now && now.nick !== item.nick) scheduleRename(item.id, now.nick);
    }
  } finally {
    flushing = false;
    emit();
    if (flushAgain) { flushAgain = false; flush(); }
  }
}

function scheduleRename(id, nick) {
  clearTimeout(renameTimers.get(id));
  renameTimers.set(id, setTimeout(async () => {
    renameTimers.delete(id);
    const r = recent.get(id);
    if (!r || !cloud.ready()) return;
    const { fs, db } = fb;
    try {
      await fs.updateDoc(fs.doc(db, 'scores', id), { nick });
      await fs.runTransaction(db, async tx => {
        const ref = topRef(r.sem, r.board);
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const d = snap.data();
        tx.set(ref, { ...d, list: renameInTop(d.list || [], id, nick, d.higherIsBetter ?? r.higherIsBetter) });
      });
    } catch (e) { console.warn('[cloud] 닉네임 바꾸기 실패', e?.code || e?.message); }
  }, 1000));
}

export const cloud = {
  state: { enabled: false, user: null, pending: 0, error: '' },

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  /** 순위표를 쓸 수 있나 (설정값 있음 + 로그인함) */
  ready() { return this.state.enabled && !!this.state.user; },

  async init() {
    if (!FIREBASE_CONFIG || DEBUG || fb) return;
    try {
      const [app, au, fs] = await Promise.all([
        import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js'),
      ]);
      const a = app.initializeApp(FIREBASE_CONFIG);
      fb = { au, fs, auth: au.getAuth(a), db: fs.getFirestore(a) };
      this.state.enabled = true;
      au.onAuthStateChanged(fb.auth, u => {
        this.state.user = u ? { email: u.email || '' } : null;
        this.state.error = '';
        emit();
        if (u) flush();
      });
      window.addEventListener('online', () => flush());
      setInterval(() => { if (getQueue().length) flush(); }, 60000);
      emit();
    } catch (e) {
      console.warn('[cloud] 순위표를 불러오지 못했어요 (이 컴퓨터 기록만 써요)', e);
    }
  },

  /** 로그인 창(팝업) 열기. 버튼을 누를 때 불러야 팝업이 막히지 않아요.
   *  페이지를 통째로 넘기는 방식(리다이렉트)은 요즘 브라우저의 저장소 분리 때문에 github.io에서 실패해서 쓰지 않아요.
   *  돌려주는 값: 'ok' | 'closed'(사용자가 창을 닫음) | 'blocked'(팝업 막힘) */
  async signIn() {
    if (!fb) return 'closed';
    const p = new fb.au.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    try {
      await fb.au.signInWithPopup(fb.auth, p);
      return 'ok';
    } catch (e) {
      if (e?.code === 'auth/popup-blocked') return 'blocked';
      if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return 'closed';
      throw e;
    }
  },
  async signOut() { if (fb) await fb.au.signOut(fb.auth); },

  /** 지금 수업하는 반 ('2-3' 또는 '') */
  getClass() { return getPref('cloudClass', ''); },
  setClass(cls) { setPref('cloudClass', cls || ''); emit(); },

  /** 기록 올리기 (로그인 안 했으면 아무것도 안 해요) */
  submit(rec) {
    if (!this.ready()) return;
    const item = {
      id: rec.id, board: rec.board, score: rec.score, higherIsBetter: rec.higherIsBetter !== false,
      text: String(rec.text || '').slice(0, 40), label: String(rec.label || '').slice(0, 8),
      nick: String(rec.nick || '').trim().slice(0, 10), cls: this.getClass(), sem: semesterKey(), at: Date.now(),
    };
    recent.set(item.id, { board: item.board, sem: item.sem, higherIsBetter: item.higherIsBetter });
    setQueue(queueAdd(getQueue(), item));
    emit();
    flush();
  },

  /** 닉네임 바꾸기 (아직 못 올렸으면 대기 목록에서, 올렸으면 1초 뒤 순위표에도) */
  rename(id, nick) {
    nick = String(nick || '').trim().slice(0, 10);
    const q = getQueue();
    if (q.some(x => x.id === id)) { setQueue(queueRename(q, id, nick)); return; }
    if (recent.has(id) && this.ready()) scheduleRename(id, nick);
  },

  /** 이번 학기 순위 (못 읽으면 null). 아직 못 올린 이 컴퓨터 기록도 섞어서 보여 줘요 */
  async top(board, n = 5) {
    if (!this.ready()) return null;
    const sem = semesterKey();
    try {
      const snap = await withTimeout(fb.fs.getDoc(topRef(sem, board)), 5000);
      const d = snap.exists() ? snap.data() : {};
      const hib = d.higherIsBetter ?? true;
      let list = d.list || [];
      for (const q of getQueue()) if (q.board === board && q.sem === sem) list = mergeTop(list, q, q.higherIsBetter);
      if (this.state.error) { this.state.error = ''; emit(); }
      return { sem, higherIsBetter: hib, list: list.slice(0, n) };
    } catch (e) {
      if (denied(e)) { this.state.error = 'denied'; emit(); }
      return null;
    }
  },

  /** 순위표에서 한 줄 지우기 (장난 닉네임 등). 기록 원본은 숨김 표시만 */
  async remove(board, sem, id) {
    if (!this.ready()) return false;
    const { fs, db } = fb;
    try {
      await fs.runTransaction(db, async tx => {
        const ref = topRef(sem, board);
        const snap = await tx.get(ref);
        if (snap.exists()) tx.set(ref, { ...snap.data(), list: removeFromTop(snap.data().list || [], id) });
      });
      await fs.updateDoc(fs.doc(db, 'scores', id), { hidden: true }).catch(() => {});
      return true;
    } catch (e) {
      console.warn('[cloud] 지우기 실패', e?.code || e?.message);
      return false;
    }
  },
};
