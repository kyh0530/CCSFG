// manual_shots.mjs – 화면 안내서(frontend/public/manual/quick.html) 그림 자동 촬영  [CCSFG 2026-11-18 사용자 지시]
//  헤드리스 Edge(CDP)로 로컬(5173) 에 CCSFG 로그인 → 기본 매장 한식사업부(SH002)·서현궁(SH2018) → 화면마다 열고 [조회]만 눌러
//  화면 영역을 frontend/public/manual/shots/<메뉴ID>.png 로 저장. 저장·삭제 버튼은 누르지 않음, 안내 창은 Esc(=취소)로 닫음.
//  실행(로컬 8000·5173 이 떠 있을 때, 저장소 루트): node docs/tools/manual_shots.mjs <임시폴더> [메뉴ID,메뉴ID…]
//  끝나면 node frontend/scripts/gen-manual-menu.mjs (또는 npm run dev) — menu-status.json 에 shot 반영. 고객 화면은 기본 가림 상태로 찍힘
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { spawn } from 'child_process';
const ROOT = 'E:/PROJECTS/CCSFG/frontend';
const OUT = ROOT + '/public/manual/shots';
const SP = process.argv[2];
const only = process.argv[3] ? process.argv[3].split(',') : null;
const env = readFileSync('E:/PROJECTS/CCSFG/backend/.env', 'utf8').replace(/^\uFEFF/, '');
const PW = (env.match(/^WEBCC_MASTER_PASSWORD=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, '') || 'cube!@##';
const d = JSON.parse(readFileSync(ROOT + '/public/manual/menu-status.json', 'utf8'));
const hidden = new Set(d.menus.filter(m => m.top && m.envNote).map(m => m.id));
let list = d.menus.filter(m => !m.top && m.ok && !m.unused && !hidden.has(m.parent));
if (only) list = list.filter(m => only.includes(m.id));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', '--disable-gpu', '--remote-debugging-port=9333', `--user-data-dir=${SP}/shot/prof`, '--window-size=1600,950', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 40 && !ws; i++) { await sleep(500); try { const t = await (await fetch('http://127.0.0.1:9333/json')).json(); const p = t.find(x => x.type === 'page'); if (p) ws = p.webSocketDebuggerUrl; } catch {} }
const sock = new WebSocket(ws); await new Promise(r => sock.onopen = r);
let seq = 0; const pend = new Map();
sock.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const id = ++seq; pend.set(id, r); sock.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 950, deviceScaleFactor: 1, mobile: false });
const go = async (url) => { await send('Page.navigate', { url }); await sleep(2500); };
await go('http://localhost:5173/ccsfg/');
const login = await ev(`(async()=>{const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'CCSFG',password:${JSON.stringify(PW)}})});
 const me=await (await fetch('/api/auth/me',{credentials:'include'})).json();
 sessionStorage.setItem('ccsfg_prefShop',JSON.stringify({h_id:'SHINHWA',s_id:'SH002',b_id:'',shop_id:'SH2018',username:me.username||'',cc_id:me.cc_id||''}));
 return r.status})()`);
console.log('login', login);
const vis = `[...document.querySelectorAll('.page-content')].find(x=>x.offsetParent!==null)`;
const res = [];
for (const m of list) {
  await ev(`sessionStorage.setItem('ccsfg_openTabs',JSON.stringify([{id:${JSON.stringify(m.id)},name:${JSON.stringify(m.nm)}}]));sessionStorage.setItem('ccsfg_activeTab',${JSON.stringify(m.id)});1`);
  await go('http://localhost:5173/ccsfg/');
  for (let i = 0; i < 20; i++) { if (await ev(`!!(${vis})`)) break; await sleep(500); }
  await sleep(2500);
  // 조회만: 툴바 [조회] → 없으면 글자가 정확히 '조회' 인 버튼 (저장·삭제는 누르지 않음)
  const clicked = await ev(`(()=>{const pc=${vis};if(!pc)return 'nopage';
    let b=pc.querySelector('button.toolbar-btn.search:not([disabled])');
    if(!b)b=[...pc.querySelectorAll('button:not([disabled])')].find(x=>x.innerText.trim().replace(/\s/g,'')==='조회');
    if(!b)return 'nobtn';b.click();return 'ok'})()`);
  await sleep(1200);
  for (let i = 0; i < 50; i++) { if (!(await ev(`(${vis})?.innerText.includes('조회 중...')`))) break; await sleep(500); }
  await sleep(1500);
  const msg = await ev(`(()=>{const t=document.body.innerText;const m=t.match(/(💬 확인해 주세요|💡 안내|ℹ️ 알림)[\s\S]{0,120}/);return m?m[0].replace(/\s+/g,' '):''})()`);
  // 안내 창(자료 없음·건수 많음 등)은 Esc 로 닫고 찍는다 (확인 창도 Esc = 취소 — 실행되지 않음)
  for (let i = 0; i < 2; i++) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(400);
  }
  const rect = await ev(`(()=>{const r=(${vis})?.getBoundingClientRect();return r?{x:r.x,y:r.y,width:Math.min(r.width,innerWidth-r.x),height:Math.min(r.height,innerHeight-r.y)}:null})()`);
  if (!rect) { res.push([m.id, m.nm, 'nopage']); console.log(m.id, 'nopage'); continue; }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...rect, scale: 1 } });
  writeFileSync(`${OUT}/${m.id}.png`, Buffer.from(shot.result.data, 'base64'));
  res.push([m.id, m.nm, clicked, msg]); console.log(m.id, m.nm, clicked, msg);
}
writeFileSync(`${SP}/shot/result.json`, JSON.stringify(res, null, 1));
await ev(`fetch('/api/auth/logout',{method:'POST',credentials:'include'}).then(()=>1).catch(()=>0)`);
sock.close(); edge.kill(); process.exit(0);
