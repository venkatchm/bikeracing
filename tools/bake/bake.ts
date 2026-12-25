// Renders CC0 tree models to transparent billboards and finds the sun in the sky image. Run by tools/bake/run.ts.
import '@babylonjs/loaders/glTF'; import { Engine, Scene, ArcRotateCamera, HDRCubeTexture, DirectionalLight, Vector3, Color4, SceneLoader, Camera } from '@babylonjs/core';
const dir = new URLSearchParams(location.search).get('dir')!;
const canvas = document.getElementById('c') as HTMLCanvasElement, engine = new Engine(canvas, true, { preserveDrawingBuffer: true, premultipliedAlpha: false });
(window as any).sun = async () => { const im = new Image(); im.src = `/@fs${dir}/sky4k.jpg`; await im.decode(); const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!; x.drawImage(im, 0, 0, 1024, 512); const d = x.getImageData(0, 0, 1024, 512).data; let sx = 0, sy = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 762) { const p = i / 4; sx += p % 1024; sy += Math.floor(p / 1024); n++; } const px = (y: number) => [...x.getImageData(300, y, 1, 1).data].slice(0, 3); return { u: sx / n / 1024, v: sy / n / 512, n, horizon: px(254), mid: px(180) }; };
(window as any).bake = async (name: string, yaw: number) => {
  const scene = new Scene(engine); scene.clearColor = new Color4(0, 0, 0, 0); scene.environmentTexture = new HDRCubeTexture(`/@fs${dir}/sky_1k.hdr`, scene, 256, false, true, false, true); scene.environmentIntensity = 0.75;
  console.log('import'); const r = await SceneLoader.ImportMeshAsync('', `/@fs${dir}/models/${name}/`, `${name}.gltf`, scene); r.meshes[0].rotation = new Vector3(0, yaw, 0);
  const sun = new DirectionalLight('s', new Vector3(-0.5, -0.8, 0.45), scene); sun.intensity = 2.6; r.meshes[0].computeWorldMatrix(true);
  const b = r.meshes[0].getHierarchyBoundingVectors(true), h = b.max.y - b.min.y, w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z), half = Math.max(h, w) / 2;
  const cam = new ArcRotateCamera('c', -Math.PI / 2, Math.PI / 2 - 0.06, half * 8, new Vector3((b.min.x + b.max.x) / 2, b.min.y + half, (b.min.z + b.max.z) / 2), scene); cam.mode = Camera.ORTHOGRAPHIC_CAMERA; cam.orthoLeft = -half; cam.orthoRight = half; cam.orthoTop = half; cam.orthoBottom = -half; cam.maxZ = half * 30;
  for (const m of scene.materials as any[]) { m.backFaceCulling = false; if (m.albedoTexture?.hasAlpha || m.needAlphaBlending?.() || m.needAlphaTesting?.()) { m.transparencyMode = 1; m.alphaCutOff = 0.35; } }
  console.log('loaded', scene.meshes.length, b.min.y, h, w); for (let i = 0; i < 60; i++) { scene.render(); await new Promise((r) => setTimeout(r, 50)); if (i > 10 && scene.isReady()) break; } console.log('scene ready', scene.isReady(), scene.environmentTexture?.isReady());
  scene.render(); const png = canvas.toDataURL('image/png'); scene.dispose(); return { png, h, w, half };
};
(window as any).ready = true;
