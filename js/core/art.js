// =============================================================
//  art.js — 화면에 쓰는 그림 (모두 직접 그린 SVG)
// =============================================================
const INK = '#17131F';

// 굵은 테두리가 있는 팔다리 (검은 굵은 선 + 흰 선)
const limbs = (d, w = 13, inner = '#fff') =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="none" stroke="${inner}" stroke-width="${w - 7}" stroke-linecap="round" stroke-linejoin="round"/>`;

// ---------- 사용 부위 아이콘 ----------
export const ICON = {
  body: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4.6" r="2.4"/><path d="M12 8v7M5.5 9.5 12 8.6l6.5.9M12 15l-4 6M12 15l4 6"/></svg>`,
  hand: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 12.5V7a1.5 1.5 0 0 1 3 0v4.5M10.5 11V4.8a1.5 1.5 0 0 1 3 0V11M13.5 11V5.8a1.5 1.5 0 0 1 3 0V11.5M16.5 11.5V8.5a1.5 1.5 0 0 1 3 0v5.3a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.9-2.6L4.2 14.6a1.5 1.5 0 0 1 2.4-1.8l.9 1.2"/></svg>`,
  face: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.6 14.6q3.4 3 6.8 0"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v3M8 21h8M9 17h6v4H9z"/></svg>`,
  phone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.6"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>`,
  back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  film: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7 9l5-5 5 5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/></svg>`,
  music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5l12 7-12 7z"/></svg>`,
  stop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>`,
  warn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.1"/></svg>`,
};

// ---------- 인원 그림 ----------
export function peopleArt(n) {
  const fig = (x, color) => `
    <g transform="translate(${x} 0)">
      ${limbs('M0 62 V108 M-26 74 L0 66 L26 74 M0 108 L-16 148 M0 108 L16 148', 16, color)}
      <circle cx="0" cy="38" r="17" fill="${color}" stroke="${INK}" stroke-width="6"/>
    </g>`;
  return n === 1
    ? `<svg viewBox="0 0 160 160">${fig(80, '#FFD400')}</svg>`
    : `<svg viewBox="0 0 200 160">${fig(62, '#FF4747')}${fig(138, '#2F7BFF')}</svg>`;
}

