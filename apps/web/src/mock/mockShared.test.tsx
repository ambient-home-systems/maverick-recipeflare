import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderAt } from "../test-utils";

afterEach(cleanup);

describe("the mock shared page", () => {
  it.each([
    ["", "A TikTok video"],
    ["?scene=page", "A page on kitchen.example.com"],
    ["?scene=recipe", "A YouTube video"],
    ["?scene=waiting", "An Instagram video"],
  ])("draws %s as %s, with Import", async (search, heading) => {
    await renderAt(`/mock/shared${search}`);
    expect(await screen.findByRole("heading", { name: heading })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import" })).toBeTruthy();
  });

  it("says what the household already has", async () => {
    await renderAt("/mock/shared?scene=recipe");
    expect(await screen.findByText(/You already have a recipe from this video/)).toBeTruthy();
    cleanup();
    await renderAt("/mock/shared?scene=waiting");
    expect(await screen.findByText(/ready to review/)).toBeTruthy();
  });

  it("draws a share with no link, and one made offline", async () => {
    await renderAt("/mock/shared?scene=nothing");
    expect(await screen.findByText("There is no link in what was shared")).toBeTruthy();
    cleanup();
    await renderAt("/mock/shared?scene=offline");
    expect(
      ((await screen.findByRole("button", { name: "Import" })) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("leads to the list on Import", async () => {
    const { router } = await renderAt("/mock/shared");
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mock/list"));
  });
});
