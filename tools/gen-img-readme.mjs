// =============================================================
//  img/README.md(그림 이름표) 다시 만들기
//  js/core/sprites.js 의 SLOTS 목록이 원본이에요. SLOTS를 고친 뒤 실행해요.
//  사용: node tools/gen-img-readme.mjs
// =============================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// sprites.js는 다른 파일을 불러오지 않아서 이렇게 바로 읽어 쓸 수 있어요
const src = readFileSync(root + 'js/core/sprites.js', 'utf8');
const { SLOTS, GAME_NAMES } = await import('data:text/javascript,' + encodeURIComponent(src));

const KIND = { card: '메뉴 카드', howto: '게임 방법', variant: '방식 카드', bg: '배경', sprite: '게임 속 그림' };
const order = ['run', 'face', 'fruit', 'rps', 'flappy', 'wall', 'dance', 'box'];
let md = `# 그림 바꾸기 (img 폴더)

이 폴더에 아래 이름의 **PNG 파일**을 넣으면, 게임에서 코드로 그린 그림 대신 그 그림이 나와요.
파일이 없는 그림은 지금 그림이 그대로 나와요. 하나씩 골라서 바꿀 수 있어요.

- 이름은 표에 적힌 그대로 (영어 소문자, 빼기표). 끝은 \`.png\`
- '투명'이라고 적힌 그림은 배경을 지운 PNG로 만들어요. 배경(16:9)은 화면을 꽉 채워요.
- 그림은 상자 크기에 맞춰 늘리거나 줄여서 써요. 가운데에 꽉 차게 그리면 좋아요.
- GPT에 부탁하는 문장은 \`PROMPTS.md\`에 있어요.
- 다 넣은 뒤 게임 주소의 \`art-check.html\`(그림 바꾸기 페이지)에서 '내 그림'으로 바뀌었는지 확인해요.
- 기존 게임이나 유명 캐릭터를 따라 그린 그림은 쓰지 않아요.

(이 표는 \`node tools/gen-img-readme.mjs\`로 만들어요. 직접 고치지 말고 \`js/core/sprites.js\`의 SLOTS를 고쳐요.)

`;
for (const g of order) {
  const list = SLOTS.filter(s => s.game === g);
  md += `## ${GAME_NAMES[g]}\n\n| 파일 이름 | 무엇 | 종류 | 권장 크기 | 배경 | 참고 |\n|---|---|---|---|---|---|\n`;
  for (const s of list) md += `| \`${s.name}.png\` | ${s.label.replace(/^[^:]+: /, '')} | ${KIND[s.kind]} | ${s.size[0]}×${s.size[1]} | ${s.clear ? '투명' : '채우기'} | ${s.note || ''} |\n`;
  md += '\n';
}
writeFileSync(root + 'img/README.md', md);
console.log(`img/README.md 를 만들었어요 (그림 ${SLOTS.length}가지)`);
