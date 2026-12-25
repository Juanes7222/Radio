import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'
import { devRouteSeoPlugin, perRouteSeoPlugin } from './vite/seoPlugin'

// Backend the dev server forwards to when the app calls its own origin.
// Overridable so the frontend can run against a remote backend without
// turning every browser request into a cross-origin one (no CORS, no
// third-party cookie restrictions, SSE and WebSocket keep working).
const DEFAULT_PROXY_TARGET = 'http://localhost:3000'

function resolveProxyTarget(env: Record<string, string>): string {
  const configured = (env.VITE_API_PROXY_TARGET ?? '').trim()
  const base = (env.VITE_API_BASE_URL ?? '').trim()
  const target = configured || base || DEFAULT_PROXY_TARGET

  if (!/^https?:\/\/[^/\s]+/.test(target)) {
    throw new Error(
      `Invalid dev proxy target: "${target}". Set VITE_API_PROXY_TARGET to an absolute URL (e.g. https://api.example.com), or leave it empty to use ${DEFAULT_PROXY_TARGET}.`,
    )
  }

  return target.replace(/\/+$/, '')
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname), "")
  const backendTarget = resolveProxyTarget(env)

  if (command === 'serve') {
    console.log(`[vite] API dev proxy -> ${backendTarget}`)
  }

  // Same routing contract for `vite dev` and `vite preview`, so a preview run
  // against a remote backend behaves like production: the app keeps calling
  // its own origin and the proxy performs the cross-origin hop once.
  const proxy = {
    '/admin-api': { target: backendTarget, changeOrigin: true },
    '/api': { target: backendTarget, changeOrigin: true },
    '/live-status': { target: backendTarget, changeOrigin: true },
    '/live-relay': { target: backendTarget, changeOrigin: true, ws: true },
  }

  return {
    base: '/',
    // kimi-plugin-inspect-react injects a `code-path` attribute into every JSX
    // element. That is only useful while developing, so keep it out of the
    // production bundle to save bytes and avoid leaking local file paths.
    plugins: [react(), ...(command === 'serve' ? [inspectAttr()] : []), perRouteSeoPlugin(), devRouteSeoPlugin()],
    resolve: {
      // Workspace packages shared with the mobile app (e.g. @radio/api) resolve
      // react to the root's 19.0.0 copy, which differs from this app's 19.2.8.
      // Without dedupe, both copies end up in the bundle and hooks break with
      // "Cannot read properties of null (reading 'useState')".
      dedupe: ['react', 'react-dom'],
      alias: {
        "@": path.resolve(__dirname, "./src"),
        '@assets': path.resolve(__dirname, '../../packages/assets'),
        '@api': path.resolve(__dirname, '../../packages/api/src'),
        '@types': path.resolve(__dirname, '../../packages/types/src'),
      },
    },
    server: {
      proxy,
    },
    preview: {
      port: 4173,
      proxy,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return
            // Resolve the top-level package name (handles @scope/pkg too).
            // Only leaf packages are split out: they import React at most, so
            // they can never create a circular chunk. Everything else shares a
            // single vendor chunk, which keeps the chunk graph acyclic.
            const segments = id.split('/node_modules/').pop()!.split('/')
            const pkg = segments[0].startsWith('@') ? `${segments[0]}/${segments[1]}` : segments[0]
            // The command palette consumes Radix and belongs to the lazy admin layout.
            if (pkg === 'cmdk') return 'admin-command'
            if (pkg === 'framer-motion' || pkg === 'motion' || pkg === 'motion-dom' || pkg === 'motion-utils') return 'vendor-motion'
            if (pkg === 'lucide-react' || pkg === '@icons-pack/react-simple-icons') return 'vendor-icons'
            if (pkg === '@radix-ui/primitives' || pkg.startsWith('@radix-ui/')) return 'vendor-radix'
            if (pkg.startsWith('@floating-ui/')) return 'vendor-floating'
            if (pkg === 'react-router' || pkg === 'react-router-dom') return 'vendor-router'
            if (pkg === 'react' || pkg === 'react-dom' || pkg === 'scheduler') return 'vendor-react'
            if (pkg === 'axios') return 'vendor-http'
            if (pkg === 'date-fns') return 'vendor-date'
            // Admin-only heavy deps: Firebase is only used by the admin login,
            // recharts only by the admin dashboard chart. Isolating them keeps
            // them out of the generic vendor chunk that the public entry
            // preloads, so they load only when an admin route is visited.
            if (pkg === 'firebase' || pkg.startsWith('@firebase/')) return 'vendor-firebase'
            if (['recharts', 'recharts-scale', 'victory-vendor', 'react-smooth', 'lodash', 'decimal.js-light'].includes(pkg)
              || pkg.startsWith('d3-')) return 'vendor-charts'
            return 'vendor'
          },
        },
      },
    },
  }
})