// ---------- 게임 카드 그림 ----------
export const CARD_ART = {
  run: `<svg viewBox="0 0 200 140">
    <path d="M12 120H188" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <path d="M18 58h30M10 78h32M22 98h22" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <rect x="160" y="30" width="11" height="90" rx="3" fill="#fff" stroke="${INK}" stroke-width="4"/>
    <path d="M131 54 Q150 46 165 42" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none"/>
    ${limbs('M101 54 L92 84 M99 60 L118 68 L131 55 M99 60 L80 71 L69 61 M92 84 L113 98 L107 118 M92 84 L76 100 L57 101')}
    <circle cx="108" cy="37" r="14" fill="#fff" stroke="${INK}" stroke-width="5"/>
  </svg>`,

  face: `<svg viewBox="0 0 200 140">
    <path d="M30 26l4 9 9 4-9 4-4 9-4-9-9-4 9-4z M168 92l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="100" cy="72" r="50" fill="#FFD400" stroke="${INK}" stroke-width="5"/>
    <path d="M68 46q10-9 22-4 M112 40q12-6 22 4" stroke="${INK}" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M70 62q10-9 20 0" stroke="${INK}" stroke-width="6" stroke-linecap="round" fill="none"/>
    <circle cx="122" cy="61" r="11" fill="#fff" stroke="${INK}" stroke-width="4.5"/><circle cx="124" cy="62" r="5" fill="${INK}"/>
    <ellipse cx="68" cy="82" rx="9" ry="6" fill="#FF8FB4"/><ellipse cx="134" cy="82" rx="9" ry="6" fill="#FF8FB4"/>
    <path d="M80 86 Q100 122 120 86 Z" fill="${INK}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <ellipse cx="100" cy="102" rx="11" ry="7" fill="#FF5A8A"/>
  </svg>`,

  fruit: `<svg viewBox="0 0 200 140">
    <g transform="translate(90 64) rotate(-30)">
      <path d="M-46 0A46 46 0 0 1 46 0Z" fill="#2BA84A" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M-37 0A37 37 0 0 1 37 0Z" fill="#FF4D5E"/>
      <ellipse cx="-14" cy="-14" rx="3" ry="5" fill="${INK}"/><ellipse cx="6" cy="-22" rx="3" ry="5" fill="${INK}"/><ellipse cx="20" cy="-10" rx="3" ry="5" fill="${INK}"/>
    </g>
    <g transform="translate(112 84) rotate(-30)">
      <path d="M-46 0A46 46 0 0 0 46 0Z" fill="#2BA84A" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M-37 0A37 37 0 0 0 37 0Z" fill="#FF4D5E"/>
      <ellipse cx="-12" cy="14" rx="3" ry="5" fill="${INK}"/><ellipse cx="10" cy="20" rx="3" ry="5" fill="${INK}"/>
    </g>
    <path d="M26 118 L176 30" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <circle cx="150" cy="70" r="6" fill="#FF4D5E" stroke="${INK}" stroke-width="3"/><circle cx="54" cy="56" r="5" fill="#FF4D5E" stroke="${INK}" stroke-width="3"/><circle cx="160" cy="92" r="4" fill="#FF4D5E" stroke="${INK}" stroke-width="3"/>
  </svg>`,

  rps: `<svg viewBox="0 0 200 140">
    <path d="M66 34V18" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><circle cx="66" cy="15" r="7" fill="#FF3D8B" stroke="${INK}" stroke-width="4"/>
    <rect x="18" y="56" width="12" height="24" rx="5" fill="#FFD400" stroke="${INK}" stroke-width="4"/><rect x="102" y="56" width="12" height="24" rx="5" fill="#FFD400" stroke="${INK}" stroke-width="4"/>
    <rect x="26" y="34" width="80" height="68" rx="20" fill="#fff" stroke="${INK}" stroke-width="5"/>
    <rect x="37" y="46" width="58" height="42" rx="12" fill="${INK}"/>
    <path d="M47 66q6-8 12 0M73 66q6-8 12 0" stroke="#5BE7FF" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M58 77q8 6 16 0" stroke="#5BE7FF" stroke-width="4" stroke-linecap="round" fill="none"/>
    <rect x="129" y="26" width="17" height="54" rx="8.5" fill="#fff" stroke="${INK}" stroke-width="4.5" transform="rotate(-14 137 78)"/>
    <rect x="152" y="24" width="17" height="56" rx="8.5" fill="#fff" stroke="${INK}" stroke-width="4.5" transform="rotate(11 160 78)"/>
    <rect x="124" y="68" width="52" height="46" rx="17" fill="#fff" stroke="${INK}" stroke-width="4.5"/>
    <path d="M140 80h24M140 92h22" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
    <rect x="112" y="82" width="17" height="28" rx="8.5" fill="#fff" stroke="${INK}" stroke-width="4.5" transform="rotate(-32 120 96)"/>
  </svg>`,

  flappy: `<svg viewBox="0 0 200 140">
    <g stroke="${INK}" stroke-width="4" stroke-linejoin="round">
      <rect x="142" y="-8" width="38" height="20" rx="3" fill="#FF3D8B"/><rect x="137" y="12" width="46" height="17" rx="3" fill="#2EC4FF"/><rect x="143" y="29" width="36" height="15" rx="3" fill="#fff"/>
      <rect x="139" y="96" width="42" height="15" rx="3" fill="#26D9A6"/><rect x="143" y="111" width="36" height="16" rx="3" fill="#FF8A00"/><rect x="137" y="127" width="46" height="20" rx="3" fill="#FF3D8B"/>
    </g>
    <path d="M150 21h20M152 103h20M152 119h18" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" opacity=".5"/>
    <path d="M18 60h20M10 76h24M20 92h16" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <g transform="translate(80 72) rotate(-12)">
      <ellipse cx="0" cy="0" rx="35" ry="31" fill="#FF5C7A" stroke="${INK}" stroke-width="5"/>
      <ellipse cx="-3" cy="11" rx="21" ry="13" fill="#FFE1E8"/>
      <path d="M-30-22q6-6 12 0q-2-12 8-14" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <path d="M-22 2q-24-16-12-30q12 8 16 24z" fill="#E8395C" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="12" cy="-9" r="10.5" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="15" cy="-9" r="4.6" fill="${INK}"/>
      <path d="M29-5 L54-12 L31 3Z" fill="#FFB020" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M30 7 L50 18 L28 15Z" fill="#FF8A00" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    </g>
  </svg>`,

  wall: `<svg viewBox="0 0 200 140">
    <rect x="34" y="10" width="132" height="120" rx="6" fill="#FFD9BD" stroke="${INK}" stroke-width="5"/>
    <path d="M34 34H166M34 58H166M34 82H166M34 106H166 M66 10v24M110 10v24M150 10v24 M50 34v24M90 34v24M132 34v24 M66 58v24M150 58v24 M50 82v24M132 82v24 M66 106v24M110 106v24M150 106v24" stroke="#E7A983" stroke-width="3"/>
    <g stroke="#17131F" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M100 58V92M74 30L100 60L126 30M100 92L84 124M100 92L116 124" stroke-width="20"/>
    </g>
    <circle cx="100" cy="40" r="13" fill="${INK}"/>
    <path d="M100 58V92M74 30L100 60L126 30M100 92L84 124M100 92L116 124" stroke="#FFD400" stroke-width="3" stroke-dasharray="6 6" fill="none" stroke-linecap="round" opacity=".9"/>
  </svg>`,

  dance: `<svg viewBox="0 0 200 140">
    <ellipse cx="100" cy="124" rx="62" ry="10" fill="#fff" opacity=".35"/>
    ${limbs('M98 52 L94 86 M97 58 L120 44 L134 22 M97 58 L78 68 L88 84 M94 86 L112 102 L118 122 M94 86 L72 98 L58 88')}
    <circle cx="101" cy="36" r="14" fill="#fff" stroke="${INK}" stroke-width="5"/>
    <g fill="#FFD400" stroke="${INK}" stroke-width="4" stroke-linejoin="round">
      <ellipse cx="38" cy="58" rx="9" ry="7"/><path d="M46 56V24l14 6" fill="none" stroke-linecap="round"/>
      <ellipse cx="156" cy="82" rx="8" ry="6.5"/><path d="M163 80V54l12 5" fill="none" stroke-linecap="round"/>
    </g>
  </svg>`,
};

