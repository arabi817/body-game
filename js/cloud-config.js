// =============================================================
//  cloud-config.js — 학기 순위표(Firebase) 설정값
//  이 값은 비밀번호가 아니라 "어느 Firebase 프로젝트인지" 알려 주는 주소표예요. 공개돼도 괜찮아요.
//  실제 보호는 Firestore 보안 규칙(tools/firebase/firestore.rules.template)이 해요.
//  순위표를 끄려면 FIREBASE_CONFIG = null 로 바꿔요. (그러면 이 컴퓨터의 오늘 TOP 5만 써요)
// =============================================================
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAcW7-oUuskLCSIDBwBgsEtAfOGFrd-WOo',
  authDomain: 'bodygame-rank-rit1.firebaseapp.com',
  projectId: 'bodygame-rank-rit1',
  storageBucket: 'bodygame-rank-rit1.firebasestorage.app',
  messagingSenderId: '275274012941',
  appId: '1:275274012941:web:788601afa20e15b89d7844',
};
