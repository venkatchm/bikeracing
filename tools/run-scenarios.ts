// node tools/run-scenarios.ts [filter]: runs the catalogue over worker threads, writes reports/scenarios.json and reports/failures/*.json
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { SCENARIOS } from '../verification/scenarios.ts'; import { CRITERIA } from '../verification/criteria.ts';
if (!isMainThread) {
  for (let i = workerData.k; i < SCENARIOS.length; i += workerData.n) { const s = SCENARIOS[i]; if (!s.id.includes(workerData.filter)) continue; const t0 = performance.now(); let o; try { o = s.run(); } catch (e) { o = { fails: ['threw: ' + (e as Error).message], metrics: {} }; } parentPort!.postMessage({ i, id: s.id, group: s.group, ms: Math.round(performance.now() - t0), ...o }); }
} else {
  const filter = process.argv[2] ?? '', n = 6, res: any[] = [], t0 = Date.now();
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise<void>((ok, bad) => { const w = new Worker(new URL(import.meta.url), { workerData: { k, n, filter } }); w.on('message', (m) => res.push(m)); w.on('exit', () => ok()); w.on('error', bad); })));
  res.sort((a, b) => a.i - b.i); const dir = 'reports/failures'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const bad = res.filter((r) => r.fails.length), groups: Record<string, [number, number]> = {};
  for (const r of res) { const g = (groups[r.group] ??= [0, 0]); g[1]++; if (!r.fails.length) g[0]++; }
  for (const r of bad) { console.log('FAIL', r.id, r.fails.slice(0, 3).join(' | ')); if (r.run) writeFileSync(`${dir}/${r.id.replace(/\//g, '__')}.json`, JSON.stringify({ ...r.run, note: `${r.id}: ${r.fails.join('; ')}` })); }
  if (!filter) writeFileSync('reports/scenarios.json', JSON.stringify({ when: new Date().toISOString(), total: res.length, passed: res.length - bad.length, groups, results: res.map(({ run, i, ...r }) => r) }, null, 1));
  console.log(Object.entries(groups).map(([k, [a, b]]) => `${k} ${a}/${b}`).join('  ')); console.log(`${res.length - bad.length}/${res.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (!filter && res.length < CRITERIA.minScenarios) { console.log('too few scenarios'); process.exitCode = 1; } if (bad.length) process.exitCode = 1;
}
