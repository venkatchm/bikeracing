// Frame times in the thick of a ten-bike race, from the start into turn one, with vsync off, so headroom is visible. One run at a time: parallel runs would distort each other. Writes reports/perf-desktop.json.
import { chromium } from '@playwright/test'; import { writeFileSync } from 'node:fs';
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 80000).unref();
const out: any[] = []; const cases = [['high', 1920, 1080, 1], ['high', 1512, 982, 2], ['medium', 1920, 1080, 1], ['low', 1920, 1080, 1]] as const;
for (const [tier, w, h, dpr] of cases) {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] }), p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage();
  await p.addInitScript((q) => localStorage.setItem('apexline.v1.settings', JSON.stringify({ quality: q, volume: 0 })), tier); await p.goto(process.env.URL ?? 'http://localhost:5199/'); await p.waitForFunction('window.__ready');
  await p.evaluate(`(()=>{const a=window.__apex;a.race({rivals:9,laps:3,skill:'quick',seed:5});a.autopilot(.88);for(let k=0;k<240*8;k++)a.game.simStep({steer:0,throttle:0,brakeF:0,brakeR:0,up:false,down:false})})()`); await p.waitForTimeout(1500); await p.evaluate('window.__apex.resetPerf()'); await p.waitForTimeout(9000); const f = await p.evaluate('window.__apex.perf()') as any; out.push({ tier, viewport: `${w}x${h}@${dpr}`, rendered: f.size.join('x'), scale: f.scale, frames: f.n, p50: f.p50, p95: f.p95, p99: f.p99, cpuMs: f.cpu, tris: f.tris, meshes: f.meshes, gpu: f.gpu }); await b.close();
}
writeFileSync('reports/perf-desktop.json', JSON.stringify(out, null, 1)); console.table(out.map(({ gpu, ...r }) => r)); console.log(out[0].gpu); process.exit(0);
