# 학기 순위표 (여러 교실 기록 모으기) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 선생님이 구글로 로그인한 교실 컴퓨터들의 게임 기록을 Firebase(Firestore)에 모아, 결과 화면과 기록 창에 "이번 학기 전체 반 순위"를 보여 준다.

**Architecture:** 순위 계산(학기 키, 합치기, 같은 학생 하나만, 정렬, 자르기)은 Firebase와 상관없는 순수 모듈 `js/core/board.js`에 두고 Node로 시험한다. Firebase 연결(로그인, 대기 목록, 올리기, 읽기, 지우기)은 `js/core/cloud.js` 하나에 모으고, 설정값이 없거나 디버그 모드면 꺼져서 지금 동작(이 컴퓨터의 오늘 TOP 5)을 그대로 쓴다. 화면(결과, 설정, 카메라 준비, 기록 창)은 이 두 모듈만 부른다.

**Tech Stack:** 빌드 없는 ES 모듈, Firebase JS SDK 13.3.0 (gstatic ESM: firebase-app, firebase-auth, firebase-firestore), Firestore, Firebase Auth(Google), Node 내장 `node:test`, 저장소의 `tools/test/cdp.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-28-shared-leaderboard-design.md`

## Global Constraints

- 영상 녹화, 저장, 업로드 금지. MediaPipe 0.10.35 그대로. 빌드 도구 없음.
- 공개 저장소: 선생님 메일, 실명, 학교 이름을 커밋하지 않음. 보안 규칙 원본은 자리표시자(`TEACHER_EMAIL`)로만 커밋.
- Firebase JS SDK는 `https://www.gstatic.com/firebasejs/13.3.0/` 고정. 애널리틱스 모듈 안 씀.
- 학기 키: 3~8월 = `YYYY-1`, 9~12월 = `YYYY-2`, 1~2월 = `(YYYY-1)-2`.
- 반 값 형식 `학년-반` (예 `2-3`), 표시는 `2-3반`, 빈 값은 `반 미정`. 닉네임 최대 10자.
- 기록판마다 상위 20개 저장(`tops`), 화면에는 5개.
- 같은 학생 = 같은 반 + 같은 닉네임(앞뒤 공백 뺌). 닉네임이 빈 기록은 합치지 않음.
- 로그인 안 한 상태의 기록은 올리지 않음. 로그인한 채 끊긴 기록만 대기 목록 → 나중에 올림(같은 id 두 번 안 올라감). 디버그 모드(`?debug=1`)는 올리지 않음.
- 선생님 화면은 당토 디자인(`.ui`, `dt-*` 부품), 결과 화면은 예능 스타일. 화면 글 해요체, 가운데 점과 긴 대시 금지, 이모지 금지.

## Review Focus

1. 수업 중 인터넷이 끊겼다 돌아옴 → 기록이 한 번만 올라가야 함 (Task 2 `mergeTop` 같은 id 두 번 시험, Task 3 대기 목록 id 중복 시험).
2. 결과 화면에서 닉네임을 나중에 바꿔 같은 학생이 둘이 됨 → 더 좋은 기록 하나만 (Task 2 `renameInTop` 시험).
3. 학기 경계 (2월 28일, 3월 1일, 8월 31일, 9월 1일, 1월) → 올바른 학기 (Task 2 `semesterKey` 시험).
4. 시간이 짧을수록 좋은 기록판(`run.50m`) → 오름차순, 같은 학생은 더 짧은 기록 (Task 2 시험).
5. 로그인 안 함, 설정값 없음, 디버그 모드 → 게임과 결과 화면이 지금처럼 돌고 오류 없음 (Task 4, 5의 자동 시험).

---

### Task 1: Firebase 프로젝트와 보안 규칙 (Claude가 명령 도구로, 선생님은 구글 로그인 켜기만)

**Files:**
- Create: `tools/firebase/firestore.rules.template` (메일 자리 `TEACHER_EMAIL`)
- Create: `tools/firebase/README.md` (배포 방법 한 단락)
- Create: `js/cloud-config.js` (`export const FIREBASE_CONFIG = {...}`)
- `.gitignore`에 `tools/firebase/.deploy/` 추가 (실제 메일이 든 배포용 사본)

