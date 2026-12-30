import { defineConfig } from 'vite';

// The speech engine is a native add-on: it must stay outside the bundle and be
// copied into the package and unpacked from the asar (see forge.config.mts).
// https://vitejs.dev/config
export default defineConfig({
  build: {
    rollupOptions: {
      external: ['sherpa-onnx-node'],
    },
  },
});
