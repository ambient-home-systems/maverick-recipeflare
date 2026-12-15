import type { AuthState, Member, MemberSummary, MySignIn } from "@recipeflare/schema";
import { startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepPhoto, keepPile } from "../api/pileStore";
import { markSignedOut } from "../api/session";
import { renderAt } from "../test-utils";
import { safeReturn } from "./SignInPages";

/**
 * The sign-in pages on the API (T6.5). The phone's half of a passkey is stood in
 * for: the browser's library answers what the test says. That a real passkey is
 * made and used against the Worker is shown in the browser run (`e2e/passkeys/`).
 */

vi.mock("@simplewebauthn/browser", async (original) => ({
  ...(await original<typeof import("@simplewebauthn/browser")>()),
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

const held = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => held.get(key),
  set: async (key: string, value: unknown) => {
    held.set(key, value);
  },
  del: async (key: string) => {
    held.delete(key);
  },
  keys: async () => [...held.keys()],
  delMany: async (keys: string[]) => {
    for (const key of keys) {
      held.delete(key);
    }
  },
  clear: async () => {
    held.clear();
  },
}));

afterEach(cleanup);
beforeEach(() => held.clear());

const SAM: Member = {
  id: "0193e7a0-0000-7000-8000-000000000001",
  email: "sam@example.com",
  displayName: "Sam",
  role: "owner",
};
const ALEX: MemberSummary = {
  id: "0193e7a0-0000-7000-8000-000000000002",
  email: null,
  displayName: "Alex",
  role: "member",
  disabled: false,
  passkeys: 1,
  devices: 0,
  lastSignedInAt: null,
};
const ANSWER = {
  id: "cred",
  rawId: "cred",
  type: "public-key",
  response: { clientDataJSON: "e30" },
  clientExtensionResults: {},
};
const OPTIONS = { challenge: "Y2hhbGxlbmdl" };

type Call = { method: string; path: string; body: unknown };
type Answer = Response | (() => Response);

/** Stands in for the API: answers by "METHOD /path", and keeps what was sent. */
function api(answers: Record<string, Answer>, state: Partial<AuthState> = {}) {
  const calls: Call[] = [];
  const auth: AuthState = { ...AUTH_STATE, ...state };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const path = url.pathname.replace("/api/v1", "");
    const method = init?.method ?? "GET";
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = answers[`${method} ${path}`];
    if (answer) {
      return typeof answer === "function" ? answer() : answer.clone();
    }
    if (path === "/auth/state") {
      return Response.json(auth);
    }
    return Response.json(
      { error: { code: "unauthenticated", message: "Sign in" } },
      { status: 401 },
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    sent: (key: string) => calls.filter((call) => `${call.method} ${call.path}` === key),
  };
}

const AUTH_STATE: AuthState = {
  passkeys: true,
  devices: true,
  needsSetup: false,
  setupSecret: true,
};

/** Access in front of the app, its session run out: every request is sent to its sign-in page. */
function accessTurnsAway() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ type: "opaqueredirect", status: 0, ok: false }) as unknown as Response),
  );
}

const refused = (status: number, code: string, message: string, issues?: unknown) =>
  Response.json({ error: { code, message, issues } }, { status });

describe("where a sign-in comes back to", () => {
  it("is a path of the app's own, and never a page before sign-in", () => {
    expect(safeReturn("/recipes/soup?scale=2")).toBe("/recipes/soup?scale=2");
    expect(safeReturn("//elsewhere.example.com/")).toBeUndefined();
    expect(safeReturn("/\\elsewhere.example.com")).toBeUndefined();
    expect(safeReturn("https://elsewhere.example.com/")).toBeUndefined();
    expect(safeReturn("/sign-in")).toBeUndefined();
    expect(safeReturn("/invite#token")).toBeUndefined();
    expect(safeReturn("/setups")).toBe("/setups");
    expect(safeReturn(3)).toBeUndefined();
  });
});

