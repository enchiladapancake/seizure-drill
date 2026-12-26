import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// External-URL workers receive their own CSP from the script response.
const policy = "Content-Security-Policy";

export default defineConfig({
  plugins: [react(), tailwind()],
  base: "./",
  server: {
    host: "127.0.0.1",
    headers: {
      [policy]:
        "connect-src 'self' ws://localhost:* ws://127.0.0.1:*; object-src 'none';",
    },
  },
  preview: { headers: { [policy]: "connect-src 'self'; object-src 'none';" } },
  test: { include: ["tests/unit/**/*.test.ts"] },
});
