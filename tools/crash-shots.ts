// node tools/crash-shots.ts <outDir>: throws the bike on its side in Portone and photographs the fall.
import { chromium } from '@playwright/test'; const out = process.argv[2]; setTimeout(() => process.exit(2), 50000).unref();
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 640, height: 440 } }); p.on('pageerror', (e) => console.log(e.message)); await p.goto('http://localhost:5199/'); await p.waitForFunction('window.__ready');
await p.evaluate(`(()=>{const a=__apex;a.game.cls='pro';a.teleport('Portone',60);a.game.session.bike.assists.leanLimit=false;a.setInput({steer:1,throttle:1,brakeF:.8})})()`); await p.waitForFunction('__apex.game.session.bike.st.crash>0', null, { timeout: 15000 });
for (let i = 0; i < 3; i++) { await p.waitForTimeout(i ? 350 : 120); await p.screenshot({ path: `${out}/crash${i}.png` }); } await b.close(); process.exit(0);
