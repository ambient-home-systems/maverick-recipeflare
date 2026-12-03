import { describe, expect, it } from "vitest";
import { captionsText } from "../src/imports/captions";

// Invented captions, laid out as yt-dlp hands each kind over.
describe("captionsText", () => {
  it("keeps the words of written captions, without the file's own parts", () => {
    const vtt = `WEBVTT
Kind: captions
Language: en

1
00:00:00.000 --> 00:00:02.500 align:start position:0%
You need <b>two eggs</b> and a cup of milk.

2
00:00:02.500 --> 00:00:05.000
Whisk them &amp; pour into the pan.
`;
    expect(captionsText(vtt)).toBe(
      "You need two eggs and a cup of milk.\nWhisk them & pour into the pan.",
    );
  });

  it("leaves out the repeats of captions that roll up the screen", () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:01.000
so you need

00:00:01.000 --> 00:00:02.000
so you need<00:00:01.200><c> two</c><00:00:01.400><c> eggs</c>

00:00:02.000 --> 00:00:02.010
so you need two eggs

00:00:02.010 --> 00:00:03.000
then whisk them
`;
    expect(captionsText(vtt)).toBe("so you need two eggs\nthen whisk them");
  });

  it("gives nothing for a file with nothing said", () => {
    expect(captionsText("WEBVTT\n\nNOTE nothing here\n")).toBe("");
  });
});
