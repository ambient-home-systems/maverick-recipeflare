import { useState } from "react";
import { ApiError } from "../api/client";
import { useAiModels, useChooseAiModels } from "../api/queries";
import { useSignedOut } from "../api/session";
import { useOnline } from "../api/useOnline";
import { AiModelsScreen, type ModelsSaid } from "./manage/AiModelsScreen";
import { savedWords, titleFor } from "./manage/aiModelsWords";

/**
 * The choice of AI models at `/manage/ai-models`. It fetches the sets there
 * are, holds the one picked until it is saved, and hands the screen both.
 */
export function AiModelsPage() {
  const models = useAiModels();
  const choose = useChooseAiModels();
  const online = useOnline();
  const signedOut = useSignedOut();
  const [picked, setPicked] = useState<string | null>(null);
  const [said, setSaid] = useState<ModelsSaid | null>(null);

  const marked = picked ?? models.data?.profile ?? null;
  const save = () => {
    if (marked === null) {
      return;
    }
    setSaid(null);
    choose.mutate(marked, {
      onSuccess: (now) => {
        setPicked(null);
        setSaid({ problem: false, words: savedWords(titleFor(now)(now.profile)) });
      },
      onError: (error) =>
        setSaid({
          problem: true,
          words:
            error instanceof ApiError
              ? `The choice could not be saved. ${error.message}.`
              : "The choice could not be saved. Check the connection and try again.",
        }),
    });
  };

  return (
    <AiModelsScreen
      models={models.data ?? null}
      picked={marked}
      onPick={(name) => {
        setPicked(name);
        setSaid(null);
      }}
      onSave={save}
      saving={choose.isPending}
      said={said}
      failed={models.isError && !models.data}
      onRetry={() => void models.refetch()}
      signedOut={signedOut}
      offline={!online}
    />
  );
}
