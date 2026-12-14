/** Puts words on the clipboard. Answers whether it could: a browser may refuse. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The phone's share sheet for a link, where there is one: `undefined` where the
 * browser has none, so that a screen offers no Share button. Answers whether it was shared.
 */
export function shareLink(): ((link: string) => Promise<boolean>) | undefined {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return undefined;
  }
  return async (link) => {
    try {
      await navigator.share({ title: "Recipeflare", url: link });
      return true;
    } catch {
      return false;
    }
  };
}
