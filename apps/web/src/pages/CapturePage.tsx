import { newId } from "@recipeflare/schema";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { preparePhoto, uploadAsset } from "../api/assets";
import { ApiError, fetchMe, SignedOutError, UnreachableError } from "../api/client";
import { clearPile, keepPhoto, keepPile, keptPile } from "../api/pileStore";
import { useStartImport } from "../api/queries";
import { holdWork, useSignedOut } from "../api/session";
import { useOnline } from "../api/useOnline";
import { CaptureScreen } from "./capture/CaptureScreen";
import {
  addCards,
  addSide,
  type CaptureCard,
  type CardSide,
  cardCount,
  joinToPrevious,
  removeCard,
  removeSide,
  retakeSide,
  swapSides,
} from "./capture/captureState";

/** Why sending stopped, as the end of a sentence that says how far it got. */
function stopReason(error: unknown, kept: boolean): string {
  if (error instanceof SignedOutError) {
    return kept
      ? "you have been signed out. Press Sign in again at the top of the page, then press Import"
      : "you have been signed out. Press Sign in again at the top of the page, which opens a new tab, then come back here and press Import";
  }
  if (error instanceof UnreachableError) {
    return "the connection dropped. Press Import to try again";
  }
  if (error instanceof ApiError && error.code === "too_large") {
    return "one of its photos is larger than 15 MB. Retake it, then press Import";
  }
  if (error instanceof ApiError && error.code === "not_a_picture") {
    return "one of its photos is not a picture the app can keep. Retake it, then press Import";
  }
  return "something went wrong. Press Import to try again";
}

/**
 * How far sending got and why it stopped. What was not sent is still in the
 * pile. `kept` says the pile is kept on the device, so signing in again may
 * take this page and bring it back.
 */
export function stopText(sent: number, left: number, error: unknown, kept = false): string {
  const reason = stopReason(error, kept);
  if (sent === 0) {
    return `Nothing was sent: ${reason}. ${left === 1 ? "The card is" : `All ${left} cards are`} still here.`;
  }
  return `${cardCount(sent)} ${sent === 1 ? "was" : "were"} sent and ${left} ${left === 1 ? "is" : "are"} still here: ${reason}.`;
}

/**
 * Photographing a sitting of paper cards. The pile is on the device until
 * Import: on this page, and kept in the device's own database as it is made
 * (`api/pileStore.ts`), so that a reload, a phone that drops the page while
 * its camera is open, or signing in again loses nothing. Import sends each
 * card's photos and hands the card to the server as an import of its own, one
 * card at a time, so that a dropped connection loses nothing already sent.
 */