// ---------- 게임 방법 그림 (움직이는 그림) ----------
export const HOWTO_ART = {
  flappy: `<svg viewBox="0 0 420 260" class="howto-svg">
    <g class="ht-face">
      <circle cx="105" cy="130" r="72" fill="#FFE2C4" stroke="${INK}" stroke-width="6"/>
      <circle cx="80" cy="112" r="8" fill="${INK}"/><circle cx="130" cy="112" r="8" fill="${INK}"/>
      <ellipse cx="62" cy="140" rx="11" ry="7" fill="#FFB0B0"/><ellipse cx="148" cy="140" rx="11" ry="7" fill="#FFB0B0"/>
      <g class="ht-mouth"><ellipse cx="105" cy="160" rx="24" ry="22" fill="${INK}"/><ellipse cx="105" cy="171" rx="12" ry="7" fill="#FF5A8A"/></g>
      <text x="105" y="244" text-anchor="middle" class="ht-label">아~ 하고 벌리기</text>
    </g>
    <path d="M196 130h46m-14-16 16 16-16 16" stroke="${INK}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <g class="ht-bird">
      <g transform="translate(320 140)">
        <ellipse cx="0" cy="0" rx="36" ry="32" fill="#FF5C7A" stroke="${INK}" stroke-width="5"/>
        <ellipse cx="-3" cy="12" rx="21" ry="13" fill="#FFE1E8"/>
        <path d="M-22 2q-24-16-12-30q12 8 16 24z" fill="#E8395C" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="12" cy="-9" r="10.5" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="15" cy="-9" r="4.6" fill="${INK}"/>
        <path d="M29-5 L54-12 L31 3Z" fill="#FFB020" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M30 7 L50 18 L28 15Z" fill="#FF8A00" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
      </g>
    </g>
    <text x="320" y="244" text-anchor="middle" class="ht-label">새가 폴짝!</text>
  </svg>`,
};

