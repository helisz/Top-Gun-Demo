import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function getBuildVersion(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = now.getFullYear();
  const m = pad(now.getMonth() + 1);
  const d = pad(now.getDate());
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  return `v${y}.${m}.${d}.${hh}${mm}`;
}

export default defineConfig({
  base: '/Top-Gun-Demo/',
  plugins: [react()],
  define: {
    __BUILD_VERSION__: JSON.stringify(getBuildVersion()),
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          postfx: ['postprocessing', 'n8ao'],
        },
      },
    },
  },
});
