import { defineConfig } from "vitest/config";

// One Vitest run covers four projects. Each has its own config because each
// runs in a different environment: Node, the Workers runtime, a DOM, and Node
// again for the program in the video fetcher's Container.
export default defineConfig({
  test: {
    projects: ["packages/schema", "apps/worker", "apps/web", "services/fetcher"],
  },
});
