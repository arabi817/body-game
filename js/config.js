// =============================================================
//  config.js — 판정 수치 모음
// -------------------------------------------------------------
//  게임이 너무 쉽거나 어려우면 이 파일의 숫자만 바꾸면 됩니다.
//  (설정 화면에서 바꾼 값은 이 컴퓨터 브라우저에만 따로 저장되고,
//   설정 화면의 "기본값으로" 버튼을 누르면 다시 이 파일의 값으로 돌아옵니다.)
//
//  숫자 읽는 법
//   - 0~1 사이 값: 화면 크기에 대한 비율 (0.5 = 화면의 절반)
//   - ~Sec: 초 단위
//   - 표정 값(blendshape): 0(전혀 안 함) ~ 1(최대로 함)
// =============================================================

export const CONFIG = {
  // ---------- 카메라 ----------
  camera: {
    width: 1280,          // 요청할 카메라 해상도 (가로)
    height: 720,          // 요청할 카메라 해상도 (세로)
    mirror: true,         // 거울 모드(좌우 반전) 기본값
  },

  // ---------- 휴대폰 무선 카메라 (7단계) ----------
  //  아이폰 카메라 영상을 WebRTC로 바로 받아요. 영상은 실시간으로만 오가고 저장하지 않아요.
  //  연결 도우미: PeerJS 공개 서버(무료, 가입 없음). 연결 정보만 주고받고 영상은 지나가지 않아요.
  //  영상은 휴대폰과 컴퓨터가 직접 주고받아요(STUN으로 서로의 바깥 주소를 찾음, 무료, 가입 없음).
  //  학교망이 직접 연결을 막으면 중계(TURN) 서버가 필요해요. 가입 없이 쓰는 무료 중계는 지금 없어서
  //  turnServers는 비워 뒀어요. 필요하면 무료 가입 서비스의 주소와 비밀번호를 여기에 넣어요.
  phone: {
    peerjsUrl: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
    qrUrl: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
    publicBase: 'https://arabi817.github.io/body-game/',  // 내 컴퓨터(localhost)에서 시험할 때 휴대폰이 열 주소
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
    turnServers: [],      // 예: [{ urls: 'turn:주소:3478', username: '아이디', credential: '비밀번호' }]
    iceTimeoutSec: 20,    // 휴대폰이 붙고 이 시간 안에 영상 길이 안 열리면 '막혔어요'
    width: 1280,          // 휴대폰에 요청할 해상도
    height: 720,
    fps: 30,
    lostSec: 2.5,         // 영상이 이만큼 멈추면 '연결이 끊겼어요'
    goodMs: 200,          // 지연이 이보다 짧으면 '게임에 쓰기 좋아요'
    okMs: 400,            // 이보다 짧으면 '쓸 수는 있어요', 길면 '느려요'
  },

  // ---------- 동작 인식(MediaPipe) ----------
  detect: {
    quality: 'lite',      // 'lite' = 빠름(기본), 'full' = 정확도 우선
    resolution: 'auto',   // 'auto' | 'high' | 'low'  (low = 작은 그림으로 인식해서 빠르게)
    lowResWidth: 480,     // 'low'일 때 인식에 쓰는 그림의 가로 크기(픽셀)
    autoDowngrade: true,  // 기기가 느리면 자동으로 가볍게 바꾸기
    slowMs: 45,           // 한 번 인식에 이 시간(ms)보다 오래 걸리면 '느림'으로 판단
    slowForSec: 3,        // '느림'이 이 시간 동안 계속되면 가볍게 바꿈
    minDetectionConfidence: 0.5,
    minPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    maskInputWidth: 384,  // 몸 실루엣(벽 통과)을 쓸 때 인식에 쓰는 그림의 가로 크기
    faceZoom: true,       // 얼굴 확대 인식: 멀리 서 있어도 얼굴을 찾도록 영상을 잘라 키워서 인식
    faceZoomMargin: 2.6,  // 얼굴을 따라갈 때 잘라 보는 크기 (얼굴 크기의 몇 배)
  },

  // ---------- 카메라 준비 화면: 몸이 잘 보이는지 검사 ----------
  check: {
    minVisibility: 0.55,  // 관절이 '보인다'고 볼 최소 확신도
    edgeMargin: 0.02,     // 화면 가장자리에서 이만큼 안쪽에 있어야 '보임'
    minBodyHeight: 0.40,  // 머리~발목 높이가 화면의 40%보다 작으면 "한 발 앞으로!"
    centerTolerance: 0.17,// 몸 중심이 화면 가운데에서 이만큼 벗어나면 "가운데로!"
    okHoldSec: 0.6,       // 이 시간 동안 계속 좋아야 초록불
  },

  // ---------- 메인 메뉴: 손으로 카드 고르기 ----------
  menu: {
    dwellSec: 2.0,        // 손을 카드 위에 이 시간 동안 올려두면 선택
    smoothing: 0.35,      // 손 커서 떨림 줄이기 (0~1, 작을수록 부드럽지만 느림)
    reachWidth: 3.4,      // 손이 닿는 범위의 가로 폭 (어깨 너비의 몇 배)
    reachHeight: 2.4,     // 손이 닿는 범위의 세로 폭 (어깨 너비의 몇 배)
    reachLift: 0.55,      // 손 범위의 중심을 어깨보다 얼마나 위로 올릴지 (어깨 너비 배수)
    cooldownSec: 1.0,     // 하나를 고른 뒤 다음 선택까지 쉬는 시간
  },

  // ---------- 1P / 2P ----------
  players: {
    missingGraceSec: 0.5, // 이 시간보다 오래 안 보이면 "안 보여요!" 일시정지
    resumeHoldSec: 0.4,   // 다시 보인 뒤 이 시간이 지나면 이어서 시작
    colors: ['#FF4747', '#2F7BFF'], // 1P 빨강, 2P 파랑
  },

  // ---------- 소리 ----------
  sound: {
    volume: 0.8,          // 0 ~ 1
  },

  // ---------- 화면 표시 ----------
  view: {
    showLandmarks: false, // 관절 점 보기 (디버그 모드에서는 항상 켜짐)
    showFps: false,       // FPS 보기 (디버그 모드에서는 항상 켜짐)
    wallView: 'camera',   // 벽 통과: 'camera' = 카메라 원본, 'silhouette' = 실루엣만
    bestFacePhoto: false, // 표정 따라하기: 베스트 표정 사진 (기본 꺼짐)
  },

  // ---------- 카운트다운·안내 ----------
  flow: {
    howtoSec: 5,          // 게임 방법 안내를 보여주는 시간
    countdownStepSec: 0.85,
  },

  // =========================================================
  //  게임별 수치
  // =========================================================
  games: {
    // ---------- 입 벌려 날아라 ----------
    flappy: {
      // 조작 방식: 'lift' = 입을 벌린 만큼 올라가고 다물면 내려가요 (기본)
      //            'flap' = 입을 벌릴 때마다 한 번 점프 (다물었다 다시 벌려야 또 점프)
      control: 'lift',
      liftMin: 0.08,             // lift: 이보다 작게 벌리면 '다문 입' (가장 빨리 내려감)
      liftMax: 0.55,             // lift: 이만큼 벌리면 가장 빨리 올라감
      riseSpeed: 0.65,           // lift: 가장 빨리 올라가는 빠르기 (화면 높이/초)
      fallSpeed: 0.4,            // lift: 입을 다물었을 때 내려가는 빠르기 (화면 높이/초)
      liftEase: 6,               // lift: 입 모양에 따라 빠르기가 바뀌는 정도 (클수록 바로바로)
      difficulty: 'normal',      // 'easy' | 'normal' | 'hard'
      jawOpenThreshold: 0.38,    // 입을 이만큼 벌리면 점프 (작게 하면 살짝만 벌려도 점프)
      jawCloseThreshold: 0.18,   // 이 값 아래로 입을 다물면 다음 점프 준비
      rearmRatio: 0.55,          // 또는 가장 크게 벌렸을 때의 이 비율(55%)까지만 다물어도 다음 점프 준비
      practiceSec: 3,            // 시작 후 연습 구간(부딪혀도 괜찮음)
      speedUpPerPass: 0.02,      // 장애물 하나 통과할 때마다 빨라지는 비율 (0.02 = 2%)
      maxSpeedUp: 0.45,          // 최대로 빨라지는 비율 (0.45 = 45%)
      // 난이도별 물리 값 (화면 높이 = 1 기준)
      presets: {
        easy:   { gravity: 1.25, jump: 0.56, gap: 0.37, speed: 0.30, spacing: 0.95 },
        normal: { gravity: 1.50, jump: 0.62, gap: 0.32, speed: 0.36, spacing: 0.88 },
        hard:   { gravity: 1.80, jump: 0.68, gap: 0.27, speed: 0.44, spacing: 0.80 },
      },
      // 결과 칭호 (이 점수 이상이면 이 칭호)
      titles: [
        [0,  '아직은 병아리'],
        [3,  '날갯짓 새내기'],
        [8,  '턱 근육 부자'],
        [15, '하늘길 개척자'],
        [25, '입으로 나는 장인'],
      ],
    },

    // ---------- 표정 따라하기 ----------
    face: {
      difficulty: 'normal',      // 'easy' | 'normal' | 'hard' (아래 기준값에 곱하는 배율이 달라짐)
      difficultyScale: { easy: 0.8, normal: 1.0, hard: 1.2 },
      tongueColorMargin: 0.05,   // 메롱: 볼 피부보다 이만큼 더 붉으면 입술·혀 색으로 봐요 (입술을 못 찾으면 낮춰요)
      holdSec: 0.5,              // 기준을 넘긴 채로 이 시간 동안 버티면 성공
      timeSec: 60,               // 1인: 전체 시간
      promptStartSec: 7,         // 1인: 처음 표정 하나에 주는 시간
      promptMinSec: 3,           // 1인: 가장 빨라졌을 때 표정 하나에 주는 시간
      promptSpeedUp: 0.4,        // 1인: 성공할 때마다 줄어드는 시간(초)
      rounds2P: 10,              // 2인: 라운드 수
      roundSec2P: 8,             // 2인: 한 라운드 제한 시간 (아무도 못 하면 무승부)
      // 표정별 기준값 (0~1). 잘 안 되면 낮추고, 너무 쉽게 되면 올려요.
      thresholds: {
        open: 0.5,               // 입 크게 벌리기: jawOpen
        smile: 0.55,             // 활짝 웃기: mouthSmileLeft/Right 평균
        wink: 0.45,              // 윙크: 감은 눈 eyeBlink
        winkOther: 0.3,          // 윙크: 뜬 눈은 이 값보다 작아야 함
        winkGeo: 0.55,           // 윙크: 또는 눈 모양으로, 감은 눈이 평소보다 이만큼(55%) 작아지고
        winkGeoGap: 0.3,         // 윙크: 뜬 눈이 감은 눈보다 평소 대비 30%p 넘게 더 떠 있으면 (덜 감기거나 다른 눈도 찡그리는 흔한 윙크)
        // 아래는 '평소 내 얼굴보다 얼마나 변했는지' (사람마다 무표정 값이 달라서)
        brow: 0.25,              // 눈썹 올리기: browInnerUp, browOuterUp이 평소보다 이만큼 오르면
        browGap: 0.12,           // 눈썹 올리기: 또는 눈썹과 눈 사이가 평소보다 12% 넓어지면
        puff: 0.06,              // 볼 빵빵: cheekPuff가 평소보다 이만큼 오르면 (원래 잘 안 움직이는 값)
        puffWidth: 0.025,        // 볼 빵빵: 또는 볼 너비가 평소보다 2.5% 넓어지면
        puffLips: 0.18,          // 볼 빵빵: 또는 입을 다문 채 입술(mouthPucker)이 평소보다 이만큼 나오면
        pucker: 0.3,             // 입술 쭉: mouthPucker가 평소보다 이만큼 오르면
        puckerNarrow: 0.15,      // 입술 쭉: 또는 입 너비가 평소보다 15% 좁아지면
        frownBrow: 0.2,          // 찡그리기: browDown이 평소보다 이만큼 오르면
        frownSneer: 0.15,        // 찡그리기: 코 찡긋(또는 눈 찡그림)이 평소보다 이만큼 오르면 (눈썹과 함께)
        frownGap: 0.1,           // 찡그리기: 또는 눈썹과 눈 사이가 평소보다 10% 좁아지면
        tongue: 0.12,            // 메롱: 입술·혀 색이 평소보다 턱 쪽으로 이만큼(눈 사이 거리의 12%) 더 내려오면 (얼굴 모델이 혀를 못 봐서 색으로 판정)
      },
      titles: [                  // 1인 칭호 (성공 개수)
        [0, '포커페이스'],
        [4, '표정 새싹'],
        [8, '표정 부자'],
        [12, '얼굴 근육 장인'],
        [16, '천의 얼굴'],
      ],
      titles2P: [                // 2인 칭호 (이긴 라운드 수)
        [0, '포커페이스'],
        [3, '표정 부자'],
        [6, '천의 얼굴'],
      ],
    },

    // ---------- AI 가위바위보 ----------
    rps: {
      beatSec: 0.65,             // "가위, 바위, 보" 박자 사이 시간
      lockDelay: 0.5,            // '보' 소리 뒤 이 시간에 손 모양을 확정 (인식이 따라오는 시간. 늘리면 너그러워요)
      stableSec: 0.1,            // 이 시간 동안 같은 모양이어야 그 손으로 인정
      lateSec: 1.2,              // '보' 뒤 이 시간 안에 처음 손을 내면 '늦게 냄(반칙)'
      minScore: 0.5,             // 손 모양 인식 확신도 (낮추면 더 잘 알아보지만 헷갈릴 수 있음)
      thumbScissors: true,       // 엄지와 검지로 하는 가위도 인정
      winsNeeded: 3,             // AI와 대결, 2인 대결: 먼저 이 판수를 이기면 승리 (5판 3선승)
      loseLimitSec: 1.0,         // AI한테 져라: 로봇이 낸 뒤 지는 손을 내야 하는 시간
      loseRounds: 10,            // AI한테 져라: 라운드 수
      mjpWinsNeeded: 2,          // 묵찌빠: 먼저 이 판수를 이기면 승리 (3판 2선승)
      mjpBeatSec: 0.45,          // 묵찌빠 박자 (조금 빠르게)
      titles: {
        versusWin: '로봇 사냥꾼',
        versusLose: '로봇의 단짝',
        streak: [[0, '첫 판의 아쉬움'], [1, '운도 실력'], [3, '가위바위보 고수'], [5, '인간 슈퍼컴퓨터']],
        lose: [[0, '이기는 게 습관'], [4, '져 주는 연습생'], [7, '패배의 달인'], [10, '완벽한 패배 장인']],
        mjpWin: '묵찌빠 챔피언',
        mjpLose: '다음 판의 주인공',
        duelWin: '가위바위보 왕',
        duelLose: '아깝다 도전자',
      },
    },

    // ---------- 제자리 50m 달리기 ----------
    run: {
      difficulty: 'normal',      // 'easy' | 'normal' | 'hard' (팔을 얼마나 세게 흔들어야 하는지)
      difficultyScale: { easy: 0.75, normal: 1.0, hard: 1.3 },
      distance: 50,              // 경주 거리(m). 처음엔 100m였는데 학생들이 힘들어해서 50m로 줄임
      topSpeed: 7.5,             // 팔을 최고로 흔들 때 속도 (m/초). 7.5면 50m에 약 7초
      // 팔 흔들기 세기 = 손목이 위아래로 움직이는 속도 ÷ 어깨 너비 (카메라와 거리가 달라도 공정하게)
      minArmSpeed: 1.5,          // 이보다 느리게 흔들면 안 움직임 (어깨 너비/초)
      maxArmSpeed: 11,           // 이만큼 흔들면 최고 속도 (어깨 너비/초)
      maxStep: 0.8,              // 한 장면에서 손목이 이보다 크게 튀면 잘라냄 (튀는 값 막기)
      accel: 1.6,                // 빨라지는 정도
      decel: 2.2,                // 팔을 멈추면 느려지는 정도
      timeLimitSec: 30,          // 이 시간이 지나면 경주 끝 (완주 못 한 사람은 거리로 기록)
      slowMoMeters: 3,           // 결승선 이만큼 앞부터 슬로모션
      slowMoScale: 0.35,         // 슬로모션 빠르기 (화면만 느려지고 기록 시간은 정확해요)
      // 칭호: 이 시간(초)보다 빨리 들어오면
      titles: [[7.5, '인간 치타'], [9, '번개 다리'], [11, '바람의 아이'], [14, '꾸준한 달리기꾼'], [9999, '느긋한 산책러']],
      titleDnf: '끝까지 가 보자',
    },

    // ---------- 과일 베기 ----------
    fruit: {
      lives: 3,                  // 1인: 목숨 (폭탄을 베면 하나씩 줄어요)
      timeLimit1P: 90,           // 1인: 최대 시간(초). 0이면 목숨이 다 없어질 때까지
      timeSec2P: 60,             // 2인: 경기 시간(초)
      sliceSpeed: 1.1,           // 손이 이 속도(화면 높이/초)보다 빨라야 과일이 잘려요
      reachWidth: 4.2,           // 손이 닿는 범위 가로 (어깨 너비 배수) → 화면 전체(2인은 내 반쪽)로 늘려 씀
      reachHeight: 3.4,          // 손이 닿는 범위 세로 (어깨 너비 배수)
      reachLift: 0.35,           // 범위 가운데를 어깨보다 얼마나 위로 (어깨 너비 배수)
      spawnStartSec: 1.4,        // 처음 과일 던지는 간격(초)
      spawnFastestSec: 0.7,      // 가장 빨라졌을 때 간격(초)
      bombStart: 0.08,           // 처음 폭탄이 나올 확률
      bombMax: 0.24,             // 가장 많을 때 폭탄 확률
      comboWindowSec: 0.35,      // 이 시간 안에 이어서 베면 콤보
      goldEverySec: 12,          // 2인: 황금 과일이 가운데에 나오는 간격(초)
      goldPoints: 5,             // 황금 과일 점수
      bombPenalty2P: 3,          // 2인: 폭탄을 베면 깎이는 점수
      titles: [[0, '과일 구경꾼'], [10, '과일 칼잡이'], [25, '과일 사냥꾼'], [50, '주방의 전설']],
    },

    // ---------- 벽 통과 ----------
    wall: {
      passRatio: 0.10,           // 몸 실루엣 중 벽(구멍 밖)에 걸친 비율이 이 값 이하면 통과 (0.10 = 10%)
      perfectRatio: 0.03,        // 이 값 이하면 "완벽하게 통과~!"
      holeMargin: 1.35,          // 구멍 굵기 배율 (클수록 구멍이 넉넉해서 쉬워요)
      walls1P: 10,               // 1인: 벽 개수
      walls2P: 10,               // 2인 대결: 벽 개수
      wallsCoop: 8,              // 2인 협동: 벽 개수
      approachStartSec: 6,       // 첫 벽이 다가오는 시간(초)
      approachEndSec: 3.5,       // 마지막 벽이 다가오는 시간(초). 갈수록 빨라져요
      judgeWindowSec: 0.25,      // 벽이 닿기 직전 이 시간 동안 가장 잘 맞은 순간으로 판정 (인식이 살짝 늦어도 괜찮게)
      calibSec: 1.2,             // 똑바로 서서 키를 재는 시간
      makeCountdownSec: 3,       // 벽 만들기: 포즈를 잡고 찰칵하기까지
      minBodyCells: 40,          // 실루엣이 이만큼(격자 칸)은 보여야 판정 (안 보이면 실패)
      customWallsMax: 12,        // 만든 벽을 몇 개까지 저장할지 (모양 숫자만 저장, 사진 아님)
      customMix: 3,              // 만든 벽이 있으면 한 게임에 최대 몇 개 섞을지
      titles: [[0, '벽이 무서워'], [3, '벽 통과 새내기'], [6, '유연한 몸짓'], [9, '벽 통과 장인']],
      titlesCoop: [[0, '아직 어색한 사이'], [3, '손발이 맞는 짝꿍'], [6, '환상의 짝꿍']],
    },

    // ---------- 댄스 (베타) ----------
    dance: {
      judgeEverySec: 0.5,        // 몇 초마다 채점할지
      lagSec: 0.4,               // 학생이 보고 따라 하느라 늦는 시간. 박자 뒤 이 시간 안에 맞추면 인정
      difficulty: 'normal',      // 'easy' | 'normal' | 'hard'
      difficultyScale: { easy: 1.3, normal: 1.0, hard: 0.8 },  // 아래 각도 기준에 곱해요 (클수록 너그러움)
      perfectDeg: 22,            // 팔다리 방향 차이 평균이 이 각도(도) 이하면 PERFECT
      greatDeg: 34,              // 이하면 GREAT
      goodDeg: 50,               // 이하면 GOOD, 더 크면 MISS
      previewSec: 1.0,           // '다음 동작'은 몇 초 뒤 자세를 보여 줄지
      musicVolume: 0.9,          // 음악 소리 크기 (효과음 볼륨에 곱해요)
      recordFps: 15,             // 안무를 저장할 때 1초에 몇 장면
      recordDelaySec: 5,         // 웹캠 녹화: '녹화 시작'을 누르고 몇 초 뒤에 시작할지 (자리 잡을 시간)
      recordMaxSec: 240,         // 웹캠 녹화 최대 길이
      extractRate: 0.5,          // 영상에서 뽑기: 영상 재생 빠르기 (느릴수록 정확해요)
      grades: [[85, 'S'], [70, 'A'], [50, 'B'], [0, 'C']],   // 정확도(%) 기준 등급
      titles: { S: '댄스 머신', A: '무대 체질', B: '흥 부자', C: '몸치 탈출 중' },
    },

    // ---------- 권투 (기획서 밖에서 추가한 게임) ----------
    box: {
      timeSec: 60,               // 경기 시간(초)
      hearts: 3,                 // 1인: 맷집 (못 피하면 하나씩 줄어요)
      punchSpeed: 0.9,           // 손이 이 속도(화면 높이/초)보다 빨라야 펀치로 인정
      powerSpeed: 2.0,           // 이 속도보다 빠르면 '강펀치' (점수 2배)
      padLifeSec: 1.8,           // 미트가 떠 있는 시간 (갈수록 짧아져요)
      padLifeMinSec: 1.0,        // 가장 짧을 때
      padEverySec: 0.9,          // 미트가 나오는 간격 (갈수록 빨라져요)
      padEveryMinSec: 0.5,
      attackEverySec: 7,         // 큰 주먹이 날아오는 간격(초)
      attackWarnSec: 1.3,        // 큰 주먹이 날아오기 전 '피해요!' 안내 시간
      leanAmount: 0.35,          // 피하기: 머리를 어깨 너비의 이만큼 옆으로 기울이면 피한 것
      dodgeBonus: 2,             // 피하면 받는 점수
      hitPenalty2P: 2,           // 2인: 못 피하면 깎이는 점수
      reachWidth: 3.6,           // 손이 닿는 범위 가로 (어깨 너비 배수) → 화면(2인은 내 반쪽)으로 늘려 씀
      reachHeight: 3.0,          // 손이 닿는 범위 세로
      reachLift: 0.3,            // 범위 가운데를 어깨보다 얼마나 위로
      titles: [[0, '샌드백'], [15, '새내기 복서'], [35, '주먹 장인'], [60, '링 위의 챔피언']],
      // --- 주먹싸움 (곰 복서와 대결, 2인 펀치 대결)에서 펀치를 세는 기준 ---
      //  손목이 같은 쪽 어깨에서 멀어지는 빠르기를 '어깨 너비/초'로 재요
      punchRadial: 3.2,          // 이보다 빠르게 뻗어야 펀치 1번 (작을수록 살살 뻗어도 세요)
      punchGain: 0.45,           // 0.3초 안에 어깨 너비의 이만큼은 뻗어야 펀치
      punchRearm: 0.3,           // 주먹을 어깨 너비의 이만큼 다시 당겨야 그 손의 다음 펀치를 세요
      punchCooldown: 0.15,       // 한 손으로 연달아 셀 수 있는 가장 짧은 간격(초)
      powerRadial: 9,            // 이보다 빠르면 강펀치
      zWeight: 0.8,              // 앞(카메라 쪽)으로 뻗는 깊이 값을 얼마나 믿을지 (0이면 화면 위 움직임만)
      // --- 1인: 곰 복서와 대결 ---
      fightTimeSec: 90,          // 경기 시간(초). 끝나면 판정
      fightBotHp: 60,            // 곰 체력 (펀치 1, 강펀치 2, 피한 뒤 반격은 2배)
      fightHearts: 5,            // 내 맷집
      fightOpenSec: 1.6,         // 곰이 가드를 내리고 있는 시간 (곰이 맞을수록 짧아져요)
      fightWarnSec: 1.2,         // 곰이 주먹을 날리기 전 '피해요!' 시간
      fightCounterSec: 1.6,      // 피한 뒤 반격 시간
      // --- 2인: 펀치 대결 ---
      duelTimeSec: 30,           // 경기 시간(초)
      duelHp: 70,                // 곰 체력 = 이만큼 먼저 때리면 KO승
      duelTitles: [[0, '솜주먹'], [20, '잽 장인'], [45, '연타 머신'], [70, '주먹 폭풍']],
    },
  },
};