export function CapturePage() {
  const navigate = useNavigate();
  const online = useOnline();
  const signedOut = useSignedOut();
  const start = useStartImport();
  const [cards, setCards] = useState<CaptureCard[]>([]);
  const [sending, setSending] = useState<{ sent: number; total: number }>();
  const [problem, setProblem] = useState<string>();
  // Whether the look for a pile kept from before is over. Nothing is written until it is.
  const [restored, setRestored] = useState(false);
  // Whether the device is keeping the pile. False until it has shown it can, and again if it refuses.
  const [keeping, setKeeping] = useState(false);
  const [fromBefore, setFromBefore] = useState(0);

  // The photos themselves, by side, shown from the device until they are sent.
  const photos = useRef(new Map<string, { file: File; url: string }>());
  // A side that reached the server keeps its asset, so a second try does not send it twice.
  const sentSides = useRef(new Map<string, string>());
  // How many cards of this sitting have gone, so that the rest keep their numbers.
  const [gone, setGone] = useState(0);
  useEffect(() => {
    const kept = photos.current;
    return () => {
      for (const photo of kept.values()) {
        URL.revokeObjectURL(photo.url);
      }
    };
  }, []);
  const sideOf = (file: File): CardSide => {
    const id = newId();
    const url = URL.createObjectURL(file);
    photos.current.set(id, { file, url });
    // Kept as it will be sent, made smaller first: forty photos as the camera
    // took them would be more than some phones will keep.
    void preparePhoto(file)
      .then((made) =>
        keepPhoto(
          id,
          made instanceof File ? made : new File([made], file.name, { type: made.type }),
        ),
      )
      .catch(() => setKeeping(false));
    return { id, url };
  };

  // A pile kept from before comes back as the page opens: its cards, their
  // numbers, and which photos had already reached the server.
  useEffect(() => {
    let left = false;
    keptPile()
      .then((pile) => {
        if (left) {
          return;
        }
        setKeeping(true);
        if (pile) {
          setCards(
            pile.cards.map((card) => ({
              id: card.id,
              sides: card.sides.flatMap((sideId) => {
                const file = pile.photos.get(sideId);
                if (!file) {
                  return [];
                }
                const url = URL.createObjectURL(file);
                photos.current.set(sideId, { file, url });
                return [{ id: sideId, url }];
              }),
            })),
          );
          setGone(pile.gone);
          sentSides.current = new Map(pile.sent);
          setFromBefore(pile.cards.length);
        }
      })
      // A device that will not keep a pile: the page works as it did, and asks before it is left.
      .catch(() => {})
      .finally(() => {
        if (!left) {
          setRestored(true);
        }
      });
    return () => {
      left = true;
    };
  }, []);

  // Every change to the pile is written down, once the look for an earlier one is over.
  useEffect(() => {
    if (!restored) {
      return;
    }
    const written =
      cards.length === 0 ? clearPile() : keepPile({ cards, gone, sent: sentSides.current });
    written.catch(() => setKeeping(false));
  }, [cards, gone, restored]);
  const goneNow = useRef(gone);
  goneNow.current = gone;
  const kept = restored && keeping;
  const keptNow = useRef(kept);
  keptNow.current = kept;

  // The app opens from the device whether or not the session is still good, and
  // this page asks the server for nothing until Import. So it asks once, now:
  // a session that has run out is said before a sitting is photographed, not after.
  useEffect(() => {
    void fetchMe().catch(() => {});
  }, []);
  // A pile the device is not keeping exists only here. While there is one,
  // signing in again opens beside this page. A kept pile is still here after.
  const holding = cards.length > 0 && !kept;
  useEffect(() => (holding ? holdWork() : undefined), [holding]);

  // Read at the moment someone tries to leave, so they are refs: they must never lag a render behind.
  const pile = useRef(cards);
  pile.current = cards;
  const leavingOnPurpose = useRef(false);
  const blocker = useBlocker({
    // A kept pile is here when the cook comes back, so leaving it asks nothing.
    shouldBlockFn: () => pile.current.length > 0 && !keptNow.current && !leavingOnPurpose.current,
    withResolver: true,
    enableBeforeUnload: () =>
      pile.current.length > 0 && !keptNow.current && !leavingOnPurpose.current,
  });

  const send = async () => {
    const waiting = pile.current;
    const total = waiting.length;
    let sent = 0;
    setProblem(undefined);
    setSending({ sent, total });
    try {
      for (const [index, card] of waiting.entries()) {
        const sides: string[] = [];
        for (const side of card.sides) {
          let asset = sentSides.current.get(side.id);
          const photo = photos.current.get(side.id);
          if (!asset && photo) {
            asset = (await uploadAsset(photo.file, "original")).id;
            sentSides.current.set(side.id, asset);
            // Written down at once: after a reload, a second try must not send this photo again.
            void keepPile({
              cards: pile.current,
              gone: goneNow.current,
              sent: sentSides.current,
            }).catch(() => {});
          }
          if (asset) {
            sides.push(asset);
          }
        }
        // The list will call it by its place in the sitting, as the pile does.
        await start.mutateAsync({ kind: "photo", photos: sides, card: gone + index + 1 });
        sent += 1;
        // A card that has been sent leaves the pile: it is the server's now.
        setCards((now) => removeCard(now, card.id));
        setGone((count) => count + 1);
        setSending({ sent, total });
      }
      leavingOnPurpose.current = true;
      void navigate({ to: "/", search: {} });
    } catch (error) {
      setProblem(stopText(sent, total - sent, error, keptNow.current));
    } finally {
      setSending(undefined);
    }
  };

  return (
    <CaptureScreen
      cards={cards}
      numberFrom={gone + 1}
      backLabel="Add a recipe"
      offline={!online}
      signedOut={signedOut}
      kept={kept}
      restoring={!restored}
      fromBefore={fromBefore}
      sending={sending}
      problem={problem}
      asked={blocker.status === "blocked"}
      onStay={() => {
        if (blocker.status === "blocked") {
          blocker.reset();
        }
      }}
      onLeave={() => {
        leavingOnPurpose.current = true;
        if (blocker.status === "blocked") {
          blocker.proceed();
        } else {
          void navigate({ to: "/add" });
        }
      }}
      onAddCards={(files) =>
        setCards((now) =>
          addCards(
            now,
            files.map((file) => ({ id: newId(), sides: [sideOf(file)] })),
          ),
        )
      }
      onAddSide={(cardId, file) => setCards((now) => addSide(now, cardId, sideOf(file)))}
      onRetake={(cardId, sideId, file) =>
        setCards((now) => retakeSide(now, cardId, sideId, sideOf(file)))
      }
      onRemoveSide={(cardId, sideId) => setCards((now) => removeSide(now, cardId, sideId))}
      onSwapSides={(cardId) => setCards((now) => swapSides(now, cardId))}
      onRemoveCard={(cardId) => setCards((now) => removeCard(now, cardId))}
      onJoin={(cardId) => setCards((now) => joinToPrevious(now, cardId))}
      onImport={() => void send()}
    />
  );
}
