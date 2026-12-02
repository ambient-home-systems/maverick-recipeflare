import { useAiLog, useAiModels } from "../api/queries";
import { useSignedOut } from "../api/session";
import { useOnline } from "../api/useOnline";
import { modelNameFor } from "./manage/aiModelsWords";
import { AiLogScreen } from "./report/AiLogScreen";

/** The AI log at `/manage/ai-log`. It fetches the log and hands it to the screen. */
export function AiLogPage() {
  const log = useAiLog();
  // For the models' own names. Without them a model is shown by its ID.
  const models = useAiModels();
  const online = useOnline();
  const signedOut = useSignedOut();
  return (
    <AiLogScreen
      log={log.data ?? null}
      nameOf={modelNameFor(models.data)}
      failed={log.isError && !log.data}
      onRetry={() => void log.refetch()}
      signedOut={signedOut}
      offline={!online}
    />
  );
}
