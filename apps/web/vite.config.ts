import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";

const webPort = Number(process.env.WEB_PORT ?? "4173");
const orchestratorPort = Number(process.env.ORCHESTRATOR_PORT ?? "3456");
const orchestratorHttp = `http://127.0.0.1:${orchestratorPort}`;
const orchestratorWs = `ws://127.0.0.1:${orchestratorPort}`;

const attachProxyErrorHandler: NonNullable<ProxyOptions["configure"]> = (proxy) => {
  proxy.on("error", (err, _req, res) => {
    if (!res || !("writeHead" in res) || typeof res.writeHead !== "function") {
      return;
    }
    if (res.headersSent || res.writableEnded) {
      return;
    }
    res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        error: "BACKEND_UNAVAILABLE",
        message: `Backend server (${orchestratorHttp}) is unreachable or restarting: ${err.message}`,
      })
    );
  });
};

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
        configure: attachProxyErrorHandler,
      },
      "/admin": {
        target: orchestratorHttp,
        changeOrigin: true,
        configure: attachProxyErrorHandler,
      },
      "/health": {
        target: orchestratorHttp,
        changeOrigin: true,
        configure: attachProxyErrorHandler,
      },
      "/ws": {
        target: orchestratorWs,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
