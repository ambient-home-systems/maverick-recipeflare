import {
  AiCheckRequest,
  type AiCheckResponse,
  AiLogQuery,
  type AiModelsResponse,
  ChooseAiProfileRequest,
  type IngredientReading,
  isUnread,
  ReadIngredientsRequest,
  type ReadIngredientsResponse,
} from "@recipeflare/schema";
import { Hono } from "hono";
import { z } from "zod";
import { AI_PROFILES, AiFailure, aiFor, profileInUse } from "../ai";
import { classifyFailure } from "../ai/failure";
import { loggedRunner } from "../ai/log";
import type { AiRunner } from "../ai/runner";
import type { AppEnv } from "../auth/types";
import { aiLog } from "../db/aiCalls";
import { chooseAiProfile } from "../db/settings";
import { errorBody, jsonBody, queryParams } from "../http";
import { householdParser, readLines } from "../imports/details";

/** What a failed reading is called, for the editor to explain. */
const READ_FAILED: Record<string, [code: string, status: 429 | 502 | 503]> = {
  unavailable: ["ai_unavailable", 503],
  limit: ["ai_limit", 429],
  bad_answer: ["ai_answer", 502],
  refused: ["ai_answer", 502],
};

/** A question with one right answer, and nothing of the household's in it. */
const CHECK = {
  system: "You are checking that a connection works. Answer in JSON and add nothing.",
  prompt: 'Give the word "ready" and the sum of 2 and 3.',
  schema: z.object({ word: z.string(), sum: z.number() }),
  schemaName: "connection_check",
  maxTokens: 512,
};

/** What the choice of models is answered with: every profile in the code, and the one in use. */
async function modelsFor(env: AppEnv["Bindings"], canChange: boolean): Promise<AiModelsResponse> {
  return {
    ...(await profileInUse(env)),
    profiles: Object.values(AI_PROFILES).map(({ name, models, untried }) => {
      const said = ({ id, name }: (typeof models)[keyof typeof models]) => ({ id, name });
      return {
        name,
        models: {
          read: said(models.read),
          build: said(models.build),
          details: said(models.details),
          translate: said(models.translate),
          listen: said(models.listen),
        },
        paid: Object.values(models).some((model) => model.paid === true),
        untried: untried === true,
      };
    }),
    canChange,
  };
}

/**
 * `/api/v1/ai`. `runner` stands in for the real model runner in tests.
 *
 * The check is for the owner: it spends a little of the account's AI
 * allowance, and can be pointed at any model the account can reach.
 */
export const aiRoutes = (runner?: AiRunner) =>
  new Hono<AppEnv>()
    // Reads ingredient lines the rules could not, when the cook asks for it in
    // the editor. A line the rules read is not sent: its place in the answer is null.
    .post("/ingredients", jsonBody(ReadIngredientsRequest), async (c) => {
      const { lines } = c.req.valid("json");
      const parse = await householdParser(c.env.DB);
      const unread = lines.flatMap((line, index) => (isUnread(parse(line)) ? [index] : []));
      const readings: (IngredientReading | null)[] = lines.map(() => null);
      if (unread.length > 0) {
        try {
          const ai = loggedRunner(runner ?? (await aiFor(c.env, c.req.url)), c.env.DB, {
            source: "editor",
          });
          const read = await readLines(
            unread.map((index) => lines[index] ?? ""),
            ai,
          );
          unread.forEach((index, at) => {
            readings[index] = read[at] ?? null;
          });
        } catch (error) {
          const failure = error instanceof AiFailure ? error : classifyFailure(error);
          const [code, status] = READ_FAILED[failure.reason] ?? ["ai_setup", 502];
          return c.json(errorBody(code, "The line could not be read with AI"), status);
        }
      }
      const body: ReadIngredientsResponse = { lines: readings };
      return c.json(body);
    })
    // The log of AI calls, added up: how long each job takes with each model, and what failed.
    .get("/log", queryParams(AiLogQuery), async (c) =>
      c.json(await aiLog(c.env.DB, c.req.valid("query").days)),
    )
    // The sets of models there are, and the one in use. Every member may read it.
    .get("/models", async (c) => c.json(await modelsFor(c.env, c.get("member").role === "owner")))
    // The owner's choice of one. It holds for every call from now on, an import under way included.
    .put("/models", jsonBody(ChooseAiProfileRequest), async (c) => {
      if (c.get("member").role !== "owner") {
        return c.json(errorBody("forbidden", "Only the owner can choose the AI models"), 403);
      }
      const { profile } = c.req.valid("json");
      if (profile !== null && !Object.hasOwn(AI_PROFILES, profile)) {
        return c.json(errorBody("unknown_profile", "There is no set of models by that name"), 422);
      }
      await chooseAiProfile(c.env.DB, profile);
      return c.json(await modelsFor(c.env, true));
    })
    .post("/check", jsonBody(AiCheckRequest), async (c) => {
      if (c.get("member").role !== "owner") {
        return c.json(errorBody("forbidden", "Only the owner can check the AI connection"), 403);
      }
      const { task, model } = c.req.valid("json");
      let profile = "";
      let requested = model ?? "";
      try {
        const ai = loggedRunner(runner ?? (await aiFor(c.env, c.req.url)), c.env.DB, {
          source: "check",
        });
        const chosen = ai.profile();
        profile = chosen.name;
        requested = model ?? chosen.models[task].id;
        const answer = await ai.run({ ...CHECK, task, model });
        const body: AiCheckResponse = {
          ok: true,
          profile,
          task,
          requested,
          model: answer.model,
          milliseconds: answer.milliseconds,
          usage: answer.usage,
          logId: answer.logId,
          tries: answer.tries,
        };
        return c.json(body);
      } catch (error) {
        // A failed check is still an answer to the question the owner asked.
        const failure = error instanceof AiFailure ? error : classifyFailure(error);
        const body: AiCheckResponse = {
          ok: false,
          profile,
          task,
          requested,
          reason: failure.reason,
          retryable: failure.retryable,
          message: failure.message.slice(0, 500),
        };
        return c.json(body);
      }
    });
