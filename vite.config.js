import { defineConfig } from "vite";

export default defineConfig({
  base:process.env.GITHUB_ACTIONS === "true" ? "/rag-system/" : "/",
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: false
      }
    }
  }
});