// ---------- 가위바위보 손 (SVG) ----------
// 손 하나: 가운데 아래 기준, 크기 약 100
function svgHand(type, x, y, k = 1, fill = '#FFF1DE') {
  const st = `fill="${fill}" stroke="${INK}" stroke-width="${5 / k}" stroke-linejoin="round"`;
  const finger = (fx, len, rot) => `<rect x="${fx - 7}" y="${-len}" width="14" height="${len + 8}" rx="7" ${st} transform="rotate(${rot} ${fx} 0)"/>`;
  let fingers = '', thumb = '', knuckles = '';
  if (type === 'paper') {
    fingers = finger(-22, 40, -14) + finger(-7, 46, -4) + finger(8, 44, 5) + finger(22, 34, 15);
    thumb = `<rect x="-38" y="10" width="15" height="34" rx="7.5" ${st} transform="rotate(-55 -30 26)"/>`;
  } else if (type === 'scissors') {
    fingers = finger(-14, 44, -12) + finger(4, 46, 10);
    knuckles = `<rect x="11" y="-8" width="14" height="18" rx="7" ${st}/><rect x="24" y="-5" width="13" height="16" rx="6.5" ${st}/>`;
    thumb = `<rect x="-30" y="8" width="46" height="13" rx="6.5" ${st}/>`;
  } else {
    knuckles = [-22, -7, 8, 22].map(fx => `<rect x="${fx - 7}" y="-10" width="14" height="18" rx="7" ${st}/>`).join('');
    thumb = `<rect x="-30" y="8" width="40" height="13" rx="6.5" ${st}/>`;
  }
  return `<g transform="translate(${x} ${y}) scale(${k})">${fingers}
    <rect x="-24" y="38" width="48" height="18" rx="5" fill="#2EC4FF" stroke="${INK}" stroke-width="${5 / k}"/>
    <rect x="-31" y="-6" width="62" height="50" rx="16" ${st}/>${knuckles}${thumb}</g>`;
}

// 게임 방법 그림 더하기
HOWTO_ART.face = `<svg viewBox="0 0 420 260" class="howto-svg">
    <rect x="18" y="38" width="160" height="170" rx="20" fill="#fff" stroke="${INK}" stroke-width="6"/>
    <rect x="30" y="24" width="72" height="28" rx="8" fill="${INK}"/>
    <text x="66" y="44" text-anchor="middle" class="ht-tag">이 표정!</text>
    <g transform="translate(98 122)">
      <circle r="56" fill="#FFE2C4" stroke="${INK}" stroke-width="5"/>
      <path d="M-34-16q10 8 20 0" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/>
      <ellipse cx="20" cy="-12" rx="7" ry="9" fill="${INK}"/>
      <path d="M-20 18q20 22 40 0" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/>
      <ellipse cx="-34" cy="12" rx="9" ry="5" fill="#FFB0B0"/><ellipse cx="34" cy="12" rx="9" ry="5" fill="#FFB0B0"/>
    </g>
    <text x="98" y="236" text-anchor="middle" class="ht-label">보고</text>
    <path d="M196 124h40m-14-16 16 16-16 16" stroke="${INK}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(320 122)">
      <circle r="64" fill="#FFD9B8" stroke="${INK}" stroke-width="6"/>
      <g class="ht-wink"><path d="M-38-16q11 9 22 0" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/></g>
      <g class="ht-open"><ellipse cx="-27" cy="-14" rx="8" ry="10" fill="${INK}"/></g>
      <ellipse cx="24" cy="-14" rx="8" ry="10" fill="${INK}"/>
      <path d="M-22 22q22 24 44 0" stroke="${INK}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <g class="ht-check"><circle cx="50" cy="-50" r="22" fill="#1FCB7B" stroke="${INK}" stroke-width="5"/>
        <path d="M40-50l7 8 14-16" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
    </g>
    <text x="320" y="236" text-anchor="middle" class="ht-label">똑같이!</text>
  </svg>`;