- [ ] **Step 1:** 규칙 원본 작성. 로그인 + `email_verified` + 메일이 허용 목록일 때만. `scores/{id}`: create(필드 `board, sem, score(number), higherIsBetter(bool), text(string), label(string), nick(string ≤10), cls(string ≤8), at`), update(`nick`, `hidden`만), read. `tops/{key}`: read, write. 그 밖은 모두 거부.
- [ ] **Step 2:** `firebase projects:create` (아이디 `bodygame-rank-` + 임의 4자, 표시 이름 "몸으로 게임하기 순위표"), `apps:create WEB`, `apps:sdkconfig`로 설정값 받아 `js/cloud-config.js`에 저장.
- [ ] **Step 3:** `firestore:databases:create "(default)" --location asia-northeast3`, `.deploy/`에 메일을 넣은 규칙 사본과 `firebase.json`을 만들어 `deploy --only firestore:rules`.
- [ ] **Step 4: 확인** `curl` 로 로그인 없이 `tops` 문서 REST 읽기 → `403 PERMISSION_DENIED` 이어야 함.
- [ ] **Step 5:** 선생님에게 콘솔 안내: Authentication → 시작하기 → Google 사용 설정(지원 메일) → 저장, 설정 → 승인된 도메인에 `arabi817.github.io` 추가.
- [ ] **Step 6: Commit** 규칙 원본, README, cloud-config.js, .gitignore.

### Task 2: 순위 계산 모듈 `js/core/board.js` (순수 함수)

**Files:**
- Create: `js/core/board.js` (브라우저, Firebase import 없음)
- Test: `tools/test/board.test.mjs` (`node --test tools/test/board.test.mjs`)

**Interfaces (Produces):**
- `semesterKey(date: Date): string`
- `classLabel(cls: string): string` → `'2-3반'` 또는 `'반 미정'`
- `type Entry = { id, score:number, text:string, label:string, nick:string, cls:string, at:number }`
- `mergeTop(list: Entry[], entry: Entry, higherIsBetter: boolean, max = 20): Entry[]` (같은 id면 교체, 같은 학생이면 더 좋은 것, 정렬: 좋은 순, 같으면 `at` 빠른 순)
- `renameInTop(list, id, nick, higherIsBetter, max = 20): Entry[]`
- `removeFromTop(list, id): Entry[]`
- `whoLabel(e: Entry): string` → `'2-3반 민지'`, 닉네임 없으면 `'2-3반 ' + (label || '익명')`

- [ ] **Step 1: 실패하는 시험 작성** (`node:test`, `assert/strict`)
  - `semesterKey(new Date(2026,1,28)) === '2025-2'`, `(2026,2,1) → '2026-1'`, `(2026,7,31) → '2026-1'`, `(2026,8,1) → '2026-2'`, `(2027,0,5) → '2026-2'`
  - `classLabel('2-3') === '2-3반'`, `classLabel('') === '반 미정'`
  - 높을수록 좋음: 민지(2-3) 30 다음 민지(2-3) 41 → 한 줄, 점수 41
  - 같은 닉네임 다른 반(2-1 민지, 2-3 민지) → 두 줄
  - `' 민지 '`와 `'민지'`는 같은 학생
  - 닉네임 빈 기록 둘(같은 반) → 두 줄
  - 같은 id 두 번 merge → 한 줄
  - 낮을수록 좋음(`higherIsBetter=false`): 9.8, 8.7 같은 학생 → 8.7 하나, 정렬 오름차순
  - 25개 넣으면 20개
  - `renameInTop`: 2-3 익명 45와 2-3 민지 41이 있을 때 첫 줄을 '민지'로 → 한 줄, 45
  - `removeFromTop`으로 지우면 길이 1 줄어듦
  - `whoLabel({cls:'2-3', nick:'', label:'2P'}) === '2-3반 2P'`
