import { clear, createStore, delMany, get, keys, set, type UseStore } from "idb-keyval";

/**
 * A sitting's pile of photographed cards, kept on the device until it is sent.
 *
 * The pile used to live only in the page, so a reload, a phone that dropped
 * the tab while the camera was open, or signing in again lost every photo of
 * a sitting. It is now written to the device's own database as it is made:
 * each photo by itself, and the pile's shape (which sides make which card)
 * beside them. Nothing here is sent anywhere.
 *
 * Every function rejects on a device that will not keep it (a private window,
 * no room left). The page then goes on as it did before, and says so.
 */

/** Raise this when what is kept changes shape: a pile in the old shape is then let go. */
const SHAPE = 1;
const SITTING = "sitting";
const photoKey = (sideId: string) => `photo:${sideId}`;

type KeptSitting = {
  shape: number;
  /** Each card as its sides' IDs, in order. */
  cards: { id: string; sides: string[] }[];
  /** How many cards of this sitting have been sent, so the rest keep their numbers. */
  gone: number;
  /** Sides that reached the server and the asset each became, so none is sent twice. */
  sent: [sideId: string, assetId: string][];
};

/** A pile as the page holds it, as far as keeping it goes. */
export type Pile = {
  cards: readonly { id: string; sides: readonly { id: string }[] }[];
  gone: number;
  sent: ReadonlyMap<string, string>;
};

/** A pile read back: its shape, and the photo of each side that is still here. */
export type KeptPile = {
  cards: { id: string; sides: string[] }[];
  gone: number;
  sent: Map<string, string>;
  photos: Map<string, File>;
};

let opened: UseStore | undefined;
/** Its own database, apart from the copy of the recipes, so that clearing one never touches the other. */
function store(): UseStore {
  opened ??= createStore("recipeflare-capture", "pile");
  return opened;
}

/** Keeps one side's photo, as it will be sent. */
export async function keepPhoto(sideId: string, photo: File): Promise<void> {
  await set(photoKey(sideId), photo, store());
}

/**
 * Keeps the pile's shape, and lets go of the photo of any side the pile no
 * longer has: one retaken, removed, or sent with its card.
 */
export async function keepPile(pile: Pile): Promise<void> {
  const sitting: KeptSitting = {
    shape: SHAPE,
    cards: pile.cards.map((card) => ({ id: card.id, sides: card.sides.map((side) => side.id) })),
    gone: pile.gone,
    sent: [...pile.sent],
  };
  await set(SITTING, sitting, store());
  const wanted = new Set(sitting.cards.flatMap((card) => card.sides.map(photoKey)));
  const stale = (await keys<string>(store())).filter(
    (key) => key.startsWith("photo:") && !wanted.has(key),
  );
  if (stale.length > 0) {
    await delMany(stale, store());
  }
}

/**
 * The pile kept from before, or null when there is none. A side whose photo
 * is not here (its write never finished) is left out, and a card left with no
 * side goes with it: what comes back can always be shown and sent.
 */
export async function keptPile(): Promise<KeptPile | null> {
  const sitting = await get<KeptSitting>(SITTING, store());
  if (!sitting || sitting.shape !== SHAPE || !Array.isArray(sitting.cards)) {
    return null;
  }
  const photos = new Map<string, File>();
  const cards: KeptPile["cards"] = [];
  for (const card of sitting.cards) {
    const sides: string[] = [];
    for (const sideId of card.sides) {
      const photo = await get<File>(photoKey(sideId), store());
      if (photo instanceof Blob) {
        photos.set(sideId, photo);
        sides.push(sideId);
      }
    }
    if (sides.length > 0) {
      cards.push({ id: card.id, sides });
    }
  }
  if (cards.length === 0) {
    return null;
  }
  return { cards, gone: sitting.gone, sent: new Map(sitting.sent), photos };
}

/** Lets the whole pile go: every card has been sent, or the last was removed. */
export async function clearPile(): Promise<void> {
  await clear(store());
}
