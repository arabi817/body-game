// =============================================================
//  store.js — 설정값과 기록을 이 컴퓨터 브라우저(localStorage)에 저장
//  (카메라 영상은 절대 저장하지 않습니다. 숫자와 닉네임만 저장해요.)
// =============================================================
import { CONFIG } from '../config.js';

const KEY_SETTINGS = 'bodygame.settings.v1';
const KEY_RECORDS = 'bodygame.records.v1';

// config.js에 적힌 처음 값을 따로 복사해 둠 ("기본값으로" 버튼용)
const DEFAULTS = structuredClone(CONFIG);

// 브라우저 저장소는 막혀 있을 수도 있어서(사생활 보호 모드 등) 항상 try로 감쌈
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장이 안 되어도 게임은 계속 */
  }
}

// 'games.flappy.jawOpenThreshold' 같은 경로로 값 읽기/쓰기
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}

// ---------- 설정 ----------
let overrides = readJSON(KEY_SETTINGS, {});

// 저장된 설정을 CONFIG에 덮어쓰기 (시작할 때 한 번)
export function applySavedSettings() {
  for (const [path, value] of Object.entries(overrides)) {
    if (getPath(DEFAULTS, path) !== undefined) setPath(CONFIG, path, value);
  }
}

export function setSetting(path, value) {
  setPath(CONFIG, path, value);
  if (value === getPath(DEFAULTS, path)) delete overrides[path];
  else overrides[path] = value;
  writeJSON(KEY_SETTINGS, overrides);
}

export function getDefault(path) {
  return getPath(DEFAULTS, path);
}

export function resetSettings(prefix = '') {
  for (const path of Object.keys(overrides)) {
    if (path.startsWith(prefix)) {
      setPath(CONFIG, path, getPath(DEFAULTS, path));
      delete overrides[path];
    }
  }
  writeJSON(KEY_SETTINGS, overrides);
}

// 카메라 장치 선택처럼 config.js에 없는 값
export function getPref(name, fallback) {
  return readJSON('bodygame.pref.' + name, fallback);
}
export function setPref(name, value) {
  writeJSON('bodygame.pref.' + name, value);
}

// ---------- 기록 (오늘의 TOP 5) ----------
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let records = readJSON(KEY_RECORDS, []);

/**
 * 기록 추가. 돌려주는 id로 나중에 닉네임을 바꿀 수 있음.
 * @param {string} game  게임 id
 * @param {number} score 점수 (higherIsBetter=false면 작을수록 좋은 기록, 예: 달리기 시간)
 */
export function addRecord(game, score, { nick = '', higherIsBetter = true, label = '', text = '' } = {}) {
  const rec = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    game, score, nick, label, higherIsBetter, text,
    day: todayKey(),
    at: Date.now(),
  };
  records.push(rec);
  // 너무 쌓이지 않게 오늘이 아닌 기록은 게임마다 최근 50개만 남김
  if (records.length > 600) records = records.filter(r => r.day === todayKey()).slice(-300);
  writeJSON(KEY_RECORDS, records);
  return rec.id;
}

export function renameRecord(id, nick) {
  const r = records.find(x => x.id === id);
  if (!r) return;
  r.nick = nick.slice(0, 10);
  writeJSON(KEY_RECORDS, records);
}

export function topRecords(game, n = 5) {
  const list = records.filter(r => r.game === game && r.day === todayKey());
  const better = list[0]?.higherIsBetter ?? true;
  list.sort((a, b) => (better ? b.score - a.score : a.score - b.score) || a.at - b.at);
  return list.slice(0, n);
}

// 저장된 기록 개수 (game을 주면 그 게임만)
export function countRecords(game = null) {
  return game ? records.filter(r => r.game === game || r.game.startsWith(game + '.')).length : records.length;
}

export function clearRecords(game = null) {
  records = game ? records.filter(r => r.game !== game) : [];
  writeJSON(KEY_RECORDS, records);
}