- [ ] **Step 2:** `node --test tools/test/board.test.mjs` → 모듈이 없어 FAIL
- [ ] **Step 3:** `js/core/board.js` 구현 (위 시그니처 그대로)
- [ ] **Step 4:** 같은 명령 → 모두 PASS
- [ ] **Step 5: Commit**

### Task 3: Firebase 연결 모듈 `js/core/cloud.js`

**Files:**
- Create: `js/core/cloud.js`
- Modify: `js/core/store.js` (대기 목록 읽기/쓰기 도우미 `getQueue()`, `setQueue(list)`; 키 `bodygame.cloudQueue.v1`)
- Test: `tools/test/cloud-queue.test.mjs` (대기 목록 순수 부분만: `queueAdd(list, item)`은 같은 id면 교체, `queueRename(list, id, nick)`)

**Interfaces:**
- Consumes: Task 2의 `semesterKey, mergeTop, renameInTop, removeFromTop`
- Produces (`export const cloud`):
  - `cloud.init(): Promise<void>` — `FIREBASE_CONFIG`가 없거나 `DEBUG`면 `enabled=false`로 끝. 있으면 SDK를 동적 import, `onAuthStateChanged`, `online` 이벤트에 `flush()`.
  - `cloud.state: { enabled:boolean, user: { email }|null, pending:number }`, `cloud.onChange(fn)`
  - `cloud.ready(): boolean` — enabled && user
  - `cloud.signIn()` (팝업, 막히면 리다이렉트), `cloud.signOut()`
  - `cloud.getClass(): string`, `cloud.setClass(cls)` (`getPref/setPref('cloudClass')`)
  - `cloud.submit(rec: { id, board, score, higherIsBetter, text, label, nick })` — `ready()`가 아니면 아무것도 안 함. `cls`, `sem`을 붙여 대기 목록에 넣고 `flush()`
  - `cloud.rename(id, nick)` — 대기 중이면 대기 항목만, 아니면 1초 디바운스 후 `scores` 업데이트 + `tops` 트랜잭션 `renameInTop`
  - `cloud.top(board, n = 5): Promise<{ list: Entry[], sem } | null>` — `ready()` 아니거나 실패면 `null`
  - `cloud.remove(board, sem, id)` — `tops`에서 빼고 `scores/{id}`에 `hidden: true`
  - 내부 `flush()`: 대기 항목마다 `scores/{id}` set + `tops/{sem}__{board}` 트랜잭션 `mergeTop`, 성공한 것만 대기 목록에서 뺌. 동시에 두 번 돌지 않게 잠금.
