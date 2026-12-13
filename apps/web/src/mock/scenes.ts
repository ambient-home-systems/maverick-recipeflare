import { parseScale, parseUnits } from "../pages/recipe/recipeFacts";
import { type ListSearch, parseListSearch, toListSearch } from "../pages/recipes/listState";

/**
 * The states of the recipe list that sample data alone cannot reach. This file
 * is loaded with the router, so it must not import fixtures.
 */
export const LIST_SCENES = [
  "library",
  "imports",
  "cards",
  "videos",
  "loading",
  "first-run",
  "offline",
] as const;
export type ListScene = (typeof LIST_SCENES)[number];

export const SCENE_LABELS: Record<ListScene, string> = {
  library: "Library",
  imports: "Imports",
  cards: "Cards coming in",
  videos: "Videos coming in",
  loading: "Loading",
  "first-run": "First run",
  offline: "Offline",
};

export type MockListSearch = ListSearch & { scene?: ListScene };

export function parseScene(value: unknown): ListScene {
  return (LIST_SCENES as readonly unknown[]).includes(value) ? (value as ListScene) : "library";
}

/** Tidies the address of the mock list: the list's own state, and the scene if it is not the default. */
export function validateMockListSearch(raw: Record<string, unknown>): MockListSearch {
  const scene = parseScene(raw.scene);
  return { ...toListSearch(parseListSearch(raw)), ...(scene === "library" ? {} : { scene }) };
}

/** The states of the recipe view that a fixture recipe alone cannot reach. */
export const RECIPE_SCENES = ["view", "member", "refused", "loading", "offline", "error"] as const;
export type RecipeScene = (typeof RECIPE_SCENES)[number];

export const RECIPE_SCENE_LABELS: Record<RecipeScene, string> = {
  view: "Recipe",
  member: "As Alex",
  refused: "Changes refused",
  loading: "Loading",
  offline: "Offline",
  error: "Could not load",
};

export type MockRecipeSearch = {
  scale?: 0.5 | 2 | 3;
  units?: "us" | "metric";
  scene?: Exclude<RecipeScene, "view">;
};

/** Tidies the address of a mock recipe: the scale, and the scene, when they are not the defaults. */
export function validateMockRecipeSearch(raw: Record<string, unknown>): MockRecipeSearch {
  const scale = parseScale(raw.scale);
  const scene = (RECIPE_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as RecipeScene)
    : "view";
  return {
    ...(scale === 1 ? {} : { scale }),
    ...(parseUnits(raw.units) ? { units: parseUnits(raw.units) } : {}),
    ...(scene === "view" ? {} : { scene }),
  };
}

/** States of the editor that cannot be reached by typing alone, or are slow to reach. */
export const EDITOR_SCENES = ["editing", "problems", "leaving", "conflict"] as const;
export type EditorScene = (typeof EDITOR_SCENES)[number];
export const EDITOR_SCENE_LABELS: Record<EditorScene, string> = {
  editing: "Editing",
  problems: "Problems",
  leaving: "Leaving",
  conflict: "Changed elsewhere",
};

export function validateMockEditorSearch(raw: Record<string, unknown>): {
  scene?: Exclude<EditorScene, "editing">;
} {
  const scene = (EDITOR_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as EditorScene)
    : "editing";
  return scene === "editing" ? {} : { scene };
}

export const REVIEW_SCENES = [
  "link",
  "duplicate",
  "pasted",
  "foreign",
  "card",
  "hand",
  "video-post",
  "video-heard",
  "video-refused",
  "video-bookmark",
  "video-site",
] as const;
export type ReviewScene = (typeof REVIEW_SCENES)[number];
export const REVIEW_SCENE_LABELS: Record<ReviewScene, string> = {
  link: "From a link",
  duplicate: "Link already saved",
  pasted: "From pasted text",
  foreign: "In another language",
  card: "From a card (Phase 2)",
  hand: "A card typed in by hand",
  "video-post": "Video: from its post text",
  "video-heard": "Video: from what was said",
  "video-refused": "Video: could not be had",
  "video-bookmark": "Video: kept as a link",
  "video-site": "Video: names its website",
};

export function validateMockReviewSearch(raw: Record<string, unknown>): {
  scene?: Exclude<ReviewScene, "link">;
} {
  const scene = (REVIEW_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as ReviewScene)
    : "link";
  return scene === "link" ? {} : { scene };
}