describe("signing in", () => {
  it("uses a passkey and goes back to the page that sent the member here", async () => {
    const server = api({
      "POST /auth/sign-in/options": Response.json(OPTIONS),
      "POST /auth/sign-in": Response.json({ member: SAM }),
    });
    vi.mocked(startAuthentication).mockResolvedValue(ANSWER as never);
    const { router, queryClient } = await renderAt("/sign-in?return=%2Fadd");

    fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/add"));
    expect(vi.mocked(startAuthentication).mock.calls[0]?.[0]).toEqual({ optionsJSON: OPTIONS });
    expect(server.sent("POST /auth/sign-in")[0]?.body).toEqual({ answer: ANSWER });
    expect(queryClient.getQueryData(["lists", "me"])).toEqual({ member: SAM });
  });

  it("says quietly that no passkey was used when the prompt is closed", async () => {
    const server = api({ "POST /auth/sign-in/options": Response.json(OPTIONS) });
    vi.mocked(startAuthentication).mockRejectedValue(
      new WebAuthnError({
        message: "closed",
        code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
        cause: new DOMException("closed", "NotAllowedError"),
      }),
    );
    const { router } = await renderAt("/sign-in");

    fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));

    expect(await screen.findByText(/No passkey was used/)).toBeTruthy();
    expect(server.sent("POST /auth/sign-in")).toHaveLength(0);
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("says why a passkey was refused, and does not count it as a session run out", async () => {
    api({
      "POST /auth/sign-in/options": Response.json(OPTIONS),
      "POST /auth/sign-in": refused(
        401,
        "unknown_passkey",
        "This passkey is not one of this household's",
      ),
    });
    vi.mocked(startAuthentication).mockResolvedValue(ANSWER as never);
    await renderAt("/sign-in");

    fireEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));

    expect(await screen.findByText("This passkey is not one of this household's.")).toBeTruthy();
  });

  it("leads an empty install to setup", async () => {
    api({}, { needsSetup: true });
    const { router } = await renderAt("/sign-in");

    fireEvent.click(await screen.findByRole("button", { name: "Set it up" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/setup"));
  });

  it("is not where an install that signs in with Access alone sends anyone", async () => {
    api({}, { passkeys: false });
    const { router } = await renderAt("/sign-in");
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});

describe("setting up", () => {
  it("shows a wrong secret under its box", async () => {
    const server = api(
      {
        "POST /auth/setup/options": refused(
          403,
          "wrong_secret",
          "That is not this install's setup secret",
        ),
      },
      { needsSetup: true },
    );
    await renderAt("/setup");

    fireEvent.change(await screen.findByLabelText("Setup secret"), {
      target: { value: "not the secret" },
    });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));

    const box = screen.getByLabelText("Setup secret");
    await waitFor(() => expect(box.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByText("That is not this install's setup secret.")).toBeTruthy();
    expect(server.sent("POST /auth/setup/options")[0]?.body).toEqual({
      secret: "not the secret",
      name: "Sam",
    });
    expect(vi.mocked(startRegistration)).not.toHaveBeenCalled();
  });

  it("makes the first owner and opens the app", async () => {
    const server = api(
      {
        "POST /auth/setup/options": Response.json(OPTIONS),
        "POST /auth/setup": Response.json({ member: SAM }),
      },
      { needsSetup: true },
    );
    vi.mocked(startRegistration).mockResolvedValue(ANSWER as never);
    const { router } = await renderAt("/setup");

    fireEvent.change(await screen.findByLabelText("Setup secret"), {
      target: { value: "a secret long enough to use" },
    });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(server.sent("POST /auth/setup")[0]?.body).toEqual({
      secret: "a secret long enough to use",
      name: "Sam",
      answer: ANSWER,
    });
  });

  it("says when the install has no setup secret", async () => {
    api({}, { needsSetup: true, setupSecret: false });
    await renderAt("/setup");
    expect(await screen.findByText(/has no setup secret/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make a passkey" })).toBeNull();
  });
});

describe("an invite", () => {
  const INFO = {
    kind: "new",
    household: "Household",
    invitedBy: "Sam",
    name: "Alex",
    expiresAt: "2026-12-20T18:00:00.000Z",
  };

  it("makes the new member's passkey with the name they give, and opens the app", async () => {
    const server = api({
      "GET /auth/invites/tok3n": Response.json(INFO),
      "POST /auth/invites/tok3n/options": Response.json(OPTIONS),
      "POST /auth/invites/tok3n": Response.json({ member: { ...SAM, displayName: "Alexa" } }),
    });
    vi.mocked(startRegistration).mockResolvedValue(ANSWER as never);
    const { router } = await renderAt("/invite#tok3n");

    const name = await screen.findByLabelText("Your name");
    expect((name as HTMLInputElement).value).toBe("Alex");
    fireEvent.change(name, { target: { value: "Alexa" } });
    fireEvent.click(screen.getByRole("button", { name: "Make a passkey" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(server.sent("POST /auth/invites/tok3n/options")[0]?.body).toEqual({ name: "Alexa" });
    expect(server.sent("POST /auth/invites/tok3n")[0]?.body).toEqual({
      name: "Alexa",
      answer: ANSWER,
    });
  });

  it("shows the ended frame for an invite the API no longer has", async () => {
    api({
      "GET /auth/invites/old": refused(404, "invite_ended", "This invite has been used"),
    });
    await renderAt("/invite#old");
    expect(await screen.findByRole("heading", { name: "This invite has ended" })).toBeTruthy();
  });

  it("shows the ended frame when the invite is used meanwhile", async () => {
    api({
      "GET /auth/invites/tok3n": Response.json(INFO),
      "POST /auth/invites/tok3n/options": refused(404, "invite_ended", "This invite has been used"),
    });
    await renderAt("/invite#tok3n");

    fireEvent.click(await screen.findByRole("button", { name: "Make a passkey" }));

    expect(await screen.findByRole("heading", { name: "This invite has ended" })).toBeTruthy();
  });

  it("asks whoever is signed in on the device to sign out first", async () => {
    const server = api({
      "GET /auth/invites/tok3n": Response.json(INFO),
      "GET /me": Response.json({ member: SAM }),
      "POST /auth/sign-out": () => new Response(null, { status: 204 }),
    });
    await renderAt("/invite#tok3n");

    fireEvent.click(await screen.findByRole("button", { name: "Sign Sam out" }));

    expect(await screen.findByRole("button", { name: "Make a passkey" })).toBeTruthy();
    expect(server.sent("POST /auth/sign-out")[0]?.body).toEqual({ everywhere: false });
  });
});

describe("signed out on a page", () => {
  it("signs in again in a sheet, and the page stays where it was", async () => {
    api({
      "POST /auth/sign-in/options": Response.json(OPTIONS),
      "POST /auth/sign-in": Response.json({ member: SAM }),
    });
    vi.mocked(startAuthentication).mockResolvedValue(ANSWER as never);
    const { router, queryClient } = await renderAt("/add");
    // A recipe kept on the device: it has something to show signed out.
    queryClient.setQueryData(["recipes", "one", "soup"], { id: "soup" });
    markSignedOut();

    const band = await screen.findByRole("status");
    fireEvent.click(await within(band).findByRole("button", { name: "Sign in again" }));
    const sheet = await screen.findByRole("dialog", { name: "Sign in again" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Sign in with a passkey" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Sign in again" })).toBeNull());
    expect(router.state.location.pathname).toBe("/add");
  });

  it("goes to Sign in on a device that keeps no recipes, and comes back after", async () => {
    api({});
    const { router } = await renderAt("/add/photos");
    markSignedOut();

    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(router.state.location.search).toEqual({ return: "/add/photos" });
  });

  it("stays on a page whose pile of photographed cards waits on the device", async () => {
    api({});
    await keepPhoto("s1", new File(["a"], "a.jpg", { type: "image/jpeg" }));
    await keepPile({ cards: [{ id: "c1", sides: [{ id: "s1" }] }], gone: 0, sent: new Map() });
    const { router } = await renderAt("/add");
    markSignedOut();

    expect(await screen.findByRole("button", { name: "Sign in again" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/add");
  });

  it("keeps Access's way back in where Access alone signs people in", async () => {
    api({}, { passkeys: false });
    const { queryClient } = await renderAt("/add");
    queryClient.setQueryData(["recipes", "one", "soup"], { id: "soup" });
    markSignedOut();

    const link = await screen.findByRole("link", { name: "Sign in again" });
    expect(link.getAttribute("href")).toContain("/api/v1/auth/refresh");
  });

  // The cutover: Access still in front, passkeys already on behind it, and known to be.
  it("keeps Access's way back in when Access turned the request away", async () => {
    accessTurnsAway();
    const { queryClient } = await renderAt("/add");
    queryClient.setQueryData(["auth", "state"], { ...AUTH_STATE });
    queryClient.setQueryData(["recipes", "one", "soup"], { id: "soup" });
    markSignedOut("redirect");

    const link = await screen.findByRole("link", { name: "Sign in again" });
    expect(link.getAttribute("href")).toContain("/api/v1/auth/refresh");
    expect(screen.queryByRole("button", { name: "Sign in again" })).toBeNull();
  });

  it("does not send a device Access turned away to Sign in", async () => {
    accessTurnsAway();
    const { router, queryClient } = await renderAt("/add/photos");
    queryClient.setQueryData(["auth", "state"], { ...AUTH_STATE });
    markSignedOut("redirect");

    expect(await screen.findByRole("link", { name: "Sign in again" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/add/photos");
  });
});

const MY_SIGN_IN: MySignIn = {
  passkeys: [
    {
      id: "0193e7a0-0000-7000-8000-0000000000a1",
      name: "iPhone",
      backedUp: true,
      createdAt: "2026-12-01T10:00:00.000Z",
      lastUsedAt: "2026-12-12T10:00:00.000Z",
    },
  ],
  devices: [],
  sessions: [
    {
      id: "0193e7a0-0000-7000-8000-0000000000b1",
      deviceName: "Safari on iPhone",
      createdAt: "2026-12-01T10:00:00.000Z",
      lastUsedAt: "2026-12-12T10:00:00.000Z",
      current: true,
    },
  ],
};

describe("your sign-in", () => {
  it("signs out, lets go of what the device keeps, and goes to Sign in", async () => {
    const server = api({
      "GET /me": Response.json({ member: SAM }),
      "GET /me/sign-in": Response.json(MY_SIGN_IN),
      "POST /auth/sign-out": () => new Response(null, { status: 204 }),
    });
    const { router, queryClient } = await renderAt("/manage/sign-in");
    queryClient.setQueryData(["recipes", "one", "soup"], { id: "soup" });
    localStorage.setItem("recipeflare:cook:soup", "{}");
    held.set("recipeflare:queries", { kept: true });

    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    const sheet = await screen.findByRole("dialog", { name: "Sign out of this device?" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(server.sent("POST /auth/sign-out")[0]?.body).toEqual({ everywhere: false });
    expect(queryClient.getQueryData(["recipes", "one", "soup"])).toBeUndefined();
    expect(localStorage.getItem("recipeflare:cook:soup")).toBeNull();
    expect(held.has("recipeflare:queries")).toBe(false);
  });

  it("says that signing out deletes the photographed cards waiting on the device", async () => {
    api({
      "GET /me": Response.json({ member: SAM }),
      "GET /me/sign-in": Response.json(MY_SIGN_IN),
    });
    await keepPhoto("s1", new File(["a"], "a.jpg", { type: "image/jpeg" }));
    await keepPhoto("s2", new File(["b"], "b.jpg", { type: "image/jpeg" }));
    await keepPile({
      cards: [
        { id: "c1", sides: [{ id: "s1" }] },
        { id: "c2", sides: [{ id: "s2" }] },
      ],
      gone: 0,
      sent: new Map(),
    });
    await renderAt("/manage/sign-in");

    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    const sheet = await screen.findByRole("dialog", { name: "Sign out of this device?" });
    expect(
      await within(sheet).findByText(/2 photographed cards are waiting on this device/),
    ).toBeTruthy();
  });
});

describe("members", () => {
  it("is offered in Manage to the owner, with their own sign-in", async () => {
    const empty = () => Response.json({ items: [] });
    api({
      "GET /me": Response.json({ member: SAM }),
      "GET /organizers": empty,
      "GET /foods": empty,
      "GET /units": empty,
      "GET /labels": empty,
    });
    await renderAt("/manage");
    const rows = await screen.findByRole("list", { name: "Signing in" });
    expect(
      within(rows)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([expect.stringContaining("Your sign-in"), expect.stringContaining("Members")]);
  });

  it("makes an invite whose link holds its token after #", async () => {
    const server = api({
      "GET /me": Response.json({ member: SAM }),
      "GET /members": Response.json({
        items: [{ ...SAM, disabled: false, passkeys: 1, devices: 0, lastSignedInAt: null }, ALEX],
      }),
      "GET /invites": Response.json({ items: [] }),
      "POST /invites": Response.json({
        invite: {
          id: "0193e7a0-0000-7000-8000-0000000000c1",
          memberId: null,
          name: "Jo",
          createdAt: "2026-12-12T10:00:00.000Z",
          expiresAt: "2026-12-19T10:00:00.000Z",
        },
        token: "fresh-token",
      }),
    });
    await renderAt("/manage/members");

    fireEvent.click(await screen.findByRole("button", { name: "Invite someone" }));
    fireEvent.change(screen.getByLabelText("Their name (optional)"), { target: { value: "Jo" } });
    fireEvent.click(screen.getByRole("button", { name: "Make the invite" }));

    const link = (await screen.findByLabelText("Invite link")) as HTMLInputElement;
    expect(link.value).toBe(`${window.location.origin}/invite#fresh-token`);
    expect(server.sent("POST /invites")[0]?.body).toEqual({ name: "Jo" });
  });

  it("shows an address another member has under the address box", async () => {
    api({
      "GET /me": Response.json({ member: SAM }),
      "GET /members": Response.json({
        items: [{ ...SAM, disabled: false, passkeys: 1, devices: 0, lastSignedInAt: null }, ALEX],
      }),
      "GET /invites": Response.json({ items: [] }),
      "PATCH /members/0193e7a0-0000-7000-8000-000000000002": refused(
        409,
        "duplicate",
        "Another member has this address",
        [{ path: ["email"], message: "Another member has this address" }],
      ),
    });
    await renderAt("/manage/members");

    fireEvent.click(await screen.findByRole("button", { name: /^Alex/ }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "sam@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Email address").getAttribute("aria-invalid")).toBe("true"),
    );
    expect(screen.getByText("Another member has this address.")).toBeTruthy();
  });

  it("sends anyone but the owner back to Manage", async () => {
    api({ "GET /me": Response.json({ member: { ...SAM, role: "member" } }) });
    const { router } = await renderAt("/manage/members");
    await waitFor(() => expect(router.state.location.pathname).toBe("/manage"));
  });
});
