import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "fetcher",
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