HOWTO_ART.rps = `<svg viewBox="0 0 420 260" class="howto-svg">
    <g class="ht-rps ht-rps-1">${svgHand('rock', 210, 120, 1.6)}</g>
    <g class="ht-rps ht-rps-2">${svgHand('rock', 210, 110, 1.6)}</g>
    <g class="ht-rps ht-rps-3">${svgHand('scissors', 210, 120, 1.6)}</g>
    <text x="90" y="236" text-anchor="middle" class="ht-label ht-w1">가위!</text>
    <text x="210" y="236" text-anchor="middle" class="ht-label ht-w2">바위!</text>
    <text x="330" y="236" text-anchor="middle" class="ht-label ht-w3">보!</text>
  </svg>`;

// ---------- 방식 고르기 그림 ----------
export const VARIANT_ART = {
  versus: `<svg viewBox="0 0 200 120">
    <rect x="18" y="30" width="62" height="54" rx="16" fill="#fff" stroke="${INK}" stroke-width="5"/>
    <rect x="28" y="40" width="42" height="30" rx="9" fill="#1D1830"/>
    <path d="M36 55q5-6 10 0M52 55q5-6 10 0" stroke="#5BE7FF" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M49 30V18" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><circle cx="49" cy="15" r="6" fill="#FF3D8B" stroke="${INK}" stroke-width="4"/>
    <text x="100" y="70" text-anchor="middle" class="va-vs">VS</text>
    ${svgHand('rock', 150, 62, 0.85)}
  </svg>`,
  streak: `<svg viewBox="0 0 200 120">
    <path d="M100 14c10 22 34 30 34 58a34 34 0 0 1-68 0c0-14 8-22 14-30 2 10 8 14 12 14-4-16 0-28 8-42z" fill="#FF8A00" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M100 56c6 10 16 14 16 26a16 16 0 0 1-32 0c0-8 6-12 9-16 1 4 4 6 6 6-1-6-1-11 1-16z" fill="#FFD400" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  </svg>`,
  lose: `<svg viewBox="0 0 200 120">
    <path d="M70 108V16" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
    <path d="M73 20c18-8 30 8 50 0s30-4 40 2v42c-10-6-22-8-40 0s-32-8-50 0z" fill="#fff" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M100 42q6-6 12 0M124 42q6-6 12 0M104 56q14-8 28 0" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
  </svg>`,
  mjp: `<svg viewBox="0 0 200 120">
    ${svgHand('rock', 40, 64, 0.62)}${svgHand('scissors', 100, 62, 0.62)}${svgHand('paper', 160, 64, 0.62)}
  </svg>`,
};