/** States of cook mode that depend on the device and the connection, not on the recipe. */
export const COOK_SCENES = ["cooking", "offline", "signed-out", "no-screen-lock"] as const;
export type CookScene = (typeof COOK_SCENES)[number];
export const COOK_SCENE_LABELS: Record<CookScene, string> = {
  cooking: "Cooking",
  offline: "Offline",
  "signed-out": "Signed out",
  "no-screen-lock": "Screen cannot stay on",
};

export type MockCookSearch = {
  scale?: 0.5 | 2 | 3;
  units?: "us" | "metric";
  scene?: Exclude<CookScene, "cooking">;
};

export function validateMockCookSearch(raw: Record<string, unknown>): MockCookSearch {
  const scale = parseScale(raw.scale);
  const scene = (COOK_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as CookScene)
    : "cooking";
  return {
    ...(scale === 1 ? {} : { scale }),
    ...(parseUnits(raw.units) ? { units: parseUnits(raw.units) } : {}),
    ...(scene === "cooking" ? {} : { scene }),
  };
}

export function validateMockAddSearch(raw: Record<string, unknown>): { scene?: "offline" } {
  return raw.scene === "offline" ? { scene: "offline" } : {};
}

/** The AI log as its states. */
export const AI_LOG_SCENES = ["log", "empty", "loading", "failed", "offline"] as const;
export type AiLogScene = (typeof AI_LOG_SCENES)[number];
export const AI_LOG_SCENE_LABELS: Record<AiLogScene, string> = {
  log: "A month of calls",
  empty: "No calls yet",
  loading: "Loading",
  failed: "Could not load",
  offline: "Offline",
};

export function validateMockAiLogSearch(raw: Record<string, unknown>): {
  scene?: Exclude<AiLogScene, "log">;
} {
  const scene = (AI_LOG_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as AiLogScene)
    : "log";
  return scene === "log" ? {} : { scene };
}

/** The choice of AI models as its states: the owner's, another member's, and the rest. */
export const AI_MODELS_SCENES = [
  "owner",
  "picked",
  "saved",
  "member",
  "loading",
  "failed",
  "offline",
] as const;
export type AiModelsScene = (typeof AI_MODELS_SCENES)[number];
export const AI_MODELS_SCENE_LABELS: Record<AiModelsScene, string> = {
  owner: "The owner",
  picked: "Another picked",
  saved: "Just saved",
  member: "Not the owner",
  loading: "Loading",
  failed: "Could not load",
  offline: "Offline",
};

export function validateMockAiModelsSearch(raw: Record<string, unknown>): {
  scene?: AiModelsScene;
} {
  const scene = (AI_MODELS_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as AiModelsScene)
    : "owner";
  return scene === "owner" ? {} : { scene };
}

/** The import report as its states: what the owner sees on staging, what everyone else sees, and the rest. */
export const REPORT_SCENES = ["owner", "plain", "empty", "loading", "failed", "offline"] as const;
export type ReportScene = (typeof REPORT_SCENES)[number];
export const REPORT_SCENE_LABELS: Record<ReportScene, string> = {
  owner: "With comparing on",
  plain: "Without comparing",
  empty: "Nothing saved yet",
  loading: "Loading",
  failed: "Could not load",
  offline: "Offline",
};

export function validateMockReportSearch(raw: Record<string, unknown>): {
  scene?: Exclude<ReportScene, "owner">;
} {
  const scene = (REPORT_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as ReportScene)
    : "owner";
  return scene === "owner" ? {} : { scene };
}

/** States of photographing cards that a camera alone cannot reach, or is slow to reach. */
export const CAPTURE_SCENES = [
  "sitting",
  "empty",
  "twelve",
  "sending",
  "stopped",
  "offline",
  "returned",
  "unkept",
] as const;
export type CaptureScene = (typeof CAPTURE_SCENES)[number];
export const CAPTURE_SCENE_LABELS: Record<CaptureScene, string> = {
  sitting: "Mid-sitting",
  empty: "No cards yet",
  twelve: "Twelve cards",
  sending: "Sending",
  stopped: "Sending stopped",
  offline: "Offline",
  returned: "Come back to",
  unkept: "Phone will not keep them",
};

export function validateMockCaptureSearch(raw: Record<string, unknown>): {
  scene?: Exclude<CaptureScene, "sitting">;
} {
  const scene = (CAPTURE_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as CaptureScene)
    : "sitting";
  return scene === "sitting" ? {} : { scene };
}

