import { defineConfig } from 'vite'

export default defineConfig({
  define: { 'process.env.NEXT_PUBLIC_FAUNUS_HOSTED': JSON.stringify('0') },
  build: {
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return
        warn(warning)
      },
    },
  },
})