// ---------- 벽 통과 그림 ----------
// 벽 하나 (구멍은 진한 막대 인형). pose: 'hurray' | 'star' | 'tpose'
function svgWall(x, y, w, h, pose = 'hurray', color = '#7FD6FF', hole = INK) {
  const cx = x + w / 2, fy = y + h * 0.92, H = h * 0.72;
  const P = (px, py) => `${cx + px * H} ${fy + py * H}`;
  const arms = pose === 'tpose' ? `M${P(-0.11, -0.8)} L${P(-0.42, -0.8)} M${P(0.11, -0.8)} L${P(0.42, -0.8)}`
    : pose === 'star' ? `M${P(-0.1, -0.8)} L${P(-0.34, -1.04)} M${P(0.1, -0.8)} L${P(0.34, -1.04)}`
    : `M${P(-0.1, -0.8)} L${P(-0.24, -1.1)} M${P(0.1, -0.8)} L${P(0.24, -1.1)}`;
  const legs = pose === 'star' ? `M${P(-0.05, -0.5)} L${P(-0.2, -0.04)} M${P(0.05, -0.5)} L${P(0.2, -0.04)}`
    : `M${P(-0.05, -0.5)} L${P(-0.08, -0.04)} M${P(0.05, -0.5)} L${P(0.08, -0.04)}`;
  const sw = H * 0.13;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.05}" fill="${color}" stroke="${INK}" stroke-width="4"/>
    <path d="M${x} ${y + h * 0.33}H${x + w}M${x} ${y + h * 0.66}H${x + w}" stroke="rgba(255,255,255,.5)" stroke-width="3"/>
    <g stroke="${hole}" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M${P(0, -0.8)} L${P(0, -0.5)}" stroke-width="${sw * 1.5}"/>
      <path d="${arms} ${legs}" stroke-width="${sw}"/>
    </g>
    <circle cx="${cx}" cy="${fy - 0.93 * H}" r="${H * 0.1}" fill="${hole}"/>`;
}

HOWTO_ART.wall = `<svg viewBox="0 0 420 260" class="howto-svg">
    <g class="ht-wall">${svgWall(110, 30, 200, 200, 'hurray', '#FFB86B')}</g>
    <g class="ht-kid" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M210 120V160 M210 122L188 92 M210 122L232 92 M210 160L203 205 M210 160L217 205" stroke="${INK}" stroke-width="20"/>
      <path d="M210 120V160 M210 122L188 92 M210 122L232 92 M210 160L203 205 M210 160L217 205" stroke="#FFD400" stroke-width="12"/>
      <circle cx="210" cy="100" r="13" fill="#FFD400" stroke="${INK}" stroke-width="5"/>
    </g>
    <text x="210" y="252" text-anchor="middle" class="ht-label">구멍 모양대로!</text>
  </svg>`;

VARIANT_ART['wall.solo'] = `<svg viewBox="0 0 200 120">${svgWall(55, 12, 90, 96, 'hurray', '#FFB86B')}
    <text x="168" y="104" text-anchor="middle" class="va-vs" style="font-size:26px">10</text></svg>`;
VARIANT_ART['wall.make'] = `<svg viewBox="0 0 200 120">
    <rect x="18" y="40" width="58" height="42" rx="9" fill="#fff" stroke="${INK}" stroke-width="5"/>
    <circle cx="47" cy="61" r="11" fill="${INK}"/><circle cx="47" cy="61" r="5" fill="#2EC4FF"/>
    <rect x="30" y="32" width="18" height="10" rx="3" fill="${INK}"/>
    <path d="M86 61h18m-8-8 8 8-8 8" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${svgWall(112, 14, 72, 92, 'star', '#FFD29A')}</svg>`;
VARIANT_ART['wall.versus'] = `<svg viewBox="0 0 200 120">${svgWall(16, 16, 74, 88, 'tpose', '#FF9C9C')}${svgWall(110, 16, 74, 88, 'tpose', '#9CC2FF')}</svg>`;
VARIANT_ART['wall.coop'] = `<svg viewBox="0 0 200 120">
    <rect x="14" y="14" width="172" height="92" rx="5" fill="#C4F0B8" stroke="${INK}" stroke-width="4"/>
    <g>${svgWall(30, 14, 70, 92, 'hurray', 'none', '#FF4747').replace(/<rect[^>]*\/>/, '')}</g>
    <g>${svgWall(100, 14, 70, 92, 'star', 'none', '#2F7BFF').replace(/<rect[^>]*\/>/, '')}</g></svg>`;

// ---------- 권투 그림 ----------
function svgGlove(x, y, s, color = '#FF4747', flip = false) {
  return `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">
    <rect x="-22" y="16" width="44" height="22" rx="6" fill="#fff" stroke="${INK}" stroke-width="5"/>
    <ellipse cx="0" cy="0" rx="34" ry="30" fill="${color}" stroke="${INK}" stroke-width="5"/>
    <ellipse cx="26" cy="8" rx="11" ry="15" transform="rotate(-22 26 8)" fill="${color}" stroke="${INK}" stroke-width="5"/>
    <ellipse cx="-12" cy="-13" rx="11" ry="6" transform="rotate(-25 -12 -13)" fill="rgba(255,255,255,.45)"/>
  </g>`;
}
function svgPad(x, y, r, color = '#FFD400') {
  return `<circle cx="${x + 3}" cy="${y + 4}" r="${r}" fill="${INK}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${INK}" stroke-width="5"/>
    <circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${r * 0.25}" fill="#FF4747"/>`;
}
CARD_ART.box = `<svg viewBox="0 0 200 140">
    <path d="M10 46H190M10 66H190M10 86H190" stroke="#fff" stroke-width="5" opacity=".55"/>
    ${svgPad(146, 54, 26)}
    <path d="M124 34l8 8M168 30l-6 10M172 74l-10-4" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
    ${svgGlove(78, 72, 1.15, '#FF4747')}
  </svg>`;
