import { aiFor } from "./ai";
import { createApp } from "./app";
import { fetcherFor } from "./fetcher";
import { IMPORT_HANDLERS } from "./imports/handlers";
import { handleImportBatch } from "./imports/runner";

export type { AppType } from "./app";
export { Fetcher } from "./fetcher/container";

const app = createApp();

export default {
  fetch: app.fetch,
  /** Imports: each message names a job to run, or on the dead-letter queue a job to give up on. */
  async queue(batch, env) {
    return handleImportBatch(batch, IMPORT_HANDLERS, {
      fetch,
      env,
      ai: await aiFor(env),
      fetcher: fetcherFor(env),
    });
  },
} satisfies ExportedHandler<Env>;
