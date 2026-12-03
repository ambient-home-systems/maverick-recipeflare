import type { ImportJob } from "@recipeflare/schema";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ImportRow, importHost, importStatus } from "./ImportRow";

const AT = "2026-12-02T12:00:00.000Z";

/** A video import as the list is given it. */
function video(over: Partial<ImportJob> = {}): ImportJob {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    kind: "video",
    status: "running",
    stage: null,
    sourceUrl: "https://www.tiktok.com/@a_cook/video/7400000000000000001",
    result: null,
    error: null,
    attempts: 1,
    recipeId: null,
    platform: "tiktok",
    createdAt: AT,
    updatedAt: AT,
    finishedAt: null,
    ...over,
  };
}

describe("a video import in the list", () => {
  it("is called by its platform, until it has a title", () => {
    render(
      <ul>
        <ImportRow job={video()} />
      </ul>,
    );

    expect(screen.getByText("TikTok video")).toBeTruthy();
    expect(screen.getByText("Reading the post…")).toBeTruthy();
  });

  it("says where it came from in a few words", () => {
    expect(importHost(video())).toBe("a TikTok video");
    expect(importHost(video({ platform: "youtube" }))).toBe("a YouTube video");
    expect(importHost(video({ platform: "instagram" }))).toBe("an Instagram video");
    expect(importHost(video({ platform: undefined }))).toBe("a video");
  });

  it("says it is being written up once a model is at work on it", () => {
    expect(importStatus(video({ stage: "build" }))).toBe("Writing it up");
    expect(importStatus(video({ status: "queued" }))).toBe("Waiting to start");
  });

  it("says which stage of a video it is at", () => {
    expect(importStatus(video({ stage: "post" }))).toBe("Reading the post");
    expect(importStatus(video({ stage: "download" }))).toBe("Fetching the video");
    expect(importStatus(video({ stage: "listen:1" }))).toBe("Listening to the video");
    expect(importStatus(video({ stage: "listen:3" }))).toBe("Listening to the video");
    expect(importStatus(video({ stage: "frames" }))).toBe("Reading the words on screen");
    expect(importStatus(video({ stage: "details" }))).toBe("Writing it up");
    expect(importStatus(video({ stage: "translate" }))).toBe("Translating it");
  });
});