HOWTO_ART.box = `<svg viewBox="0 0 420 260" class="howto-svg">
    ${svgPad(300, 110, 46)}
    <g class="ht-punch">${svgGlove(130, 120, 1.7, '#FF4747')}</g>
    <g class="ht-pow"><path d="M300 40l12 26 28-6-18 22 20 20-28-2-6 28-14-24-26 12 12-26-24-14 28-4z" fill="#FFD400" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></g>
    <text x="210" y="244" text-anchor="middle" class="ht-label">빠르게 뻗어서 팡!</text>
  </svg>`;

// 곰 복서 얼굴 (정면). band = 머리띠 색, mood: idle | angry | happy
function svgBear(x, y, s, band = '#FF4747', mood = 'idle') {
  const brow = mood === 'angry' ? 'M-24 -14l13 6M24 -14l-13 6' : 'M-22 -12l11 2M22 -12l-11 2';
  const mouth = mood === 'happy' ? 'M-9 21q9 8 18 0' : mood === 'angry' ? 'M-7 24h14' : 'M-6 22q6 4 12 0';
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <circle cx="-30" cy="-33" r="15" fill="#B07A45" stroke="${INK}" stroke-width="5"/><circle cx="-30" cy="-33" r="7" fill="#E8A0A0"/>
    <circle cx="30" cy="-33" r="15" fill="#B07A45" stroke="${INK}" stroke-width="5"/><circle cx="30" cy="-33" r="7" fill="#E8A0A0"/>
    <circle cx="0" cy="0" r="40" fill="#B07A45" stroke="${INK}" stroke-width="5"/>
    <path d="M-39 -15Q0 -36 39 -15L40 -6Q0 -27 -40 -6Z" fill="${band}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="0" cy="15" rx="20" ry="15" fill="#F2D7B0" stroke="${INK}" stroke-width="4"/>
    <ellipse cx="0" cy="8" rx="7" ry="5" fill="${INK}"/>
    <circle cx="-15" cy="-2" r="4.5" fill="${INK}"/><circle cx="15" cy="-2" r="4.5" fill="${INK}"/>
    <path d="${brow}" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="${mouth}" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  </g>`;
}
const svgBurst = (x, y, r, color = '#FFD400') => `<path d="${Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2, rr = i % 2 ? r * 0.5 : r;
  return `${i ? 'L' : 'M'}${(x + Math.cos(a) * rr).toFixed(1)} ${(y + Math.sin(a) * rr).toFixed(1)}`;
}).join('')}Z" fill="${color}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;

VARIANT_ART['box.mitt'] = `<svg viewBox="0 0 200 120">
    ${svgPad(134, 54, 30)}
    <path d="M110 22l7 9M168 20l-6 10M176 66l-10-3" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
    ${svgGlove(62, 70, 1, '#FF4747')}</svg>`;
VARIANT_ART['box.fight'] = `<svg viewBox="0 0 200 120">
    ${svgBear(134, 64, 1, '#2F7BFF', 'angry')}
    ${svgGlove(56, 74, 0.9, '#FF4747')}
    <text x="96" y="30" text-anchor="middle" class="va-vs" style="font-size:24px">VS</text></svg>`;
VARIANT_ART['box.mitt2'] = `<svg viewBox="0 0 200 120">
    ${svgPad(54, 40, 20)}${svgPad(146, 40, 20)}
    ${svgGlove(44, 86, 0.62, '#FF4747')}${svgGlove(156, 86, 0.62, '#2F7BFF', true)}
    <path d="M100 12V108" stroke="#fff" stroke-width="4" stroke-dasharray="8 7" opacity=".6"/></svg>`;
VARIANT_ART['box.duel'] = `<svg viewBox="0 0 200 120">
    ${svgBear(42, 66, 0.72, '#FF4747', 'angry')}${svgBear(158, 66, 0.72, '#2F7BFF', 'angry')}
    ${svgBurst(100, 52, 22)}
    ${svgGlove(84, 70, 0.55, '#FF4747')}${svgGlove(116, 70, 0.55, '#2F7BFF', true)}</svg>`;

