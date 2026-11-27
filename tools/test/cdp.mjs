// =============================================================
//  자동 시험 도구: 화면 없는 크롬(맥) 또는 엣지(윈도우)로 게임을 열어
//  steps.json에 적힌 대로 움직이고 결과와 스크린숏을 남겨요.
//  사용: node tools/test/cdp.mjs tools/test/smoke.json 결과폴더
//   - 먼저 로컬 서버를 켜 두세요 (node tools/serve.mjs 8000)
//   - 가짜 카메라(줄무늬 화면)를 켜요. 카메라 없이 하려면 NOCAM=1
//   - 브라우저 위치가 다르면 BROWSER=경로
//  steps: { nav, wait } / { eval: "자바스크립트", label, after } / { shot: "이름" } / { sleep } / { size: [w,h] } / { media: "dark" }
//  디버그 모드(?debug=1)에서는 window.__game 으로 상태를 볼 수 있어요.
// =============================================================
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const [, , stepsFile, outDirArg] = process.argv;
if (!stepsFile) { console.log('사용: node tools/test/cdp.mjs steps.json 결과폴더'); process.exit(1); }
const outDir = resolve(outDirArg || 'test-out');
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
mkdirSync(outDir, { recursive: true });

const CANDIDATES = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  win32: ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
};
const exe = process.env.BROWSER || (CANDIDATES[process.platform] || []).find(p => existsSync(p));
if (!exe) { console.log('크롬이나 엣지를 찾지 못했어요. BROWSER=브라우저경로 로 알려 주세요.'); process.exit(1); }

const port = 9333;
const br = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${outDir}/_profile`, '--window-size=1280,720',
  ...(process.env.NOCAM ? [] : ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']), '--autoplay-policy=no-user-gesture-required',
  '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list;
for (let i = 0; i < 150; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch { /* 아직 */ } await sleep(200); }
if (!list) { console.log('브라우저를 켜지 못했어요'); br.kill(); process.exit(1); }
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0;
const pend = new Map();
const logs = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[${m.params.type}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exception] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const results = [];
for (const s of steps) {
  if (s.nav) { await send('Page.navigate', { url: s.nav }); await sleep(s.wait ?? 1500); }
  if (s.eval) {
    const r = await send('Runtime.evaluate', { expression: s.eval, awaitPromise: true, returnByValue: true });
    results.push({ step: s.label || s.eval.slice(0, 50), value: r.result?.result?.value, error: r.result?.exceptionDetails?.exception?.description });
    if (s.after) await sleep(s.after);
  }
  if (s.media) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: s.media }] });
  if (s.size) await send('Emulation.setDeviceMetricsOverride', { width: s.size[0], height: s.size[1], deviceScaleFactor: 1, mobile: false });
  if (s.sleep) await sleep(s.sleep);
  if (s.shot) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${outDir}/${s.shot}.png`, Buffer.from(r.result.data, 'base64'));
    results.push({ shot: `${outDir}/${s.shot}.png` });
  }
}
console.log(JSON.stringify({ results, logs: logs.filter(l => !/XNNPACK|gl_context|Graph successfully|NORM_RECT/.test(l)).slice(-40) }, null, 1));
ws.close();
br.kill();
process.exit(0);
