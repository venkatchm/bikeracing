// node tools/look.ts <outDir> <side|quarter|front|rear|close> <lean> [tuck] [brake]: a still of the bike and rider in one pose, for checking the model.
import { chromium } from '@playwright/test';
const [out, views, poses] = process.argv.slice(2);
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 58000).unref();
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 620 } });
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 500)));
await p.goto((process.env.URL ?? 'http://localhost:5199') + '/' + (process.env.Q ?? '')); await p.waitForFunction('window.__ready', null, { timeout: 40000 });
await p.addStyleTag({ content: '#hud,#screens,#dev{display:none!important}' });
for (const pose of poses.split(',')) for (const v of views.split(',')) {
  const [lean, tuck = 0, brake = 0] = pose.split('/').map(Number);
  await p.evaluate(`(()=>{const a=window.__apex,g=a.game;g.mode='ride';a.freeze(true);if(!g.lookSet){a.teleport('${process.env.AT ?? 'Belvedere'}',300);g.lookSet=1}a.freeze(true);const st=g.session.bike.st;Object.assign(st,{lean:${lean},tuck:${tuck},brakeF:${brake},steer:${lean}*-0.04});Object.assign(g.prev,st);
    g.present=()=>{const V=g.view;V.bike.update(st,0,true);V.bike.setHelmetView(false);if(V.shadow)V.sun.position.set(st.x-V.down.x*18,V.bike.groundY+.4-V.down.y*18,st.z-V.down.z*18);const c=V.cam,y=st.yaw,A={side:[1.571,2.6,.75,.72],left:[-1.571,2.6,.75,.72],quarter:[.65,2.7,1.05,.72],front:[0,3,.95,.75],rear:[Math.PI*.86,3,1.5,.75],close:[.95,1.35,1.25,1],top:[1.2,1.6,2.4,.9],back:[Math.PI,1.95,1.32,.88],near:[Math.PI,1.5,1.5,1.0],back2:[Math.PI*.8,1.9,1.5,.95]}['${v}'],q=y+A[0];c.position.set(st.x+Math.sin(q)*A[1],V.bike.groundY+A[2],st.z+Math.cos(q)*A[1]);const dx=st.x-c.position.x,dy=V.bike.groundY+A[3]-c.position.y,dz=st.z-c.position.z,yaw=Math.atan2(dx,dz),pit=-Math.atan2(dy,Math.hypot(dx,dz));c.rotationQuaternion.copyFrom(c.rotationQuaternion.constructor.RotationYawPitchRoll(yaw,pit,0));c.fov=.72;c.minZ=.05;V.blurK=0;};})()`);
  await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${v}_${pose.replaceAll('/', '-')}.png` });
}
console.log(JSON.stringify(await p.evaluate('window.__apex.perf()'))); await b.close(); process.exit(0);
