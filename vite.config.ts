import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  plugins: [
    react(),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/tesseract.js/dist/worker.min.js', dest: 'ocr', rename: { stripBase: true } },
        { src: 'node_modules/tesseract.js-core/*', dest: 'ocr/core', rename: { stripBase: true } },
        { src: 'node_modules/@tesseract.js-data/chi_sim/4.0.0/chi_sim.traineddata.gz', dest: 'ocr/lang', rename: { stripBase: true } },
      ],
    }),
  ],
  build: {
    chunkSizeWarningLimit: 600,
  },
})
