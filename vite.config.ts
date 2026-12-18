import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  server: {
    host: "127.0.0.1",
    port: 5173,
    // Tailscale Serve proxies as https://robin-ny1.tail2ecdfd.ts.net/ → localhost:5173
    allowedHosts: ["robin-ny1.tail2ecdfd.ts.net"],
  },
});
