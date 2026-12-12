import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFullScreen, isSignInPage } from "../../shell/nav";
import { SignedOutBand, SignInAgainSheet } from "../../shell/SignedOutBand";
import { dayInSentence } from "../recipe/household";
import { InviteScreen } from "./InviteScreen";
import { SetupScreen } from "./SetupScreen";
import { SignInScreen } from "./SignInScreen";
import { CANCELED, problemOf } from "./signInOutcome";

afterEach(cleanup);

const INVITE = {
  kind: "new",
  household: "The Rivera kitchen",
  invitedBy: "Sam",
  name: "Alex",
  expiresAt: "2026-12-19T18:30:00.000Z",
} as const;

describe("where a refusal goes", () => {
  it("puts a field's under its box, a closed prompt quietly, and the rest in the notice", () => {
    expect(problemOf(null)).toEqual({});
    expect(problemOf({ ok: true })).toEqual({});
    expect(problemOf({ ok: false, field: "secret", message: "No." })).toEqual({
      field: "secret",
      message: "No.",
    });
    expect(problemOf({ ok: false, canceled: true })).toEqual({ canceled: true, message: CANCELED });
    expect(problemOf({ ok: false, message: "Down." })).toEqual({ message: "Down." });
  });
});

describe("the sign-in pages' frame", () => {
  it("fills the screen on the sign-in pages, and only there", () => {
    for (const path of ["/sign-in", "/setup", "/invite", "/mock/sign-in", "/mock/invite/"]) {
      expect(isSignInPage(path)).toBe(true);
      expect(isFullScreen(path)).toBe(true);
    }
    for (const path of ["/manage/members", "/mock/your-sign-in", "/inviting", "/setup/x"]) {
      expect(isSignInPage(path)).toBe(false);
    }
  });
});

describe("a day inside a sentence", () => {
  it("lowercases the words and never a month", () => {
    expect(dayInSentence("2026-12-12T07:10:00Z", "2026-12-12")).toBe("today");
    expect(dayInSentence("2026-12-11", "2026-12-12")).toBe("yesterday");
    expect(dayInSentence("2026-12-09", "2026-12-12")).toBe("Dec 9");
  });
});

