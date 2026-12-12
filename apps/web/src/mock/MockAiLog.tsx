import { fixtureAiLog, fixtureAiModels } from "@recipeflare/schema/fixtures";
import { getRouteApi, Link } from "@tanstack/react-router";
import { modelNameFor } from "../pages/manage/aiModelsWords";
import { AiLogScreen } from "../pages/report/AiLogScreen";
import { AI_LOG_SCENE_LABELS, AI_LOG_SCENES } from "./scenes";

const route = getRouteApi("/mock/ai-log");

/** The AI log, drawn from sample numbers. */
export function MockAiLog() {
  const { scene = "log" } = route.useSearch();
  const log =
    scene === "loading" || scene === "failed"
      ? null
      : scene === "empty"
        ? { ...fixtureAiLog, calls: 0, sums: [], slowest: [], failures: [] }
        : fixtureAiLog;

  return (
    <>
      <AiLogScreen
        log={log}
        nameOf={modelNameFor(fixtureAiModels)}
        failed={scene === "failed"}
        onRetry={() => {}}
        offline={scene === "offline"}
      />
      <aside
        aria-label="Mock controls"
        className="print:hidden mx-3 mb-6 border border-dashed border-rule-strong px-4 py-3 md:mx-6"
      >
        <h2 className="text-base font-bold">Mock controls</h2>
        <p className="mt-1 text-sm">Not part of the screen. The numbers are samples.</p>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
          {AI_LOG_SCENES.map((name) => (
            <Link
              key={name}
              to="/mock/ai-log"
              search={name === "log" ? {} : { scene: name }}
              aria-current={name === scene ? "page" : undefined}
              className="inline-flex min-h-touch items-center font-semibold"
            >
              {AI_LOG_SCENE_LABELS[name]}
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
