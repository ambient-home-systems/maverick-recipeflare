import type { AiCallSource, AiLogEntry } from "@recipeflare/schema";
import { recordAiCall } from "../db/aiCalls";
import { AiFailure } from "./failure";
import { profileNamed } from "./profiles";
import type { AiRequest, AiRunner } from "./runner";

/**
 * The runner with every call written down: what it was for, which model, how
 * long it took, how much it read and wrote and how it ended. A call that gave
 * no answer is written down too, with why. Never what was asked or answered.
 *
 * Writing the log must never cost a call its answer: if the log cannot be
 * written, that is said in the Worker's own log and the call goes on.
 */
export function loggedRunner(
  runner: AiRunner,
  db: D1Database,
  about: { source: AiCallSource; importJobId?: string | null },
): AiRunner {
  const write = async (entry: Omit<AiLogEntry, "source" | "importJobId">) => {
    try {
      await recordAiCall(db, {
        ...entry,
        source: about.source,
        importJobId: about.importJobId ?? null,
      });
    } catch (error) {
      console.error("ai: a call could not be written to the log", error);
    }
  };
  return {
    profile: () => runner.profile(),
    async run<T>(request: AiRequest<T>) {
      const started = Date.now();
      try {
        const answer = await runner.run(request);
        await write({
          at: new Date().toISOString(),
          task: answer.task,
          prompt: answer.promptVersion,
          profile: answer.profile,
          model: answer.model,
          milliseconds: answer.milliseconds,
          inputTokens: answer.usage?.inputTokens ?? null,
          outputTokens: answer.usage?.outputTokens ?? null,
          tries: answer.tries,
          outcome: answer.cutShort ? "cut_short" : "ok",
          detail: null,
        });
        return answer;
      } catch (error) {
        // A call that was never made, because a setting names no profile, has nothing to log.
        if (error instanceof AiFailure && error.reason !== "settings") {
          const profile = request.profile ? profileNamed(request.profile) : runner.profile();
          await write({
            at: new Date().toISOString(),
            task: request.task,
            prompt: request.promptVersion ?? null,
            profile: profile.name,
            model: request.model ?? profile.models[request.task].id,
            milliseconds: Date.now() - started,
            inputTokens: error.usage?.inputTokens ?? null,
            outputTokens: error.usage?.outputTokens ?? null,
            tries: 0,
            outcome: error.reason,
            detail: `${error.message}${error.detail ? ` (${error.detail})` : ""}`,
          });
        }
        throw error;
      }
    },
  };
}