describe("Sign in", () => {
  it("signs in with a passkey, and says a refusal in the notice", async () => {
    const onSignIn = vi.fn(async () => ({ ok: false as const, message: "Not one of ours." }));
    render(<SignInScreen onSignIn={onSignIn} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Not one of ours.");
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it("says a closed prompt without alarm", async () => {
    render(<SignInScreen onSignIn={async () => ({ ok: false, canceled: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText(CANCELED)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers no passkey where the browser has none, and none offline", () => {
    render(<SignInScreen onSignIn={async () => ({ ok: true })} unsupported />);
    expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("cannot use passkeys");
    cleanup();
    render(<SignInScreen onSignIn={async () => ({ ok: true })} offline />);
    expect(
      (screen.getByRole("button", { name: "Sign in with a passkey" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("offers setup, and nothing else, on an install with no members", () => {
    const onSetUp = vi.fn();
    render(<SignInScreen onSignIn={async () => ({ ok: true })} needsSetup={{ onSetUp }} />);
    expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Set it up" }));
    expect(onSetUp).toHaveBeenCalledOnce();
  });
});

describe("Setup", () => {
  it("asks for the secret and a name before the passkey, and sends both", async () => {
    const onSetUp = vi.fn(async () => ({ ok: true as const }));
    render(<SetupScreen ownerExists={false} onSetUp={onSetUp} />);
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    expect(screen.getByText("Paste the setup secret.")).toBeTruthy();
    expect(screen.getByText("Say what the household should call you.")).toBeTruthy();
    expect(onSetUp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Setup secret"), { target: { value: "s3cret" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: " Sam " } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    await waitFor(() => expect(onSetUp).toHaveBeenCalledWith({ secret: "s3cret", name: "Sam" }));
  });

  it("asks no name of an owner adding a passkey, and puts a wrong secret under its box", async () => {
    const onSetUp = vi.fn(async () => ({
      ok: false as const,
      field: "secret" as const,
      message: "That is not the setup secret.",
    }));
    render(<SetupScreen ownerExists onSetUp={onSetUp} />);
    expect(screen.queryByLabelText("Your name")).toBeNull();
    const box = screen.getByLabelText("Setup secret") as HTMLInputElement;
    expect(box.type).toBe("password");
    fireEvent.change(box, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    await screen.findByText("That is not the setup secret.");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(onSetUp).toHaveBeenCalledWith({ secret: "wrong" });
  });

  it("says so, and offers nothing, where no secret is set", () => {
    render(<SetupScreen ownerExists={false} onSetUp={async () => ({ ok: true })} notConfigured />);
    // It does not also say a secret was chosen.
    expect(screen.queryByText(/was chosen when Recipeflare was installed/)).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("SETUP_SECRET");
    expect(screen.queryByRole("button", { name: "Make a passkey" })).toBeNull();
  });
});

describe("An invite", () => {
  it("says who invited whom, fills in the name, and sends the one typed", async () => {
    const onAccept = vi.fn(async () => ({ ok: true as const }));
    render(
      <InviteScreen
        invite={{ state: "open", info: INVITE }}
        onAccept={onAccept}
        today="2026-12-12"
      />,
    );
    expect(screen.getByRole("heading", { name: "You’re invited" })).toBeTruthy();
    expect(screen.getByText(/invited you to/).textContent).toBe(
      "Sam invited you to The Rivera kitchen’s recipes.",
    );
    expect(screen.getByText("This invite works once, until Dec 19.")).toBeTruthy();
    const name = screen.getByLabelText("Your name") as HTMLInputElement;
    expect(name.value).toBe("Alex");
    fireEvent.change(name, { target: { value: "Alexandra" } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith("Alexandra"));
  });

  it("asks no name for a member's passkey", async () => {
    const onAccept = vi.fn(async () => ({ ok: true as const }));
    render(
      <InviteScreen
        invite={{ state: "open", info: { ...INVITE, kind: "passkey" } }}
        onAccept={onAccept}
      />,
    );
    expect(screen.getByRole("heading", { name: "A new passkey" })).toBeTruthy();
    expect(screen.queryByLabelText("Your name")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(undefined));
  });

  it("on an iPhone, ends by sending them to the app on the Home Screen", async () => {
    render(
      <InviteScreen
        invite={{ state: "open", info: INVITE }}
        onAccept={async () => ({ ok: true })}
        homeScreenNote
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Alex" })).toBeTruthy();
    expect(screen.getByText(/open Recipeflare from your Home Screen/)).toBeTruthy();
  });

  it("offers to sign out whoever is signed in, in place of the passkey", () => {
    const onSignOut = vi.fn();
    render(
      <InviteScreen
        invite={{ state: "open", info: INVITE }}
        onAccept={async () => ({ ok: true })}
        signedInAs={{ name: "Sam", onSignOut }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Make a passkey" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign Sam out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("says an invite has ended, and offers nothing", () => {
    render(<InviteScreen invite={{ state: "ended" }} onAccept={async () => ({ ok: true })} />);
    expect(screen.getByRole("heading", { name: "This invite has ended" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the band, signed in again with a passkey", () => {
  it("opens the sheet where the page is, and signs in from it", async () => {
    const onOpen = vi.fn();
    render(<SignedOutBand workHeld={false} action={{ kind: "passkey", onOpen }} />);
    expect(screen.getByText(/this page stays as it is/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(onOpen).toHaveBeenCalledOnce();
    cleanup();

    const onSignIn = vi.fn(async () => ({ ok: true as const }));
    render(<SignInAgainSheet open onClose={() => {}} onSignIn={onSignIn} name="Sam" />);
    expect(screen.getByRole("dialog", { name: "Sign in again" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    await waitFor(() => expect(onSignIn).toHaveBeenCalledOnce());
  });

  it("forgets an old refusal when the sheet is closed and opened again", async () => {
    const sheet = (open: boolean) => (
      <SignInAgainSheet
        open={open}
        onClose={() => {}}
        onSignIn={async () => ({ ok: false, message: "Not one of ours." })}
      />
    );
    const { rerender } = render(sheet(true));
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText("Not one of ours.")).toBeTruthy();
    rerender(sheet(false));
    rerender(sheet(true));
    expect(screen.queryByText("Not one of ours.")).toBeNull();
  });

  it("keeps Access's link, in a new tab while the page holds work", () => {
    render(
      <SignedOutBand
        workHeld
        action={{ kind: "link", href: "/cdn-cgi/access/login", newTab: true }}
      />,
    );
    const link = screen.getByRole("link", { name: "Sign in again, in a new tab" });
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
