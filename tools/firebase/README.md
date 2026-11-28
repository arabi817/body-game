# 학기 순위표 Firebase 규칙

- 원본: `firestore.rules.template` (선생님 메일 자리 `TEACHER_EMAIL`)
- 배포: `.deploy/` 폴더에 메일을 넣은 사본(`firestore.rules`)과 `firebase.json`을 두고, 그 폴더에서
  `firebase deploy --only firestore:rules --project <프로젝트 아이디>`
- `.deploy/`는 실제 메일이 들어 있어서 GitHub에 올리지 않아요 (`.gitignore`).
- 처음부터 새로 만드는 방법은 저장소 맨 위의 `FIREBASE_설정안내.md`.
