import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: '@/version.json',
        replacement: fileURLToPath(new URL('./version.json', import.meta.url))
      },
      {
        find: '@',
        replacement: fileURLToPath(new URL('./src', import.meta.url))
      }
    ]
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler'
      }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/')
          if (!normalizedId.includes('/node_modules/')) {
            return undefined
          }
          if (normalizedId.includes('/node_modules/react-icons/')) {
            return 'icons'
          }
          if (normalizedId.includes('/node_modules/framer-motion/')) {
            return 'motion'
          }
          if (
            normalizedId.includes('/node_modules/@reduxjs/toolkit/') ||
            normalizedId.includes('/node_modules/react-redux/') ||
            normalizedId.includes('/node_modules/redux/') ||
            normalizedId.includes('/node_modules/immer/') ||
            normalizedId.includes('/node_modules/reselect/')
          ) {
            return 'redux'
          }
          if (
            normalizedId.includes('/node_modules/react/') ||
            normalizedId.includes('/node_modules/react-dom/') ||
            normalizedId.includes('/node_modules/react-router/') ||
            normalizedId.includes('/node_modules/react-router-dom/') ||
            normalizedId.includes('/node_modules/scheduler/')
          ) {
            return 'react'
          }
          return undefined
        }
      }
    }
  }
})