/** The shared page as its states: what a share can bring, and what the household may have of it. */
export const SHARED_SCENES = ["video", "page", "recipe", "waiting", "nothing", "offline"] as const;
export type SharedScene = (typeof SHARED_SCENES)[number];
export const SHARED_SCENE_LABELS: Record<SharedScene, string> = {
  video: "A video",
  page: "A recipe page",
  recipe: "Already a recipe",
  waiting: "Already in the list",
  nothing: "No link",
  offline: "Offline",
};

export function validateMockSharedSearch(raw: Record<string, unknown>): {
  scene?: Exclude<SharedScene, "video">;
} {
  const scene = (SHARED_SCENES as readonly unknown[]).includes(raw.scene)
    ? (raw.scene as SharedScene)
    : "video";
  return scene === "video" ? {} : { scene };
}

/** A scene search for a mock screen: its first scene is the default and leaves the address bare. */
function sceneSearch<S extends string>(scenes: readonly S[]) {
  return (raw: Record<string, unknown>): { scene?: S } => {
    const scene = (scenes as readonly unknown[]).includes(raw.scene) ? (raw.scene as S) : scenes[0];
    return scene === scenes[0] ? {} : { scene };
  };
}

/** The sign-in screens' states (docs/sign-in-plan.md, §8.1). The mock answers every press itself. */
export const SIGN_IN_SCENES = [
  "ready",
  "refused",
  "canceled",
  "needs-setup",
  "offline",
  "unsupported",
] as const;
export type SignInScene = (typeof SIGN_IN_SCENES)[number];
export const SIGN_IN_SCENE_LABELS: Record<SignInScene, string> = {
  ready: "Sign in",
  refused: "Passkey refused",
  canceled: "Prompt closed",
  "needs-setup": "Not set up yet",
  offline: "Offline",
  unsupported: "No passkeys here",
};
export const validateMockSignInSearch = sceneSearch(SIGN_IN_SCENES);

export const SETUP_SCENES = ["first", "owner", "wrong", "not-configured", "offline"] as const;
export type SetupScene = (typeof SETUP_SCENES)[number];
export const SETUP_SCENE_LABELS: Record<SetupScene, string> = {
  first: "First owner",
  owner: "Owner's new passkey",
  wrong: "Wrong secret",
  "not-configured": "No secret set",
  offline: "Offline",
};
export const validateMockSetupSearch = sceneSearch(SETUP_SCENES);

export const INVITE_SCENES = [
  "new",
  "passkey",
  "iphone",
  "used",
  "ended",
  "signed-in",
  "loading",
  "offline",
] as const;
export type InviteScene = (typeof INVITE_SCENES)[number];
export const INVITE_SCENE_LABELS: Record<InviteScene, string> = {
  new: "Someone new",
  passkey: "A member's passkey",
  iphone: "On an iPhone",
  used: "Used meanwhile",
  ended: "Ended",
  "signed-in": "Signed in as someone",
  loading: "Loading",
  offline: "Offline",
};
export const validateMockInviteSearch = sceneSearch(INVITE_SCENES);

export const YOUR_SIGN_IN_SCENES = [
  "ready",
  "last-passkey",
  "no-shortcut",
  "signed-out",
  "loading",
  "error",
  "offline",
] as const;
export type YourSignInScene = (typeof YOUR_SIGN_IN_SCENES)[number];
export const YOUR_SIGN_IN_SCENE_LABELS: Record<YourSignInScene, string> = {
  ready: "Your sign-in",
  "last-passkey": "One passkey",
  "no-shortcut": "No Shortcut tokens",
  "signed-out": "Signed out: sign in again",
  loading: "Loading",
  error: "Could not load",
  offline: "Offline",
};
export const validateMockYourSignInSearch = sceneSearch(YOUR_SIGN_IN_SCENES);

export const MEMBERS_SCENES = ["ready", "refused", "loading", "error", "offline"] as const;
export type MembersScene = (typeof MEMBERS_SCENES)[number];
export const MEMBERS_SCENE_LABELS: Record<MembersScene, string> = {
  ready: "Members",
  refused: "Changes refused",
  loading: "Loading",
  error: "Could not load",
  offline: "Offline",
};
export const validateMockMembersSearch = sceneSearch(MEMBERS_SCENES);