// 설정 화면에서 바꿀 수 있는 항목 목록
// path: CONFIG 안의 위치, type: 입력 방식, game: 그 게임이 완성됐을 때만 보이기
export const SETTING_FIELDS = {
  common: [
    { path: 'detect.quality', label: '인식 정확도', type: 'choice', hint: '정확도 우선은 몸 인식이 더 정확하지만 느려요.',
      options: [['lite', '빠름'], ['full', '정확도 우선']] },
    { path: 'detect.resolution', label: '인식할 때 그림 크기', type: 'choice', hint: '느린 컴퓨터는 작게 하면 빨라져요.',
      options: [['auto', '자동'], ['high', '크게'], ['low', '작게']] },
    { path: 'sound.volume', label: '소리 크기', type: 'range', min: 0, max: 1, step: 0.05, format: v => Math.round(v * 100) + '%' },
    { path: 'view.wallView', label: '벽 통과 화면', type: 'choice', game: 'wall',
      options: [['camera', '카메라 원본'], ['silhouette', '실루엣만']] },
    { path: 'view.showLandmarks', label: '관절 점 보기', type: 'toggle', hint: '인식이 잘 되는지 확인할 때 켜요.' },
    { path: 'view.showFps', label: '화면 속도(FPS) 보기', type: 'toggle', hint: '1초에 몇 번 그리고 인식하는지 오른쪽 아래에 보여요.' },
    { path: 'menu.dwellSec', label: '손으로 고르는 시간', type: 'range', min: 1, max: 4, step: 0.5, format: v => v + '초' },
  ],
  face: [
    { path: 'games.face.difficulty', label: '난이도', type: 'choice', hint: '어려울수록 표정을 더 크게 지어야 해요.',
      options: [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']] },
    { path: 'games.face.holdSec', label: '표정을 버티는 시간', type: 'range', min: 0.2, max: 1.5, step: 0.1, format: v => v.toFixed(1) + '초' },
    { path: 'games.face.timeSec', label: '1인 게임 시간', type: 'range', min: 30, max: 120, step: 10, format: v => v + '초' },
    { path: 'view.bestFacePhoto', label: '베스트 표정 사진', type: 'toggle',
      hint: '성공한 순간의 얼굴을 사진처럼 잠깐 띄워요. 저장하지 않고 게임이 끝나면 지워요.' },
  ],
  rps: [
    { path: 'games.rps.beatSec', label: '가위바위보 박자', type: 'range', min: 0.35, max: 0.9, step: 0.05,
      format: v => v.toFixed(2) + '초', hint: '작을수록 빨라요.' },
    { path: 'games.rps.lockDelay', label: '손 모양을 확정하는 때', type: 'range', min: 0.1, max: 0.9, step: 0.05,
      format: v => `'보' 뒤 ${v.toFixed(2)}초`, hint: '늦게 낸 것으로 자주 나오면 늘려요.' },
    { path: 'games.rps.minScore', label: '손 모양 알아보는 기준', type: 'range', min: 0.3, max: 0.9, step: 0.05,
      format: v => v.toFixed(2), hint: '손을 잘 못 알아보면 낮춰요.' },
    { path: 'games.rps.thumbScissors', label: '엄지와 검지 가위 인정', type: 'toggle' },
    { path: 'games.rps.loseLimitSec', label: 'AI한테 져라 제한 시간', type: 'range', min: 0.6, max: 2, step: 0.1, format: v => v.toFixed(1) + '초' },
  ],
  run: [
    { path: 'games.run.difficulty', label: '난이도', type: 'choice', hint: '어려울수록 팔을 더 세게 흔들어야 빨라져요.',
      options: [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']] },
    { path: 'games.run.topSpeed', label: '최고 속도', type: 'range', min: 5, max: 10, step: 0.5,
      format: v => `초속 ${v}m`, hint: '7.5면 50m를 약 7초에 달려요.' },
    { path: 'games.run.timeLimitSec', label: '경주 최대 시간', type: 'range', min: 15, max: 90, step: 5, format: v => v + '초' },
  ],
  fruit: [
    { path: 'games.fruit.sliceSpeed', label: '벨 때 필요한 손 속도', type: 'range', min: 0.5, max: 2.5, step: 0.1,
      format: v => v.toFixed(1), hint: '작을수록 천천히 휘둘러도 잘려요.' },
    { path: 'games.fruit.lives', label: '1인 목숨', type: 'range', min: 1, max: 5, step: 1, format: v => v + '개' },
    { path: 'games.fruit.timeSec2P', label: '2인 경기 시간', type: 'range', min: 30, max: 120, step: 10, format: v => v + '초' },
  ],
  wall: [
    { path: 'games.wall.passRatio', label: '통과 기준', type: 'range', min: 0.02, max: 0.3, step: 0.01,
      format: v => `벽에 ${Math.round(v * 100)}%까지 걸쳐도 통과`, hint: '숫자가 클수록 쉬워요.' },
    { path: 'games.wall.holeMargin', label: '구멍 여유', type: 'range', min: 1, max: 1.8, step: 0.05,
      format: v => v.toFixed(2) + '배', hint: '클수록 구멍이 넉넉해요.' },
    { path: 'games.wall.approachStartSec', label: '첫 벽이 다가오는 시간', type: 'range', min: 3, max: 10, step: 0.5, format: v => v + '초' },
  ],
  dance: [
    { path: 'games.dance.difficulty', label: '판정 기준', type: 'choice', hint: '쉬울수록 대충 따라 해도 PERFECT가 나와요.',
      options: [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']] },
    { path: 'games.dance.lagSec', label: '늦게 따라 해도 봐주는 시간', type: 'range', min: 0.1, max: 0.8, step: 0.05,
      format: v => v.toFixed(2) + '초', hint: '학생이 화면을 보고 따라 하느라 늦는 만큼이에요.' },
    { path: 'games.dance.musicVolume', label: '음악 소리 크기', type: 'range', min: 0, max: 1, step: 0.05, format: v => Math.round(v * 100) + '%' },
  ],
  box: [
    { path: 'games.box.punchSpeed', label: '미트 치기: 펀치로 인정하는 손 속도', type: 'range', min: 0.4, max: 2, step: 0.1,
      format: v => v.toFixed(1), hint: '작을수록 살살 쳐도 맞아요.' },
    { path: 'games.box.punchRadial', label: '주먹싸움: 펀치로 세는 빠르기', type: 'range', min: 1.5, max: 6, step: 0.1,
      format: v => v.toFixed(1), hint: '곰 복서 대결과 2인 펀치 대결에 써요. 작을수록 살살 뻗어도 세요.' },
    { path: 'games.box.fightBotHp', label: '곰 복서 체력', type: 'range', min: 20, max: 120, step: 10, format: v => v + '' },
    { path: 'games.box.duelTimeSec', label: '2인 펀치 대결 시간', type: 'range', min: 15, max: 60, step: 5, format: v => v + '초' },
    { path: 'games.box.leanAmount', label: '피하기 기준', type: 'range', min: 0.15, max: 0.7, step: 0.05,
      format: v => v.toFixed(2), hint: '작을수록 조금만 기울여도 피해요.' },
    { path: 'games.box.timeSec', label: '미트 치기 경기 시간', type: 'range', min: 30, max: 120, step: 10, format: v => v + '초' },
  ],
  flappy: [
    { path: 'games.flappy.control', label: '조작 방식', type: 'choice', hint: '벌린 만큼 올라가기가 더 쉬워요.',
      options: [['lift', '벌린 만큼 올라가기'], ['flap', '벌릴 때마다 점프']] },
    { path: 'games.flappy.difficulty', label: '난이도', type: 'choice',
      options: [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']] },
    { path: 'games.flappy.jawOpenThreshold', label: '점프할 때 입 벌리는 정도', type: 'range', min: 0.15, max: 0.8, step: 0.01,
      format: v => v.toFixed(2), hint: '작을수록 살짝만 벌려도 점프해요.' },
    { path: 'games.flappy.jawCloseThreshold', label: '입 다문 것으로 보는 정도', type: 'range', min: 0.02, max: 0.5, step: 0.01,
      format: v => v.toFixed(2), hint: '점프 값보다 작아야 해요.' },
    { path: 'games.flappy.practiceSec', label: '연습 구간', type: 'range', min: 0, max: 8, step: 1, format: v => v + '초' },
  ],
};
