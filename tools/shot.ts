// node tools/shot.ts <outDir> <name=js> ...   Runs JS in the live game (window.__apex as a), then screenshots. Options via env: W,H,Q (query),TOUCH.
import { chromium, webkit } from '@playwright/test';
const [out, ...jobs] = process.argv.slice(2), W = +(process.env.W ?? 1280), H = +(process.env.H ?? 720);
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 55000).unref();
const b = process.env.WK ? await webkit.launch() : await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH, deviceScaleFactor: +(process.env.DPR ?? 1) });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
await p.goto(`${process.env.URL ?? 'http://localhost:5199'}/${process.env.Q ?? ''}`); await p.waitForFunction('window.__ready', null, { timeout: 40000 });
for (const j of jobs) { const i = j.indexOf('='), name = j.slice(0, i); await p.evaluate(`(async()=>{const a=window.__apex;const wait=(ms)=>new Promise(r=>setTimeout(r,ms));${j.slice(i + 1)}})()`); await p.waitForTimeout(250); await p.screenshot({ path: `${out}/${name}.png` }); }
console.log(JSON.stringify(await p.evaluate('window.__apex.perf()'))); await b.close(); process.exit(0);
