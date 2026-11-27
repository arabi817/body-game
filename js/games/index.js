// =============================================================
//  games/index.js — 게임 목록
// -------------------------------------------------------------
//  새 게임을 추가하려면:
//   1) games 폴더에 파일을 만들고 init / start / update / render / end 를 가진 class를 export default
//   2) 아래 목록에 한 줄 추가 (ready: true, load: () => import('./파일.js'))
//
//  자주 쓰는 항목
//   howto      게임 방법 안내 (variants가 있으면 방식마다 따로)
//   variants   1인용 방식 고르기 (AI 가위바위보처럼 여러 방식이 있을 때)
//   boards     오늘의 TOP 5 기록판 { key, title }
//   waitPresence: false   시작 전에 사람이 다 보일 때까지 기다리지 않음
//   pauseWhenMissing: false  게임 중 안 보여도 멈추지 않음 (손을 내렸다 올리는 게임)
//   ownLandmarks: true    게임이 직접 카메라 칸을 그려서, 관절 점도 게임이 그림
//   noCountdown: true     3, 2, 1 카운트다운 대신 게임이 직접 출발 신호를 냄 (달리기)
// =============================================================

import { CONFIG } from '../config.js';

export const GAMES = [
  {
    id: 'run', no: 1, title: '제자리 50m 달리기', desc: '팔을 빨리 흔들수록 빨리 달려요',
    parts: ['body'], model: 'pose', color: '#FF8A00', stage: 3, ready: true, safety: true, distance: '2~3m',
    ownLandmarks: true, noCountdown: true,
    howto: [
      '<b>"탕!"</b> 소리가 나면 제자리에서 <b>팔을 힘차게</b> 흔들어요',
      '팔을 <b>빨리, 크게</b> 흔들수록 빨리 달려요',
      '발은 제자리에! 뛰어다니지 않아요',
    ],
    howto1: '내 최고 기록 고스트와 함께 달려요. 50m 기록에 도전!',
    howto2: '위 레인이 1P, 아래 레인이 2P. 결승선에서 사진 판정!',
    boards: [{ key: 'run.50m', title: '50m 달리기' }],
    load: () => import('./run.js'),
  },
  {
    id: 'face', no: 2, title: '표정 따라하기', desc: '화면에 나온 표정을 똑같이 지어요',
    parts: ['face'], model: 'face', color: '#FF3D8B', stage: 2, ready: true, distance: '1~2m', ownLandmarks: true,
    howto: [
      '화면에 나온 표정을 <b>똑같이</b> 지어요',
      '막대가 선을 넘은 채로 <b>0.5초 버티면</b> 성공!',
      '윙크는 <b>내 왼쪽 눈, 내 오른쪽 눈</b> 기준이에요',
    ],
    howto1: '60초 동안 몇 개 성공할까요? 성공할수록 빨라져요.',
    howto2: '같은 표정이 나오면 먼저 성공한 사람이 1점! 10라운드',
    boards: [{ key: 'face', title: '표정 따라하기, 1인' }, { key: 'face.duel', title: '표정 따라하기, 2인' }],
    load: () => import('./face.js'),
  },
  {
    id: 'fruit', no: 3, title: '과일 베기', desc: '손을 휘둘러 과일을 반으로! 폭탄은 조심',
    parts: ['body'], model: 'pose', color: '#1FCB7B', stage: 3, ready: true, safety: true, distance: '2~3m',
    ownLandmarks: true,
    howto: [
      '손을 <b>빠르게 휘둘러</b> 날아오는 과일을 베어요',
      '양손 모두 써요. <b>여러 개를 한 번에</b> 베면 콤보!',
      '<b>폭탄</b>은 피해요',
    ],
    howto1: '목숨 3개! 폭탄을 베면 하나씩 줄어요.',
    howto2: '왼쪽 1P, 오른쪽 2P. 내 쪽 과일만 베요. 가운데 황금 과일은 먼저 벤 사람 것!',
    boards: [{ key: 'fruit', title: '과일 베기, 1인' }, { key: 'fruit.duel', title: '과일 베기, 2인' }],
    load: () => import('./fruit.js'),
  },
  {
    id: 'rps', no: 4, title: 'AI 가위바위보', desc: '로봇과 가위바위보 한판 승부',
    parts: ['hand'], model: 'gesture', color: '#2EC4FF', stage: 2, ready: true, distance: '약 1m',
    waitPresence: false, pauseWhenMissing: false, ownLandmarks: true,
    howto: [
      '<b>"가위! 바위! 보!"</b> 소리에 맞춰 손을 내요',
      '<b>"보!"</b>에 맞춰 내야 해요. 늦게 내면 반칙!',
      '가위는 <b>브이(V)</b>나 <b>엄지와 검지</b> 모두 괜찮아요',
    ],
    howto2: '왼쪽이 1P, 오른쪽이 2P. 로봇이 심판이에요. 3판 먼저 이기면 승리!',
    variants: [
      { id: 'versus', title: 'AI와 대결', desc: '5판 3선승, 로봇을 이겨라', howto: '로봇보다 3판 먼저 이기면 승리!' },
      { id: 'streak', title: '연승 챌린지', desc: '지면 끝, 몇 번 연속 이길까', howto: '비기면 다시, 지면 끝나요. 몇 연승까지 갈까요?' },
      { id: 'lose', title: 'AI한테 져라', desc: '로봇이 먼저 내면 지는 손을', howto: [
        '로봇이 <b>먼저</b> 손을 내요',
        '<b>1초 안에</b> 로봇에게 <b>지는 손</b>을 내요',
        '로봇이 바위면 가위! 미리 들고 있던 손은 안 쳐줘요',
      ], howtoSub: '10라운드 중 몇 번 잘 질 수 있을까요?' },
      { id: 'mjp', title: '묵찌빠', desc: '같은 손이 나오면 공격한 쪽 승리', howto: [
        '먼저 <b>가위바위보</b>로 공격을 정해요',
        '<b>"묵! 찌! 빠!"</b>에 맞춰 손을 내요',
        '같은 손이면 <b>공격한 쪽 승리</b>, 다르면 이긴 쪽이 공격해요',
      ], howtoSub: '2판 먼저 이기면 승리!' },
    ],
    boards: [
      { key: 'rps.versus', title: '가위바위보, AI와 대결' },
      { key: 'rps.streak', title: '가위바위보, 연승 챌린지' },
      { key: 'rps.lose', title: '가위바위보, AI한테 져라' },
      { key: 'rps.mjp', title: '가위바위보, 묵찌빠' },
      { key: 'rps.duel', title: '가위바위보, 2인 대결' },
    ],
    load: () => import('./rps.js'),
  },
  {
    id: 'flappy', no: 5, title: '입 벌려 날아라', desc: '입을 벌리면 새가 날아올라요',
    parts: ['face'], model: 'face', color: '#FFD400', stage: 1, ready: true, distance: '1~2m',
    // 조작 방식(설정)에 따라 안내가 바뀌어요
    get howto() {
      return CONFIG.games.flappy.control === 'lift' ? [
        '입을 <b>벌린 만큼</b> 새가 위로 올라가요',
        '입을 <b>다물면</b> 천천히 내려가요',
        '책 기둥 사이를 지나가면 <b>1점!</b> 처음 3초는 연습이에요',
      ] : [
        '입을 <b>크게 벌리면</b> 새가 폴짝 뛰어올라요',
        '입을 <b>다물었다가 다시 벌려야</b> 또 뛰어요',
        '책 기둥 사이를 지나가면 <b>1점!</b> 처음 3초는 연습이에요',
      ];
    },
    howto2: '같은 코스를 함께 날아요. 끝까지 살아남는 사람이 승리!',
    boards: [{ key: 'flappy', title: '입 벌려 날아라' }],
    load: () => import('./flappy.js'),
  },
  {
    id: 'wall', no: 6, title: '벽 통과', desc: '다가오는 벽의 구멍 모양대로 몸을 맞춰요',
    parts: ['body'], model: 'pose', color: '#F2542D', stage: 4, ready: true, safety: true, heavy: true, distance: '2~3m',
    segmentation: true, ownLandmarks: true, noCountdown: true,
    howto: [
      '다가오는 벽의 <b>구멍 모양대로</b> 몸을 맞춰요',
      '벽이 닿는 순간 몸이 <b>구멍 밖으로</b> 나가면 꽝!',
      '처음에 <b>똑바로 서서</b> 키를 재요. 그 자리에서 움직이지 않고 해요',
    ],
    variants: [
      { id: 'solo', title: '벽 10개 도전', desc: '갈수록 빨라져요', howto: '벽 10개 중 몇 개를 통과할까요?' },
      { id: 'make', title: '벽 만들기', desc: '내 포즈로 벽을 만들고 친구가 도전', howto: [
        '만드는 사람이 <b>똑바로 서서</b> 키를 재요',
        '<b>3초 뒤 찰칵!</b> 그때 포즈가 구멍 모양이 돼요',
        '만든 사람은 비켜 주고 <b>친구가 도전</b>해요',
      ], howtoSub: '사진이 아니라 관절 위치 숫자만 저장해요. 만든 벽은 다른 게임에도 가끔 나와요.' },
    ],
    variants2: [
      { id: 'versus', title: '대결', desc: '각자 자기 벽을 통과해요', howto: '같은 모양 벽이 두 개! 더 많이 통과한 사람이 승리해요.' },
      { id: 'coop', title: '협동', desc: '두 사람 구멍이 붙은 큰 벽', howto: '두 사람이 모두 통과해야 1점이에요.' },
    ],
    boards: [{ key: 'wall', title: '벽 통과, 1인' }, { key: 'wall.duel', title: '벽 통과, 2인 대결' }, { key: 'wall.coop', title: '벽 통과, 협동' }],
    load: () => import('./wall.js'),
  },
  {
    id: 'box', no: 8, title: '권투', desc: '미트 치기, 곰 복서와 대결, 펀치 대결',
    parts: ['body'], model: 'pose', color: '#D62246', stage: 0, ready: true, safety: true, distance: '2~3m', ownLandmarks: true,
    howto: [
      '주먹을 <b>빠르게 뻗어</b> 나타나는 미트를 쳐요',
      '아주 빠르면 <b>강펀치</b>! 점수가 2배예요',
      '큰 주먹이 오면 <b>화살표 쪽으로 머리를 기울여</b> 피해요',
    ],
    variants: [
      { id: 'mitt', title: '미트 치기', desc: '60초 동안 미트를 펀치', howto: '60초 동안 몇 점? 큰 주먹에 3번 맞으면 KO!' },
      { id: 'fight', title: '곰 복서와 대결', desc: '가드를 내리면 펀치, 주먹은 피하기', howto: [
        '곰이 <b>가드를 내리면</b> 주먹을 빠르게 뻗어요',
        '곰이 주먹을 뒤로 빼면 <b>화살표 쪽으로 머리를 기울여</b> 피해요',
        '피하면 <b>반격 기회!</b> 그때 펀치는 2배예요',
      ], howtoSub: '곰 체력을 먼저 다 깎으면 KO승! 90초가 끝나면 판정이에요.' },
    ],
    variants2: [
      { id: 'mitt2', title: '미트 치기 대결', desc: '각자 자기 쪽 미트를 펀치', howto: '왼쪽 1P, 오른쪽 2P. 60초 동안 점수가 많은 사람이 승리!' },
      { id: 'duel', title: '펀치 대결', desc: '주먹을 더 많이 뻗는 사람이 승리', howto: [
        '주먹을 <b>빠르게 뻗었다 당기면</b> 펀치 1번!',
        '내가 펀치할 때마다 <b>내 곰이 상대 곰을</b> 때려요',
        '양손을 번갈아 뻗으면 더 빨라요',
      ], howtoSub: '30초 동안 펀치를 더 많이 한 사람이 승리! 상대 체력을 먼저 다 깎으면 KO승이에요.' },
    ],
    boards: [{ key: 'box', title: '권투, 미트 치기' }, { key: 'box.fight', title: '권투, 곰 복서와 대결' }, { key: 'box.duel', title: '권투, 2인 미트 치기' }, { key: 'box.punch', title: '권투, 2인 펀치 대결' }],
    load: () => import('./box.js'),
  },
  {
    id: 'dance', no: 7, title: '댄스', beta: true, desc: '아바타를 따라 춤추고 점수를 받아요',
    parts: ['body'], model: 'pose', color: '#9B5DE5', stage: 5, ready: true, safety: true, heavy: true, distance: '2~3m',
    ownLandmarks: true, pauseWhenMissing: false,
    howto: [
      '왼쪽 <b>아바타를 거울처럼</b> 따라 춰요',
      '0.5초마다 팔다리 모양을 비교해서 <b>PERFECT, GREAT, GOOD, MISS</b>',
      '<b>다음 동작</b> 칸을 보면 미리 준비할 수 있어요',
    ],
    howto1: '끝나면 정확도로 S, A, B, C 등급을 받아요.',
    howto2: '같은 안무를 함께 춰요. 정확도가 높은 사람이 승리!',
    boards: [{ key: 'dance', title: '댄스' }],
    setup: () => import('./dance-setup.js'),
    load: () => import('./dance.js'),
  },
];

GAMES.sort((a, b) => a.no - b.no);

export const getGame = id => GAMES.find(g => g.id === id);
