import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderAt } from "../test-utils";

afterEach(cleanup);

const CHILI = "/mock/recipe/sunday-beef-and-bean-chili";
const LENTIL = "/mock/recipe/lemony-red-lentil-soup";
const TOAST = "/mock/recipe/cinnamon-toast";

const heart = () => screen.getByRole("button", { name: "Favourite" });
const stars = () => within(screen.getByRole("radiogroup", { name: "Your rating" }));
const timeline = () => within(screen.getByRole("region", { name: "Made it" }));
const comments = () => within(screen.getByRole("region", { name: "Comments" }));

describe("the household's marks on a recipe", () => {
  it("shows the favourite beside the title and changes it", async () => {
    await renderAt(CHILI);
    expect(heart().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(heart());
    await waitFor(() => expect(heart().getAttribute("aria-pressed")).toBe("false"));
  });

  it("shows the member's stars and the household's average, and works the average out again", async () => {
    await renderAt(CHILI);
    expect(stars().getByRole("radio", { name: "5 stars" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByTestId("household-marks").textContent).toContain(
      "Household 4.5 from 2 ratings",
    );
    expect(screen.getByTestId("household-marks").textContent).toContain("Last made 7 Dec");

    fireEvent.click(stars().getByRole("radio", { name: "3 stars" }));
    await waitFor(() =>
      expect(screen.getByTestId("household-marks").textContent).toContain(
        "Household 3.5 from 2 ratings",
      ),
    );
  });

  it("clears a rating when its own star is pressed again", async () => {
    await renderAt(CHILI);
    fireEvent.click(stars().getByRole("radio", { name: "5 stars" }));
    await waitFor(() =>
      expect(screen.getByTestId("household-marks").textContent).toContain("4 from 1 rating"),
    );
    expect(
      stars()
        .getAllByRole("radio")
        .every((star) => star.getAttribute("aria-checked") === "false"),
    ).toBe(true);
  });

  it("keeps focus on the heart while the change is under way, and ignores a second press", async () => {
    await renderAt(CHILI);
    heart().focus();
    fireEvent.click(heart());
    expect(document.activeElement).toBe(heart());
    expect(heart().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(heart());
    await waitFor(() => expect(heart().getAttribute("aria-disabled")).toBeNull());
    expect(heart().getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(heart());
  });

  it("moves along the stars with the arrow keys and sends only where they rest", async () => {
    await renderAt(CHILI);
    const five = stars().getByRole("radio", { name: "5 stars" });
    five.focus();
    fireEvent.keyDown(five, { key: "ArrowLeft" });
    fireEvent.keyDown(stars().getByRole("radio", { name: "4 stars" }), { key: "ArrowLeft" });
    const three = stars().getByRole("radio", { name: "3 stars" });
    expect(document.activeElement).toBe(three);
    expect(three.getAttribute("aria-checked")).toBe("true");
    // Nothing is sent until the arrows rest: the household's average is as it was.
    expect(screen.getByTestId("household-marks").textContent).toContain("4.5 from 2 ratings");
    await waitFor(
      () =>
        expect(screen.getByTestId("household-marks").textContent).toContain("3.5 from 2 ratings"),
      { timeout: 2000 },
    );
  });

  it("says nothing of the household on a recipe nobody rated or made", async () => {
    await renderAt(TOAST);
    expect(screen.queryByTestId("household-marks")).toBeNull();
    expect(stars().getAllByRole("radio")).toHaveLength(5);
  });

  it("says so when a change is refused, and keeps the mark as it was", async () => {
    await renderAt(`${CHILI}?scene=refused`);
    fireEvent.click(heart());
    expect(await screen.findByText(/That could not be saved/)).toBeTruthy();
    expect(heart().getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the marks offline and lets nothing change them", async () => {
    await renderAt(`${CHILI}?scene=offline`);
    expect((heart() as HTMLButtonElement).disabled).toBe(true);
    expect(
      stars()
        .getAllByRole("radio")
        .every((star) => (star as HTMLButtonElement).disabled),
    ).toBe(true);
  });
});

describe("the made-it timeline", () => {
  it("shows the three newest and then all of them", async () => {
    await renderAt(CHILI);
    const list = () => within(timeline().getByRole("list", { name: "Times it was made" }));
    expect(list().getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(timeline().getByRole("button", { name: "Show all 7 times" }));
    expect(list().getAllByRole("listitem")).toHaveLength(7);
  });

  it("adds today, with a note, only when Save is pressed", async () => {
    await renderAt(LENTIL);
    fireEvent.click(timeline().getByRole("button", { name: "I made this" }));
    const sheet = within(screen.getByRole("dialog", { name: "I made this" }));
    expect((sheet.getByLabelText("Day") as HTMLInputElement).value).toBe("2026-12-12");
    fireEvent.change(sheet.getByLabelText("Note"), { target: { value: "Extra lemon." } });
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(timeline().getByText("Extra lemon.")).toBeTruthy();
    expect(timeline().getByText("Today")).toBeTruthy();
  });

  it("adds nothing when the sheet is cancelled", async () => {
    await renderAt(TOAST);
    fireEvent.click(timeline().getByRole("button", { name: "I made this" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(timeline().getByText(/Nobody has marked it as made yet/)).toBeTruthy();
  });

  it("refuses a day that has not come yet", async () => {
    await renderAt(TOAST);
    fireEvent.click(timeline().getByRole("button", { name: "I made this" }));
    const sheet = within(screen.getByRole("dialog", { name: "I made this" }));
    fireEvent.change(sheet.getByLabelText("Day"), { target: { value: "2026-12-25" } });
    expect(sheet.getByText("That day has not come yet.")).toBeTruthy();
  });

  it("lets the owner change their own entries and delete anyone's", async () => {
    await renderAt(CHILI);
    const list = within(timeline().getByRole("list", { name: "Times it was made" }));
    const [mine, alexs] = list.getAllByRole("listitem");
    expect(within(mine as HTMLElement).getByRole("button", { name: /Change/ })).toBeTruthy();
    expect(within(alexs as HTMLElement).queryByRole("button", { name: /Change/ })).toBeNull();
    expect(within(alexs as HTMLElement).getByRole("button", { name: /Delete/ })).toBeTruthy();
  });

  it("gives a member no way to change or delete another's entry", async () => {
    await renderAt(`${CHILI}?scene=member`);
    const list = within(timeline().getByRole("list", { name: "Times it was made" }));
    const [sams, alexs] = list.getAllByRole("listitem");
    expect(within(sams as HTMLElement).queryByRole("button")?.textContent ?? "").not.toMatch(
      /Change|Delete/,
    );
    expect(within(alexs as HTMLElement).getByRole("button", { name: /Change/ })).toBeTruthy();
  });
});

describe("comments", () => {
  it("lists them oldest first and posts a new one at the end", async () => {
    await renderAt(CHILI);
    const items = () => within(comments().getByRole("list")).getAllByRole("listitem");
    expect(items()).toHaveLength(3);
    fireEvent.change(comments().getByLabelText("Add a comment"), {
      target: { value: "Try it with beer." },
    });
    fireEvent.click(comments().getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(items()).toHaveLength(4));
    expect(items().at(-1)?.textContent).toContain("Try it with beer.");
    expect((comments().getByLabelText("Add a comment") as HTMLTextAreaElement).value).toBe("");
  });

  it("invites the first one on a recipe that has none", async () => {
    await renderAt(TOAST);
    expect(comments().getByText(/No comments yet/)).toBeTruthy();
  });

  it("needs a connection to post, and offers no box without one", async () => {
    await renderAt(`${CHILI}?scene=offline`);
    expect(comments().getByText("Comments need a connection.")).toBeTruthy();
    expect(comments().queryByRole("textbox")).toBeNull();
    expect(comments().queryByRole("button", { name: "Post comment" })).toBeNull();
  });

  it("refuses an empty comment under the box, rather than greying the button", async () => {
    await renderAt(CHILI);
    const post = comments().getByRole("button", { name: "Post comment" }) as HTMLButtonElement;
    expect(post.disabled).toBe(false);
    fireEvent.click(post);
    expect(comments().getByText("Write the comment first.")).toBeTruthy();
    expect(within(comments().getByRole("list")).getAllByRole("listitem")).toHaveLength(3);
  });
});
