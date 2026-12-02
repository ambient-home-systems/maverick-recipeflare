import type { AiCallSource, AiLogEntry, AiTask } from "@recipeflare/schema";
import { recordAiCall } from "../db/aiCalls";
import { AiFailure } from "./failure";
import { profileNamed } from "./profiles";
import type { AiAnswer, AiRequest, AiRunner, AiTranscribeRequest } from "./runner";

/**
 * The runner with every call written down: what it was for, which model, how
 * long it took, how much it read and wrote, or for a speech model how many
 * seconds it heard, and how it ended. A call that gave no answer is written
 * down too, with why. Never what was asked or answered.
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

  /** Makes one call and writes it down, however it ends. */
  async function logged<T>(
    asked: { task: AiTask; promptVersion?: string; profile?: string; model?: string },
    call: () => Promise<AiAnswer<T>>,
  ): Promise<AiAnswer<T>> {
    const started = Date.now();
    try {
      const answer = await call();
      await write({
        at: new Date().toISOString(),
        task: answer.task,
        prompt: answer.promptVersion,
        profile: answer.profile,
        model: answer.model,
        milliseconds: answer.milliseconds,
        inputTokens: answer.usage?.inputTokens ?? null,
        outputTokens: answer.usage?.outputTokens ?? null,
        audioSeconds: answer.audioSeconds ?? null,
        tries: answer.tries,
        outcome: answer.cutShort ? "cut_short" : "ok",
        detail: null,
      });
      return answer;
    } catch (error) {
      // A call that was never made, because a setting names no profile, has nothing to log.
      if (error instanceof AiFailure && error.reason !== "settings") {
        const profile = asked.profile ? profileNamed(asked.profile) : runner.profile();
        await write({
          at: new Date().toISOString(),
          task: asked.task,
          prompt: asked.promptVersion ?? null,
          profile: profile.name,
          model: asked.model ?? profile.models[asked.task].id,
          milliseconds: Date.now() - started,
          inputTokens: error.usage?.inputTokens ?? null,
          outputTokens: error.usage?.outputTokens ?? null,
          audioSeconds: null,
          tries: 0,
          outcome: error.reason,
          detail: `${error.message}${error.detail ? ` (${error.detail})` : ""}`,
        });
      }
      throw error;
    }
  }

  return {
    profile: () => runner.profile(),
    run: <T>(request: AiRequest<T>) => logged(request, () => runner.run(request)),
    transcribe: (request: AiTranscribeRequest) =>
      logged({ ...request, task: "listen" }, () => runner.transcribe(request)),
  };
}
