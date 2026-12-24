import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import brand from '../../packages/core/src/brand.json' with { type: 'json' }

export default defineConfig({
  base: './',
  plugins: [
    react(),
    { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', brand.name) },
  ],
})
