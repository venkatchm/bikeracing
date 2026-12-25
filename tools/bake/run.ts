// BAKE_DIR=<dir with downloads> node tools/bake/run.ts <model|sun> <yaw> <port>. One model per process so several can run side by side.
import { chromium } from '@playwright/test'; import { writeFileSync } from 'node:fs'; import { createServer } from 'vite';
const dir = process.env.BAKE_DIR!, [what, yaw = '0', port = '5201'] = process.argv.slice(2); const log = (...a: unknown[]) => console.log(what, ((performance.now() / 1000) | 0) + 's', ...a);
setTimeout(() => { log('TIMEOUT'); process.exit(2); }, 28000).unref();
const srv = await createServer({ server: { port: +port }, cacheDir: `node_modules/.vite-bake-${port}`, optimizeDeps: { include: ['@babylonjs/core', '@babylonjs/loaders/glTF'] } }); await srv.listen();
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu'] }); const p = await b.newPage(); p.on('console', (m) => log(m.type(), m.text().slice(0, 200))); p.on('pageerror', (e) => log('ERR', e.message.slice(0, 200)));
await p.goto(`http://localhost:${port}/tools/bake/bake.html?dir=${dir}`); await p.waitForFunction('window.ready'); log('page ready');
if (what === 'sun') log(JSON.stringify(await p.evaluate('sun()'))); else { const r: any = await p.evaluate(`bake('${what}',${yaw})`); writeFileSync(`${dir}/bake_${what}_${Math.round(+yaw * 10)}.png`, Buffer.from(r.png.split(',')[1], 'base64')); log('h', r.h.toFixed(1), 'w', r.w.toFixed(1)); }
await b.close(); await srv.close(); process.exit(0);
