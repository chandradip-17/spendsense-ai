import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": path("./src"), "server-only": path("./tests/server-only.ts") } },
  test: {
    include: ["tests/{unit,integration}/**/*.test.ts"],
    environment: "node",
    // Imports "next/headers" without an extension, which only a bundler accepts.
    server: { deps: { inline: ["@neon/auth"] } },
  },
});
