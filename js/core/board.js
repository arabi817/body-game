// =============================================================
//  board.js — 학기 순위표 계산 (Firebase, 화면과 상관없는 순수 함수)
//  학기 나누기, 반 이름 표시, 순위 합치기(같은 학생은 최고 기록 하나), 정렬, 자르기
//  시험: node --test tools/test/board.test.mjs
// =============================================================

export const TOP_MAX = 20; // 기록판 문서 하나에 남기는 줄 수 (화면은 5줄)

/** 학기 키: 3~8월 = 'YYYY-1', 9~12월 = 'YYYY-2', 1~2월 = 전해 2학기 */
export function semesterKey(date = new Date()) {
  const y = date.getFullYear(), m = date.getMonth() + 1;
  if (m >= 3 && m <= 8) return `${y}-1`;
  return m >= 9 ? `${y}-2` : `${y - 1}-2`;
}

/** '2-3' → '2-3반', 빈 값 → '반 미정' */
export function classLabel(cls) {
  return cls ? `${cls}반` : '반 미정';
}

/** 줄에 보일 이름: '2-3반 민지', 닉네임이 없으면 '2-3반 2P' 또는 '2-3반 익명' */
export function whoLabel(e) {
  return `${classLabel(e.cls)} ${(e.nick || '').trim() || e.label || '익명'}`;
}

// 같은 학생 = 같은 반 + 같은 닉네임 (닉네임이 비면 합치지 않음)
const studentKey = e => {
  const nick = (e.nick || '').trim();
  return nick ? `${e.cls || ''}|${nick}` : null;
};
const better = (a, b, higher) => (higher ? a.score > b.score : a.score < b.score) || (a.score === b.score && a.at < b.at);

/** 같은 학생은 더 좋은 기록 하나만 남기고, 좋은 순(같으면 먼저 세운 순)으로 max개 */
function tidy(list, higher, max) {
  const best = new Map();
  const rest = [];
  for (const e of list) {
    const k = studentKey(e);
    if (!k) { rest.push(e); continue; }
    const cur = best.get(k);
    if (!cur || better(e, cur, higher)) best.set(k, e);
  }
  return [...best.values(), ...rest]
    .sort((a, b) => (better(a, b, higher) ? -1 : better(b, a, higher) ? 1 : 0))
    .slice(0, max);
}

/** 새 기록 합치기 (같은 id면 바꿔 끼움) */
export function mergeTop(list, entry, higherIsBetter, max = TOP_MAX) {
  return tidy([...list.filter(e => e.id !== entry.id), { ...entry, nick: (entry.nick || '').trim() }], higherIsBetter, max);
}

/** 닉네임 바꾸기 (바꾼 뒤 같은 학생이 둘이면 하나만) */
export function renameInTop(list, id, nick, higherIsBetter, max = TOP_MAX) {
  return tidy(list.map(e => (e.id === id ? { ...e, nick: (nick || '').trim().slice(0, 10) } : e)), higherIsBetter, max);
}

/** 한 줄 지우기 */
export function removeFromTop(list, id) {
  return list.filter(e => e.id !== id);
}

// ---------- 올릴 기록 대기 목록 (인터넷이 끊겼을 때) ----------
/** 대기 목록에 넣기 (같은 id면 바꿔 끼워서 두 번 올라가지 않게) */
export function queueAdd(queue, item) {
  return [...queue.filter(q => q.id !== item.id), item];
}
/** 아직 못 올린 기록의 닉네임 바꾸기 */
export function queueRename(queue, id, nick) {
  return queue.map(q => (q.id === id ? { ...q, nick: (nick || '').trim().slice(0, 10) } : q));
}