HOWTO_ART['box.fight'] = `<svg viewBox="0 0 420 260" class="howto-svg">
    ${svgBear(290, 108, 1.55, '#2F7BFF', 'happy')}
    <g class="ht-punch">${svgGlove(120, 136, 1.5, '#FF4747')}</g>
    <g class="ht-pow">${svgBurst(268, 112, 40, '#FFD400')}</g>
    <text x="210" y="244" text-anchor="middle" class="ht-label">가드를 내리면 펀치!</text>
  </svg>`;
HOWTO_ART['box.duel'] = `<svg viewBox="0 0 420 260" class="howto-svg">
    ${svgBear(86, 110, 1.15, '#FF4747', 'angry')}${svgBear(334, 110, 1.15, '#2F7BFF', 'angry')}
    <g class="ht-punch ht-punch-a">${svgGlove(150, 124, 1, '#FF4747')}</g>
    <g class="ht-punch-r">${svgGlove(270, 124, 1, '#2F7BFF', true)}</g>
    <text x="210" y="244" text-anchor="middle" class="ht-label">많이 뻗는 사람이 승리!</text>
  </svg>`;

// ---------- 댄스 게임 방법 그림 ----------
function svgDancer(x, y, s, arms, color = '#FFD400', shirt = '#FF3D8B') {
  // arms: [[어깨→팔꿈치 dx,dy],[팔꿈치→손 dx,dy]] 오른팔, 왼팔
  const [[r1, r2], [l1, l2]] = arms;
  const sh = { r: [-16, -40], l: [16, -40] };
  const pt = (o, d) => [o[0] + d[0], o[1] + d[1]];
  const re = pt(sh.r, r1), rw = pt(re, r2), le = pt(sh.l, l1), lw = pt(le, l2);
  const line = (pts, c, w) => `<path d="M${pts.map(p => p.join(' ')).join(' L')}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    ${line([[-8, 0], [-14, 34], [-16, 64]], INK, 16)}${line([[8, 0], [14, 34], [16, 64]], INK, 16)}
    ${line([[-8, 0], [-14, 34], [-16, 64]], '#2F7BFF', 10)}${line([[8, 0], [14, 34], [16, 64]], '#2F7BFF', 10)}
    <path d="M-17 -42 L17 -42 L10 2 L-10 2 Z" fill="${shirt}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    ${line([sh.r, re, rw], INK, 13)}${line([sh.r, re, rw], color, 7)}
    ${line([sh.l, le, lw], INK, 13)}${line([sh.l, le, lw], color, 7)}
    <circle cx="0" cy="-60" r="16" fill="${color}" stroke="${INK}" stroke-width="5"/>
    <circle cx="-6" cy="-60" r="2.6" fill="${INK}"/><circle cx="6" cy="-60" r="2.6" fill="${INK}"/>
    <path d="M-5 -53 q5 4 10 0" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </g>`;
}
HOWTO_ART.dance = `<svg viewBox="0 0 420 260" class="howto-svg">
    <rect x="22" y="24" width="160" height="196" rx="16" fill="#3A1E5C" stroke="${INK}" stroke-width="5"/>
    ${svgDancer(102, 150, 1.05, [[[-20, -16], [-6, -24]], [[18, 14], [14, 14]]], '#FFD9B0')}
    <text x="102" y="210" text-anchor="middle" class="ht-label" style="font-size:18px;fill:#fff">아바타</text>
    <path d="M196 122h30m-10-12 12 12-12 12" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="240" y="24" width="160" height="196" rx="16" fill="#2B2540" stroke="${INK}" stroke-width="5"/>
    ${svgDancer(320, 150, 1.05, [[[-20, -16], [-6, -24]], [[18, 14], [14, 14]]], '#FFD400', '#5BE7FF')}
    <text x="320" y="66" text-anchor="middle" class="ht-label" style="font-size:26px;fill:#FFD400">PERFECT</text>
    <text x="210" y="252" text-anchor="middle" class="ht-label">거울처럼 따라 춰요!</text>
  </svg>`;
