import { useAiLog } from "../api/queries";
import { useSignedOut } from "../api/session";
import { useOnline } from "../api/useOnline";
import { AiLogScreen } from "./report/AiLogScreen";

/** The AI log at `/manage/ai-log`. It fetches the log and hands it to the screen. */
export function AiLogPage() {
  const log = useAiLog();
  const online = useOnline();
  const signedOut = useSignedOut();
  return (
    <AiLogScreen
      log={log.data ?? null}
      failed={log.isError && !log.data}
      onRetry={() => void log.refetch()}
      signedOut={signedOut}
      offline={!online}
    />
  );
}
