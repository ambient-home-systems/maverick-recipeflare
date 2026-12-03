import { type Asset, type VideoPart, videoSourceParts } from "@recipeflare/schema";

/**
 * What review says about a video's draft: which parts of the video it was
 * written from, and the words themselves, part by part (docs/phase-3-plan.md §8).
 */

/** Each part of a video, as the line at the top of review names it. */
const PART_WORDS: Record<VideoPart, string> = {
  post: "its post text",
  captions: "its captions",
  heard: "what was said in it",
  screen: "the words on screen",
};

/** The parts of a video a draft was written from, in words: "its post text and what was said in it". */
export function writtenFrom(sourceText: string | null): string | null {
  const parts = videoSourceParts(sourceText ?? "").map((part) => PART_WORDS[part.part]);
  if (parts.length === 0) {
    return null;
  }
  return parts.length === 1
    ? (parts[0] ?? null)
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** The words a video's draft was written from, under the headings review shows them with. */
export function originalParts(sourceText: string | null): { label: string; text: string }[] {
  return videoSourceParts(sourceText ?? "").map(({ label, text }) => ({ label, text }));
}

/** What the words a video's draft was written from are called when they are kept with the recipe. */
export const VIDEO_WORDS_FILE = "From the video.txt";

/**
 * The words a video's draft was written from, as the file kept with the recipe
 * (decision 7 of the Phase 3 plan): a note holds 4,000 characters, a transcript
 * is often longer. The cook can remove it in review like any attachment.
 */
export function videoWordsFile(sourceText: string): File {
  return new File([`${sourceText.trim()}\n`], VIDEO_WORDS_FILE, {
    type: "text/plain;charset=utf-8",
  });
}

/** The file of a video's words as an attachment of the recipe in review, after any the import has. */
export function videoWordsAsset(id: string, file: File): Asset {
  return {
    id,
    role: "attachment",
    position: 2000,
    contentType: file.type,
    sizeBytes: file.size,
    width: null,
    height: null,
    hasVariants: false,
    originalFilename: file.name,
    createdAt: new Date().toISOString(),
  };
}

/** A picture to show beside the draft, as review is given it. */
type Picture = { id: string; url: string; alt: string };

/**
 * What a video's review shows as the original: its words, part by part when
 * there are several, and its picture. Nothing, when the video gave neither.
 */
export function videoOriginal(
  sourceText: string | null,
  picture: Picture | null,
):
  | {
      title: string;
      caption: string;
      text?: string;
      parts?: { label: string; text: string }[];
      photos: Picture[];
    }
  | undefined {
  const parts = originalParts(sourceText);
  if (parts.length === 0 && picture === null) {
    return undefined;
  }
  return {
    title: "Original",
    caption:
      parts.length > 1
        ? "What the video gave, part by part, as it was read. A line only heard in the video is marked check."
        : parts.length === 1
          ? "The post's text, as it was read."
          : "The video's picture. Open the video to see the rest.",
    ...(parts.length === 1 ? { text: parts[0]?.text } : {}),
    ...(parts.length > 1 ? { parts } : {}),
    photos: picture ? [picture] : [],
  };
}
