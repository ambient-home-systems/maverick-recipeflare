import { env } from "cloudflare:workers";
import { AiModelsResponse } from "@recipeflare/schema";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AI_PROFILES, aiFor, DEFAULT_PROFILE, profileInUse } from "../src/ai";
import { signedIn } from "./helpers";

/**
 * Which set of models is in use: the owner's choice in the app, then the
 * install's own setting, then the default. No model is asked anything here.
 */

const db = env.DB;
const OWNER = "models-owner@example.com";
const MEMBER = "models-member@example.com";
const owner = signedIn(env, OWNER);
const member = signedIn(env, MEMBER);

/** A profile that is not the default, whatever the profiles are called. */
const OTHER = Object.keys(AI_PROFILES).find((name) => name !== DEFAULT_PROFILE) as string;
/** A second one, for an install whose own setting names it. */
const THIRD = Object.keys(AI_PROFILES).find(
  (name) => name !== DEFAULT_PROFILE && name !== OTHER,
) as string;

const stored = async () =>
  (await db.prepare("SELECT ai_profile FROM household").first<{ ai_profile: string | null }>())
    ?.ai_profile ?? null;
const models = async (api = owner) =>
  AiModelsResponse.parse(await (await api.get("/ai/models")).json());

beforeAll(async () => {
  // The first person through the door is the owner.
  await owner.get("/me");
  await member.get("/me");
});
beforeEach(async () => {
  await db.prepare("UPDATE household SET ai_profile = NULL").run();
});

describe("GET /api/v1/ai/models", () => {
  it("lists every set of models, with the default in use when none was chosen", async () => {
    const body = await models();

    expect(body.profiles.map((profile) => profile.name)).toEqual(Object.keys(AI_PROFILES));
    expect(body).toMatchObject({
      profile: DEFAULT_PROFILE,
      chosen: null,
      fallback: DEFAULT_PROFILE,
      canChange: true,
    });
    // Each job's model is the one the profile names for it.
    for (const profile of body.profiles) {
      const { read, build } = AI_PROFILES[profile.name]?.models ?? {};
      expect(profile.models.read).toEqual({ id: read?.id, name: read?.name });
      expect(profile.models.build).toEqual({ id: build?.id, name: build?.name });
    }
    // The default is the one that was compared on real cards and needs no paid plan.
    expect(body.profiles.find((profile) => profile.name === DEFAULT_PROFILE)).toMatchObject({
      paid: false,
      untried: false,
    });
    // A set says so when one of its models needs a paid plan, and when nobody has tried it.
    for (const profile of body.profiles) {
      const set = AI_PROFILES[profile.name];
      expect(profile.paid).toBe(Object.values(set?.models ?? {}).some((model) => model.paid));
      expect(profile.untried).toBe(set?.untried === true);
    }
  });

  it("shows a member who is not the owner the same, and that they cannot choose", async () => {
    await owner.put("/ai/models", { profile: OTHER });

    expect(await models(member)).toMatchObject({ profile: OTHER, canChange: false });
  });

  it("falls back to the install's own setting, not to the default, when it has one", async () => {
    const api = signedIn({ ...env, AI_PROFILE: THIRD } as typeof env, OWNER);

    expect(await models(api)).toMatchObject({ profile: THIRD, chosen: null, fallback: THIRD });

    await api.put("/ai/models", { profile: OTHER });
    expect(await models(api)).toMatchObject({ profile: OTHER, chosen: OTHER, fallback: THIRD });
  });
});

describe("PUT /api/v1/ai/models", () => {
  it("keeps the owner's choice and answers with it in use", async () => {
    const response = await owner.put("/ai/models", { profile: OTHER });

    expect(response.status).toBe(200);
    expect(AiModelsResponse.parse(await response.json())).toMatchObject({
      profile: OTHER,
      chosen: OTHER,
      fallback: DEFAULT_PROFILE,
    });
    expect(await stored()).toBe(OTHER);
  });

  it("goes back to the install's own setting when the choice is taken away", async () => {
    await owner.put("/ai/models", { profile: OTHER });

    const response = await owner.put("/ai/models", { profile: null });

    expect(AiModelsResponse.parse(await response.json())).toMatchObject({
      profile: DEFAULT_PROFILE,
      chosen: null,
    });
    expect(await stored()).toBeNull();
  });

  it("is refused to a member who is not the owner, and changes nothing", async () => {
    const response = await member.put("/ai/models", { profile: OTHER });

    expect(response.status).toBe(403);
    expect(await stored()).toBeNull();
  });

  it("refuses a name that is no set of models, and changes nothing", async () => {
    await owner.put("/ai/models", { profile: OTHER });

    const response = await owner.put("/ai/models", { profile: "the-best-one" });

    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "unknown_profile",
    );
    expect(await stored()).toBe(OTHER);
    expect((await owner.put("/ai/models", {})).status).toBe(400);
  });
});

describe("the profile a call is made under", () => {
  // The scripted model, so that building the runner needs no binding.
  const local = { ...env, AI_MODE: "stand-in" } as Parameters<typeof aiFor>[0];

  it("is the one chosen in the app, from the next call on", async () => {
    expect((await aiFor(local)).profile().name).toBe(DEFAULT_PROFILE);

    await owner.put("/ai/models", { profile: OTHER });

    expect((await aiFor(local)).profile().name).toBe(OTHER);
  });

  it("is the app's choice even when the install's own setting names another", async () => {
    await owner.put("/ai/models", { profile: OTHER });

    expect((await aiFor({ ...local, AI_PROFILE: THIRD })).profile().name).toBe(OTHER);
  });

  it("passes over a kept name that is no longer a profile, and does not fail on it", async () => {
    // What a later version leaves behind when it takes a profile away.
    await db.prepare("UPDATE household SET ai_profile = 'retired'").run();

    expect(await profileInUse(env)).toEqual({
      profile: DEFAULT_PROFILE,
      chosen: null,
      fallback: DEFAULT_PROFILE,
    });
    expect((await aiFor(local)).profile().name).toBe(DEFAULT_PROFILE);
  });
});
