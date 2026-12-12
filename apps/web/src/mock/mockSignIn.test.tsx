import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { memberLine } from "../pages/manage/MembersScreen";
import { renderAt } from "../test-utils";

afterEach(cleanup);

/** The mock answers after a pause, as a phone asking for a passkey does. */
const LATER = { timeout: 3000 };

describe("the mock sign-in pages", () => {
  it.each([
    ["/mock/sign-in", "Sign in"],
    ["/mock/sign-in?scene=needs-setup", "Set up Recipeflare"],
    ["/mock/setup", "Set up Recipeflare"],
    ["/mock/setup?scene=owner", "A passkey for the owner"],
    ["/mock/invite", "You’re invited"],
    ["/mock/invite?scene=passkey", "A new passkey"],
    ["/mock/invite?scene=ended", "This invite has ended"],
  ])("draws %s full screen, as %s", async (path, heading) => {
    await renderAt(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  });

  it("leads to the list once a passkey signs in", async () => {
    const { router } = await renderAt("/mock/sign-in");
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mock/list"), LATER);
  });

  it("says a refused passkey in the notice", async () => {
    await renderAt("/mock/sign-in?scene=refused");
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect((await screen.findByRole("alert", {}, LATER)).textContent).toContain(
      "not one this household knows",
    );
  });

  it("names a passkey invite's member", async () => {
    await renderAt("/mock/invite?scene=passkey");
    expect((await screen.findByText(/can add a passkey on this device/)).textContent).toBe(
      "Sam sent this so that Alex can add a passkey on this device.",
    );
  });
});

it("ends an invite used meanwhile, offering nothing that can only fail again", async () => {
  await renderAt("/mock/invite?scene=used");
  fireEvent.click(await screen.findByRole("button", { name: "Make a passkey" }));
  expect(
    await screen.findByRole("heading", { level: 1, name: "This invite has ended" }, LATER),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Make a passkey" })).toBeNull();
  expect(screen.queryByText(/This invite works once/)).toBeNull();
});

describe("the mock Your sign-in", () => {
  it("lists passkeys, the Shortcut's tokens and sessions, with dates in words", async () => {
    await renderAt("/mock/your-sign-in");
    const passkeys = await screen.findByRole("list", { name: "Passkeys" });
    expect(within(passkeys).getByText("Made Dec 1 · Last used today")).toBeTruthy();
    expect(within(passkeys).getByText("Made Dec 3 · Last used Dec 9")).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "iPhone Shortcut" })).getByText("Sam's iPhone"),
    ).toBeTruthy();
    const sessions = screen.getByRole("list", { name: "Where you’re signed in" });
    expect(within(sessions).getByText("this device")).toBeTruthy();
    // A session is not opened: it has no button of its own.
    expect(within(sessions).queryByRole("button")).toBeNull();
  });

  it("shows a token once, with the header to copy and the Shortcut's steps", async () => {
    await renderAt("/mock/your-sign-in");
    fireEvent.click(await screen.findByRole("button", { name: "Make a token" }));
    fireEvent.click(screen.getByRole("button", { name: "Make the token" }));
    expect(screen.getByText("Name the phone, so you know which to remove.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Which phone is it for?"), {
      target: { value: "Alex's iPhone" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Make the token" }));
    const header = (await screen.findByLabelText(
      "Authorization header",
      {},
      LATER,
    )) as HTMLInputElement;
    expect(header.value).toMatch(/^Bearer rfd_/);
    expect(header.readOnly).toBe(true);
    expect(screen.getByText(/It is shown only now/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText("Copied.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    // Gone once the sheet is closed; the new token is in the list.
    await waitFor(() => expect(screen.queryByLabelText("Authorization header")).toBeNull());
    expect(
      within(screen.getByRole("list", { name: "iPhone Shortcut" })).getByText("Alex's iPhone"),
    ).toBeTruthy();
  });

  it("asks before removing the last passkey, and says what that means", async () => {
    await renderAt("/mock/your-sign-in?scene=last-passkey");
    fireEvent.click(await screen.findByRole("button", { name: /iCloud Keychain/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByRole("dialog", { name: "Remove this passkey?" })).toBeTruthy();
    expect(screen.getByText(/It is your last passkey/)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep it" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove" })),
    );
  });

  it("offers no tokens where the install has none", async () => {
    await renderAt("/mock/your-sign-in?scene=no-shortcut");
    await screen.findByRole("list", { name: "Passkeys" });
    expect(screen.queryByRole("heading", { name: "iPhone Shortcut" })).toBeNull();
  });

  it("signs in again from the band, and the page comes back", async () => {
    await renderAt("/mock/your-sign-in?scene=signed-out");
    expect(await screen.findByText("Sign in to see your sign-in")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    const sheet = screen.getByRole("dialog", { name: "Sign in again" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByRole("list", { name: "Passkeys" }, LATER)).toBeTruthy();
    expect(screen.queryByText(/You have been signed out/)).toBeNull();
  });
});

describe("the mock Members", () => {
  it("lists the members with how each signs in", async () => {
    await renderAt("/mock/members");
    const list = await screen.findByRole("list", { name: "Members" });
    expect(within(list).getByText("2 passkeys · 1 Shortcut · Signed in today")).toBeTruthy();
    expect(within(list).getByText("1 passkey · Signed in Dec 10")).toBeTruthy();
    expect(within(list).getByText("Disabled: cannot sign in")).toBeTruthy();
    const invites = screen.getByRole("list", { name: "Open invites" });
    expect(within(invites).getByText("For Jordan")).toBeTruthy();
    expect(within(invites).getByText("A passkey for Alex")).toBeTruthy();
  });

  it("makes an invite and shows its link once, to share or copy", async () => {
    await renderAt("/mock/members");
    fireEvent.click(await screen.findByRole("button", { name: "Invite someone" }));
    fireEvent.change(screen.getByLabelText("Their name (optional)"), {
      target: { value: "Robin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Make the invite" }));
    const link = (await screen.findByLabelText("Invite link", {}, LATER)) as HTMLInputElement;
    expect(link.value).toMatch(/\/invite#/);
    expect(screen.getByText(/works once, for seven days/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByText("Shared.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByLabelText("Invite link")).toBeNull());
    expect(
      within(screen.getByRole("list", { name: "Open invites" })).getByText("For Robin"),
    ).toBeTruthy();
  });

  it("never offers to disable the owner", async () => {
    await renderAt("/mock/members");
    fireEvent.click(await screen.findByRole("button", { name: /^Sam/ }));
    const sheet = screen.getByRole("dialog", { name: "Sam" });
    expect(within(sheet).queryByRole("button", { name: "Disable" })).toBeNull();
    expect(within(sheet).getByText("The owner cannot be disabled.")).toBeTruthy();
  });

  it("asks the owner about their own sign-out in their own words", async () => {
    await renderAt("/mock/members");
    fireEvent.click(await screen.findByRole("button", { name: /^Sam/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    const question = screen.getByRole("dialog", { name: "Sign out everywhere?" });
    expect(within(question).getByText(/signed in as you is signed out, this one too/)).toBeTruthy();
    expect(within(question).queryByText(/disable/)).toBeNull();
  });

  it("asks before disabling a member, and lets them back in", async () => {
    await renderAt("/mock/members");
    fireEvent.click(await screen.findByRole("button", { name: /^Alex/ }));
    fireEvent.click(screen.getByRole("button", { name: "Disable" }));
    expect(screen.getByRole("dialog", { name: "Disable Alex?" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("dialog"))
        .getAllByRole("button", { name: "Disable" })
        .at(-1) as HTMLElement,
    );
    expect(await screen.findByText("Alex is disabled.", {}, LATER)).toBeTruthy();
    // Disable has gone; focus is on what stands in its place, not lost to the page.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Let them sign in again" }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Let them sign in again" }));
    expect(await screen.findByText("Alex can sign in again.", {}, LATER)).toBeTruthy();
  });

  it("puts a refused address under its box", async () => {
    await renderAt("/mock/members?scene=refused");
    fireEvent.click(await screen.findByRole("button", { name: /^Alex/ }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "sam@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Another member has that address/, {}, LATER)).toBeTruthy();
    expect(screen.getByLabelText("Email address").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("a member's line", () => {
  it("counts passkeys and Shortcuts, and says never signed in", () => {
    const member = {
      id: "019b1a00-0000-7000-8000-000000000009",
      email: null,
      displayName: "Robin",
      role: "member" as const,
      disabled: false,
      passkeys: 0,
      devices: 2,
      lastSignedInAt: null,
    };
    expect(memberLine(member, "2026-12-12")).toBe("0 passkeys · 2 Shortcuts · Never signed in");
  });
});
