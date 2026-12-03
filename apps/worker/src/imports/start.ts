import { type ImportJob, videoLink } from "@recipeflare/schema";
import { createImportJob, failImportJob, type JobInput, loadImportJob } from "../db/importJobs";
import type { ImportMessage } from "./runner";
import { followShortLink } from "./video";

type QueueEnv = { DB: D1Database; IMPORT_QUEUE: Queue };

/**
 * Puts a job on the queue. Saving the job and sending its message are two
 * steps; if the send fails the job is marked failed and returned as it is, so
 * the app shows it and offers to try again.
 */
export async function enqueue(env: QueueEnv, job: ImportJob): Promise<ImportJob> {
  try {
    const message: ImportMessage = { jobId: job.id, stage: job.stage };
    await env.IMPORT_QUEUE.send(message);
    return job;
  } catch (error) {
    console.error("import: could not queue a job", error);
    await failImportJob(env.DB, job.id, {
      code: "not_queued",
      message: "The import could not be started. Try again.",
    });
    return (await loadImportJob(env.DB, job.id)) ?? job;
  }
}

/**
 * Starts the import of a link, made by a member, however the link arrived: pasted
 * on Add, from the share sheet, from a phone's Shortcut or in an email.
 *
 * A link to a video is a video import (docs/phase-3-plan.md §4.1). A short link
 * is followed first, so the video is known by its own address; one that cannot
 * be is kept as given. A page sent by the cook's browser is that page, and is
 * read as one.
 */
export async function startLinkImport(
  env: QueueEnv,
  link: { url: string; page?: JobInput["page"] },
  memberId: string,
  fetcher: typeof fetch,
): Promise<ImportJob> {
  const video = link.page ? null : videoLink(link.url);
  if (video !== null) {
    const url = video.id === null ? await followShortLink(link.url, fetcher) : link.url;
    const job = await createImportJob(
      env.DB,
      { kind: "video", sourceUrl: url, input: { url, platform: video.platform } },
      memberId,
    );
    return enqueue(env, job);
  }
  const job = await createImportJob(
    env.DB,
    { kind: "url", sourceUrl: link.url, input: { url: link.url, page: link.page } },
    memberId,
  );
  return enqueue(env, job);
}
