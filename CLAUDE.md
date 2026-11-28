# 들썩들썩 챌린지 (옛 이름 몸으로 게임하기): Claude 작업 안내

먼저 **`인수인계.md`**를 읽어요. 진행 상황, 결정과 그 이유, 시험 방법, 다음 할 일이 모두 있어요.

## 사용자와 일하는 방식
- 사용자는 코딩을 하지 않는 선생님이에요. 쉬운 한국어 해요체로, 무엇이 바뀌었고 어떻게 확인하는지 위주로 알려 줘요.
- 단계별로 하고, 끝나면 확인 방법을 알려 준 뒤 확인을 받아요. 기획을 크게 바꾸거나 애매하면 먼저 물어봐요.
- 결과물은 AI가 만든 티가 나지 않게, 허술하지 않게.

## 꼭 지킬 것
- 영상 녹화, 저장, 업로드 기능을 만들지 않아요. 영상은 이 컴퓨터 안에서만 처리.
- MediaPipe tasks-vision은 0.10.35 그대로 (1.x는 사용 통계를 보내요).
- 기존 게임, 캐릭터의 그림, 이름, 효과음을 쓰지 않아요.
- 공개 저장소라 개인 이름, 메일, 학교, 학생 정보를 커밋하지 않아요. 커밋 메일은 GitHub 가림 메일.

## 어디를 고치나
- 판정 수치와 설정 화면 항목: `js/config.js`
- 새 게임: `js/games/새게임.js`(init/start/update/render/end) + `js/games/index.js` 등록
- 그림 바꾸기 자리: `js/core/sprites.js`의 `SLOTS` (추가하면 `img/README.md`도 다시 만들기)
- 학기 순위표: 계산은 `js/core/board.js`(시험 `node --test tools/test/board.test.mjs`), Firebase 연결은 `js/core/cloud.js`, 설정값 `js/cloud-config.js`, 보안 규칙 원본 `tools/firebase/firestore.rules.template`. 선생님 메일은 저장소에 넣지 않아요.
- 선생님 화면은 당토 디자인(`.ui`, `css/tokens.css`, `css/controls.css`), 게임 화면은 `var(--u)` 단위의 예능 스타일. 화면 글에 가운데 점과 긴 대시를 쓰지 않아요.

## 시험
```sh
node tools/serve.mjs 8000                                   # http://localhost:8000/?debug=1
node tools/test/cdp.mjs tools/test/smoke.json /tmp/smoke-out  # 8개 게임 자동 시험 (화면 없는 크롬)
```
사이트(<https://arabi817.github.io/body-game/>) 반영은 커밋 + 푸시예요. 사용자가 원할 때 해요.
