/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    exclude: ['**/node_modules/**', '**/e2e/**', '**/supabase/**'],
  },
  server: {
    host: "::",
    port: 8080,
    proxy: {
      '/realms': {
        target: 'https://account.des.aureaphigital.com:8443',
        changeOrigin: true,
        secure: false,
      },
      '/uranus': {
        target: 'https://gateway.des.aureaphygital.com.br',
        changeOrigin: true,
        secure: false,
      }
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