- [ ] **Step 1:** `queueAdd`, `queueRename` 실패하는 시험 작성 (같은 id 두 번 → 한 개, 이름 바꾸기 반영)
- [ ] **Step 2:** FAIL 확인 → 구현 → PASS 확인 (`node --test tools/test/cloud-queue.test.mjs`)
- [ ] **Step 3:** `cloud.js` 나머지 구현. `main.js` 시작 부분에서 `cloud.init()` 호출 (기다리지 않음).
- [ ] **Step 4: 확인** 저장소 자동 시험(서버 없이 file://, `BROWSER`에 `--allow-file-access-from-files` 붙인 크롬)으로 8개 게임 + 로그가 비어 있음. 디버그 모드라 `cloud.state.enabled === false`인지 `Runtime.evaluate`로 확인.
- [ ] **Step 5: Commit**

### Task 4: 결과 화면 "이번 학기 TOP 5"

**Files:**
- Modify: `js/core/ui.js` `showResult` (기록 저장 뒤 `cloud.submit`, 닉네임 입력 시 `cloud.rename`, 오른쪽 상자 그리기)
- Modify: `css/style.css` (반 표시 작은 글, 안내 글)

- [ ] **Step 1:** `cloud.ready()`면 상자 제목 "이번 학기 TOP 5", 작은 글 "전체 반". 먼저 이 컴퓨터 목록을 그리고, `cloud.top(board)`가 오면 바꿔 그림. 줄: `whoLabel(e)` + 점수(`e.text || fmt(e.score)`), 내 id는 `me` 강조. `null`이면 지금의 "오늘의 TOP 5"를 그대로.
- [ ] **Step 2:** 기록을 올린 뒤(제출 후 약 1.5초, 또는 flush 끝) 한 번 더 `cloud.top` 해서 내 줄이 보이게.
- [ ] **Step 3:** 닉네임 칸 아래 "실명 말고 별명을 써요" (`cloud.ready()`일 때만).
- [ ] **Step 4: 확인** 자동 시험(디버그 → 클라우드 꺼짐)에서 결과 화면이 지금과 같고 오류 없음. 화면 캡처로 확인.
- [ ] **Step 5: Commit**

### Task 5: 설정 창, 카메라 준비 패널, 기록 창

**Files:**
- Modify: `js/main.js` (`buildSettings`에 "순위표 함께 모으기" 묶음, 카메라 패널의 반 표시, `buildRecords` 탭과 줄 지우기)
- Modify: `index.html` (카메라 패널에 `<div id="cam-class">`, 기록 창 제목 "기록")
- Modify: `css/style.css` (당토 토큰만 사용)

- [ ] **Step 1: 설정 묶음** (`cloud.state.enabled`일 때만): 로그인 전 "구글 계정으로 로그인" 버튼(채운 주색 버튼은 이 묶음에서 하나), 로그인 후 "○○ 로그인됨", 로그아웃 버튼, 안내 "지메일이 열려 있지 않게 브라우저에서 구글 로그아웃을 해 두세요. 게임 로그인은 그대로 남아요" + "구글 로그아웃 열기"(새 창 `https://accounts.google.com/Logout`). 반 고르기: 학년(1~3) 반(1~15) 선택 상자 두 개 + "반 미정". 대기 중인 기록 수.
- [ ] **Step 2: 카메라 준비 패널** (`cloud.ready()`일 때만): "지금 반" 줄과 학년, 반 선택 상자 (설정과 같은 값을 공유, `cloud.onChange`로 서로 갱신).
- [ ] **Step 3: 기록 창**: 탭 "이번 학기 (전체 반)", "오늘 (이 컴퓨터)". 학기 탭은 `cloud.top(board, 20)`, 줄마다 `whoLabel` + 점수 + "지우기"(확인 `askInline`, 확인 문구 "'2-3반 민지' 기록을 순위표에서 지울까요?", 버튼 "기록 지우기") → `cloud.remove`. 로그인 안 했으면 학기 탭 대신 "로그인하면 전체 반 순위가 보여요".
- [ ] **Step 4: 확인** 당토 점검 스크립트(`node ~/.claude/skills/dangto-design/scripts/check.mjs`)로 설정 창 HTML 스냅숏 점검, 자동 시험 로그 비어 있음.
- [ ] **Step 5: Commit**

### Task 6: 안내서, 인수인계, 배포, 실제 확인

**Files:**
- Create: `FIREBASE_설정안내.md` (다른 선생님이 새로 만들 때: 프로젝트, Google 로그인, 승인된 도메인, Firestore, 규칙 원본에 메일 넣기, 설정값을 `js/cloud-config.js`에, 구글 로그아웃 요령)
- Modify: `인수인계.md` (진행 상황, 결정과 이유, 시험 방법), `CLAUDE.md` (어디를 고치나에 `board.js`, `cloud.js`)

- [ ] **Step 1:** 문서 작성, 커밋, 푸시, Pages 배포 확인(`gh api .../pages/builds/latest`).
- [ ] **Step 2: 실제 확인 (선생님과 함께)** 사이트에서 설정 → 로그인 → 반 고르기 → 게임 한 판 → 결과 화면에 "이번 학기 TOP 5"와 내 줄. 브라우저 구글 로그아웃 뒤 새로 고쳐도 게임 로그인 유지. 다른 브라우저(로그인 안 함)에서는 오늘 TOP 5 그대로.
- [ ] **Step 3:** 문제 있으면 고치고 다시 확인.
