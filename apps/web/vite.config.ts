import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const webPort = Number(process.env.WEB_PORT ?? "4173");
const orchestratorPort = Number(process.env.ORCHESTRATOR_PORT ?? "3456");
const orchestratorHttp = `http://127.0.0.1:${orchestratorPort}`;
const orchestratorWs = `ws://127.0.0.1:${orchestratorPort}`;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: false,
    proxy: {
      "/api": {
        target: orchestratorHttp,
        changeOrigin: true,
      },
      "/admin": {
        target: orchestratorHttp,
        changeOrigin: true,
      },
      "/health": {
        target: orchestratorHttp,
        changeOrigin: true,
      },
      "/ws": {
        target: orchestratorWs,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
