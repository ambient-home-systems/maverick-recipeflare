import { fixtureAiModels } from "@recipeflare/schema/fixtures";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AiModelsScreen } from "../pages/manage/AiModelsScreen";
import { savedWords, titleFor } from "../pages/manage/aiModelsWords";
import { AI_MODELS_SCENE_LABELS, AI_MODELS_SCENES } from "./scenes";

const route = getRouteApi("/mock/ai-models");

/** The choice of AI models, drawn from sample sets. Nothing is saved. */
export function MockAiModels() {
  const { scene = "owner" } = route.useSearch();
  const second = fixtureAiModels.profiles[1]?.name ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const models =
    scene === "loading" || scene === "failed"
      ? null
      : scene === "saved" && second
        ? { ...fixtureAiModels, profile: second, chosen: second }
        : { ...fixtureAiModels, canChange: scene !== "member" };

  return (
    <>
      <AiModelsScreen
        models={models}
        picked={picked ?? (scene === "picked" ? second : null)}
        onPick={setPicked}
        onSave={() => {}}
        said={
          scene === "saved" && second
            ? { problem: false, words: savedWords(titleFor(fixtureAiModels)(second)) }
            : null
        }
        failed={scene === "failed"}
        onRetry={() => {}}
        offline={scene === "offline"}
      />
      <aside
        aria-label="Mock controls"
        className="print:hidden mx-3 mb-6 border border-dashed border-rule-strong px-4 py-3 md:mx-6"
      >
        <h2 className="text-base font-bold">Mock controls</h2>
        <p className="mt-1 text-sm">Not part of the screen. The model names are samples.</p>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
          {AI_MODELS_SCENES.map((name) => (
            <Link
              key={name}
              to="/mock/ai-models"
              search={name === "owner" ? {} : { scene: name }}
              aria-current={name === scene ? "page" : undefined}
              className="inline-flex min-h-touch items-center font-semibold"
            >
              {AI_MODELS_SCENE_LABELS[name]}
            </Link>
          ))}
          <Link to="/mock" className="inline-flex min-h-touch items-center font-semibold">
            All mock screens
          </Link>
        </p>
      </aside>
    </>
  );
}
