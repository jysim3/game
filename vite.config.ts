import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Connect, type Plugin } from 'vite'

// index.html is the static homepage; rooms.html is the React app and answers
// every other route, as dist/_redirects does on Netlify.
const toRooms: Connect.NextHandleFunction = (req, _res, next) => {
  const path = (req.url ?? '/').split('?')[0]
  const isPage = req.headers.accept?.includes('text/html') && !/\.\w+$/.test(path)
  if (isPage && path !== '/') {
    const page = `${path.replace(/\/$/, '')}/index.html`
    req.url = existsSync(resolve('public', `.${page}`)) ? page : '/rooms.html'
  }
  next()
}

const roomsFallback: Plugin = {
  name: 'rooms-fallback',
  configureServer: (server) => void server.middlewares.use(toRooms),
  configurePreviewServer: (server) => void server.middlewares.use(toRooms),
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), roomsFallback],
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'rooms.html'] } },
})
