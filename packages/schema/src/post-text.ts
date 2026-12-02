import { readQuantity } from "./parse-ingredient";
import { videoLink } from "./url";

/**
 * What a video's post text says about itself (docs/phase-3-plan.md §4.2 and
 * §4.4): whether it holds a recipe worth writing up before anything is
 * downloaded, and which websites it names. Rules, not a model, and run before
 * a model is asked anything.
 */

/** A bullet at the start of a piece: "-", "•", "*", "–", "—", "▪". */
const BULLET = /^[-•*–—▪◦·]\s*/;

/**
 * A post's text in pieces: its lines, and the bullets within a line, since
 * some posts run a whole ingredient list onto one line ("Ingredients: - 2 eggs - 1 cup milk").
 */
export function postPieces(text: string): string[] {
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s[-•*–—▪]\s(?=\S)/))
    .map((piece) => piece.trim().replace(BULLET, "").trim())
    .filter((piece) => piece !== "");
}

/** A piece that starts with an amount and has words after it: "2 chicken breasts, sliced". */
function isAmountLine(piece: string): boolean {
  // "Ingredients: 2 eggs" starts its list after the heading.
  const body = piece.replace(/^ingredients?\s*:\s*/i, "");
  const read = readQuantity(body);
  return read !== null && /[a-z]/i.test(read.rest) && read.rest.trim().length >= 2;
}

/** A piece that reads as a numbered step: "1. Boil the noodles", "Step 2: Toss". */
const NUMBERED = /^(?:step\s*)?\d{1,2}\s*[.):-]\s*\S/i;
/** A heading over the steps. */
const STEPS_HEADING =
  /^(?:instructions?|method|directions?|steps?|how to make( it)?|to make|preparation)\b\s*:?/i;

/** The sentences of a piece that are long enough to be an instruction. */
const sentences = (piece: string) =>
  piece.split(/[.!?]+(?:\s|$)/).filter((sentence) => sentence.trim().split(/\s+/).length >= 4);

/**
 * Whether a post's text holds a recipe: at least three ingredient lines that
 * start with an amount, and after the first of them something that reads as
 * steps (numbered lines, a heading over them, or two or more sentences). A
 * wrong "no" costs a download; a wrong "yes" costs one model call, which then
 * finds no recipe and the import goes on without it.
 */
export function postHasRecipe(text: string | null): boolean {
  if (text === null) {
    return false;
  }
  const pieces = postPieces(text);
  const first = pieces.findIndex(isAmountLine);
  if (first === -1 || pieces.filter(isAmountLine).length < 3) {
    return false;
  }
  // What follows the ingredients: the pieces that are not ingredient lines, and the
  // sentences an ingredient line runs on into ("½ cup parmesan. Brown the chicken…").
  const after = pieces.slice(first).flatMap((piece) => {
    if (!isAmountLine(piece)) {
      return [piece];
    }
    const [, ...rest] = piece.split(/[.!?]+\s+/);
    return rest.length > 0 ? [rest.join(". ")] : [];
  });
  if (after.some((piece) => NUMBERED.test(piece) || STEPS_HEADING.test(piece))) {
    return true;
  }
  return after.flatMap(sentences).length >= 2;
}

/**
 * Endings a named website is taken to have. A bare word with a dot is not a
 * site ("e.g", "1.5"): only these endings are. Two-letter endings that are
 * also words ("it", "me", "us") are left out, so that "the pot.It thickens" is
 * not a site.
 */
const ENDINGS = [
  "com",
  "net",
  "org",
  "co.uk",
  "co.nz",
  "com.au",
  "co",
  "io",
  "ca",
  "uk",
  "au",
  "nz",
  "info",
  "blog",
  "recipes",
  "kitchen",
  "cooking",
  "food",
];

const ENDING = ENDINGS.map((ending) => ending.replace(".", "\\.")).join("|");
/** A full web address, or a bare name with a known ending, perhaps with a path. */
const SITE = new RegExp(
  `(?<![@#\\w.-])(?:https?:\\/\\/[^\\s<>"'()]+|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${ENDING})(?![a-z0-9-])(?:\\/[^\\s<>"'()]*)?)`,
  "gi",
);

/** The most sites offered from one post. */
const MOST = 3;

/**
 * The websites a post's text names, as addresses review can offer: a full
 * link as written, or a bare name ("holmescooking.com") with `https://`
 * before it. The platforms' own addresses, hashtags, @-names and email
 * addresses are left out. A post can name a site loosely ("Recipe on
 * AtHolmescooking.com"), and the rule does not guess where a name starts:
 * review shows the address in a box the cook can correct.
 */
export function namedSites(text: string | null): string[] {
  if (text === null) {
    return [];
  }
  const found: string[] = [];
  for (const match of text.matchAll(SITE)) {
    const written = match[0].replace(/[.,;:!?…]+$/, "");
    const address = /^https?:\/\//i.test(written) ? written : `https://${written}`;
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      continue;
    }
    if (videoLink(url.toString()) !== null || isPlatform(url.hostname)) {
      continue;
    }
    const kept = url.toString().replace(/\/$/, "");
    if (!found.some((site) => site.toLowerCase() === kept.toLowerCase())) {
      found.push(kept);
    }
    if (found.length === MOST) {
      break;
    }
  }
  return found;
}

/** The video platforms' own hosts, which a post names for itself and never for its recipe. */
function isPlatform(host: string): boolean {
  const name = host.toLowerCase();
  return [
    "tiktok.com",
    "instagram.com",
    "youtube.com",
    "youtu.be",
    "facebook.com",
    "fb.watch",
  ].some((platform) => name === platform || name.endsWith(`.${platform}`));
}
