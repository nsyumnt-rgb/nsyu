import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// One id per build. It is baked into the app and written to version.json, so
// an open tab can notice that a newer version has been deployed.
const BUILD_ID = process.env.GITHUB_SHA?.slice(0, 12) || `local-${Date.now().toString(36)}`

function versionFile(): Plugin {
  return {
    name: 'nsyu-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: BUILD_ID, builtAt: new Date().toISOString() }),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), versionFile()],
  // nsyu.in serves the app at the domain root. Absolute '/assets/...' paths
  // keep deep links like nsyu.in/market/search working; './' made them load
  // /market/assets/... (an HTML page) and the page stayed blank.
  base: '/',
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_ID),
  },
  build: {
    // File names carry a content hash (assets/name-[hash].js), so a changed
    // file always gets a new name and old cached copies are never reused.
    rollupOptions: {
      output: {
        // React and the router change far less often than the app; keeping
        // them in their own file lets returning visitors reuse it after a deploy.
        manualChunks(id: string) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/.test(id)) return 'vendor-react'
          if (/[\\/]node_modules[\\/](axios|zustand)[\\/]/.test(id)) return 'vendor-lib'
          return undefined
        },
      },
    },
  },
})
