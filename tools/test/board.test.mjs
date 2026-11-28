// 학기 순위표 계산 시험: node --test tools/test/board.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semesterKey, classLabel, mergeTop, renameInTop, removeFromTop, whoLabel } from '../../js/core/board.js';

let n = 0;
const E = (o) => ({ id: 'r' + ++n, score: 0, text: '', label: '', nick: '', cls: '2-3', at: n, ...o });

test('학기 키: 3~8월 1학기, 9~12월 2학기, 1~2월은 전해 2학기', () => {
  assert.equal(semesterKey(new Date(2026, 1, 28)), '2025-2');
  assert.equal(semesterKey(new Date(2026, 2, 1)), '2026-1');
  assert.equal(semesterKey(new Date(2026, 7, 31)), '2026-1');
  assert.equal(semesterKey(new Date(2026, 8, 1)), '2026-2');
  assert.equal(semesterKey(new Date(2027, 0, 5)), '2026-2');
});

test('반 이름 표시', () => {
  assert.equal(classLabel('2-3'), '2-3반');
  assert.equal(classLabel(''), '반 미정');
  assert.equal(classLabel(undefined), '반 미정');
});

test('같은 반 같은 닉네임은 최고 기록 하나만 (높을수록 좋음)', () => {
  let list = mergeTop([], E({ nick: '민지', score: 30 }), true);
  list = mergeTop(list, E({ nick: '민지', score: 41 }), true);
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 41);
  list = mergeTop(list, E({ nick: '민지', score: 20 }), true);
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 41);
});

test('같은 닉네임이라도 반이 다르면 다른 학생', () => {
  let list = mergeTop([], E({ nick: '민지', cls: '2-1', score: 10 }), true);
  list = mergeTop(list, E({ nick: '민지', cls: '2-3', score: 12 }), true);
  assert.equal(list.length, 2);
});

test('닉네임 앞뒤 공백은 빼고 비교', () => {
  let list = mergeTop([], E({ nick: ' 민지 ', score: 10 }), true);
  list = mergeTop(list, E({ nick: '민지', score: 12 }), true);
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 12);
});

test('닉네임이 없는 기록은 합치지 않음', () => {
  let list = mergeTop([], E({ nick: '', score: 10 }), true);
  list = mergeTop(list, E({ nick: '', score: 10 }), true);
  list = mergeTop(list, E({ nick: '', label: '2P', score: 9 }), true);
  assert.equal(list.length, 3);
});

test('같은 기록(id)을 두 번 올려도 한 줄', () => {
  const e = E({ nick: '지우', score: 33 });
  let list = mergeTop([], e, true);
  list = mergeTop(list, { ...e }, true);
  assert.equal(list.length, 1);
});

test('낮을수록 좋은 기록판: 오름차순, 같은 학생은 더 짧은 기록', () => {
  let list = mergeTop([], E({ nick: '하늘', score: 9.8 }), false);
  list = mergeTop(list, E({ nick: '하늘', score: 8.7 }), false);
  list = mergeTop(list, E({ nick: '바다', score: 9.1 }), false);
  assert.deepEqual(list.map(e => e.score), [8.7, 9.1]);
});

test('같은 점수는 먼저 세운 기록이 위', () => {
  let list = mergeTop([], E({ nick: 'a', score: 5, at: 200 }), true);
  list = mergeTop(list, E({ nick: 'b', score: 5, at: 100 }), true);
  assert.deepEqual(list.map(e => e.nick), ['b', 'a']);
});

test('20개까지만 남김', () => {
  let list = [];
  for (let i = 0; i < 25; i++) list = mergeTop(list, E({ nick: 'n' + i, score: i }), true);
  assert.equal(list.length, 20);
  assert.equal(list[0].score, 24);
  assert.equal(list[19].score, 5);
});

test('나중에 닉네임을 바꿔 같은 학생이 되면 더 좋은 기록 하나만', () => {
  const a = E({ nick: '', score: 45 });
  const b = E({ nick: '민지', score: 41 });
  let list = mergeTop(mergeTop([], a, true), b, true);
  assert.equal(list.length, 2);
  list = renameInTop(list, a.id, '민지', true);
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 45);
  assert.equal(list[0].nick, '민지');
});

test('한 줄 지우기', () => {
  const a = E({ nick: 'x', score: 1 });
  let list = mergeTop(mergeTop([], a, true), E({ nick: 'y', score: 2 }), true);
  list = removeFromTop(list, a.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].nick, 'y');
});

test('줄에 보일 이름', () => {
  assert.equal(whoLabel({ cls: '2-3', nick: '민지', label: '' }), '2-3반 민지');
  assert.equal(whoLabel({ cls: '2-3', nick: '', label: '2P' }), '2-3반 2P');
  assert.equal(whoLabel({ cls: '', nick: '', label: '' }), '반 미정 익명');
});

import { queueAdd, queueRename } from '../../js/core/board.js';

test('대기 목록: 같은 기록은 한 번만', () => {
  let q = queueAdd([], { id: 'a', nick: '' });
  q = queueAdd(q, { id: 'a', nick: '' });
  q = queueAdd(q, { id: 'b', nick: '' });
  assert.deepEqual(q.map(x => x.id), ['a', 'b']);
});

test('대기 목록: 못 올린 기록의 닉네임 바꾸기', () => {
  const q = queueRename([{ id: 'a', nick: '' }, { id: 'b', nick: 'x' }], 'a', ' 민지 ');
  assert.equal(q[0].nick, '민지');
  assert.equal(q[1].nick, 'x');
});
