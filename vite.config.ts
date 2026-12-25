import { defineConfig } from 'vite';
export default defineConfig({
  base: './', server: { port: 5199, fs: { allow: ['.', process.env.BAKE_DIR ?? '.'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, sourcemap: false },
});
