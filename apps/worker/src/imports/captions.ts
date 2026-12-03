import { LIMITS } from "@recipeflare/schema";
import { plainText } from "./url";

/**
 * The words of a caption file (WebVTT, as yt-dlp hands it over), as one text:
 * no header, no cue timings or settings, no styling, and none of the repeated
 * lines that a platform's own captions roll up the screen. What was said is
 * kept in order and nothing is added.
 */
export function captionsText(vtt: string): string {
  const lines: string[] = [];
  for (const raw of vtt.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (
      line === "" ||
      line === "WEBVTT" ||
      /^(?:WEBVTT\s|NOTE\b|STYLE\b|REGION\b|Kind:|Language:)/.test(line) ||
      /-->/.test(line) ||
      /^\d+$/.test(line)
    ) {
      continue;
    }
    // Word-by-word timings and styling: <00:00:01.000>, <c>…</c>, <b>, <i>.
    const words = plainText(line.replace(/<\d{2}:\d{2}[:.\d]*>/g, ""), LIMITS.pastedText)
      .replace(/\s+/g, " ")
      .trim();
    // A rolling caption repeats the line before it, or the end of it, as it scrolls.
    const last = lines.at(-1);
    if (words === "" || words === last || last?.endsWith(words)) {
      continue;
    }
    if (last !== undefined && words.startsWith(last)) {
      lines[lines.length - 1] = words;
      continue;
    }
    lines.push(words);
  }
  return lines.join("\n").slice(0, LIMITS.pastedText);
}
