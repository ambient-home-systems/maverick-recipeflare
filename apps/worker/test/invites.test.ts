import { env } from "cloudflare:workers";
import {
  INVITE_DAYS,
  InviteCreated,
  InviteInfo,
  InviteListResponse,
  inviteLink,
  MemberListResponse,
  MemberSummary,
  MeResponse,
  newId,
  SignedIn,
} from "@recipeflare/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { receiveEmail } from "../src/email";
import {
  APP,
  call,
  challengeFrom,
  codeOf,
  emptySignIn,
  me,
  newAddress,
  RP,
  sessionOf,
  settings,
  setUp,
  signIn,
} from "./passkeyApp";
import { newSoftPasskey, type SoftPasskey, softRegister } from "./softPasskey";

const db = env.DB;

beforeEach(async () => {
  newAddress();
  await emptySignIn();
});

/** The owner makes an invite; answers with what came back. */
async function invite(owner: string, body: { memberId?: string; name?: string } = {}) {
  const response = await call("POST", "/invites", { cookie: owner, body });
  expect(response.status).toBe(201);
  return InviteCreated.parse(await response.json());
}

/** Opens an invite's link on a phone and makes the passkey it asks for. */
async function accept(token: string, passkey: SoftPasskey, name?: string) {
  const challenge = await challengeFrom(
    await call("POST", `/auth/invites/${token}/options`, { body: name ? { name } : {} }),
  );
  const answer = await softRegister(passkey, { challenge, origin: APP, rpId: RP });
  return call("POST", `/auth/invites/${token}`, { body: name ? { name, answer } : { answer } });
}

/** A new member made by an invite: their passkey, their cookie and their ID. */
async function newMember(owner: string, name = "Grace") {
  const passkey = await newSoftPasskey();
  const made = await invite(owner, { name });
  const response = await accept(made.token, passkey);
  expect(response.status).toBe(200);
  const { member } = SignedIn.parse(await response.json());
  return { passkey, cookie: sessionOf(response), id: member.id };
}

async function members(owner: string) {
  const response = await call("GET", "/members", { cookie: owner });
  expect(response.status).toBe(200);
  return MemberListResponse.parse(await response.json()).items;
}

describe("an invite for someone new", () => {
  it("makes a member with a passkey, signed in at once, and is used up", async () => {
    const owner = await setUp(await newSoftPasskey(), "Ada");
    const made = await invite(owner, { name: "Grace" });
    expect(made.token).toMatch(/^[\w-]{43}$/);
    expect(made.invite).toMatchObject({ memberId: null, name: "Grace" });
    const days =
      (Date.parse(made.invite.expiresAt) - Date.parse(made.invite.createdAt)) / 86_400_000;
    expect(days).toBe(INVITE_DAYS);
    expect(inviteLink(`${APP}/`, made.token)).toBe(`${APP}/invite#${made.token}`);

    const info = InviteInfo.parse(await (await call("GET", `/auth/invites/${made.token}`)).json());
    expect(info).toMatchObject({ kind: "new", invitedBy: "Ada", name: "Grace" });

    const passkey = await newSoftPasskey();
    const response = await accept(made.token, passkey, "Grace Hopper");
    expect(response.status).toBe(200);
    const { member } = SignedIn.parse(await response.json());
    expect(member).toMatchObject({ displayName: "Grace Hopper", role: "member", email: null });

    const mine = MeResponse.parse(await (await me(sessionOf(response))).json());
    expect(mine.member.id).toBe(member.id);
    // The passkey signs in again later, as any member's does.
    const again = await signIn(passkey);
    expect(again.status).toBe(200);

    // Used once: neither its page nor a second passkey goes through.
    expect(await codeOf(await call("GET", `/auth/invites/${made.token}`))).toBe("invite_ended");
    expect(
      await codeOf(await call("POST", `/auth/invites/${made.token}/options`, { body: {} })),
    ).toBe("invite_ended");
    const list = InviteListResponse.parse(
      await (await call("GET", "/invites", { cookie: owner })).json(),
    );
    expect(list.items).toEqual([]);

    const row = await db
      .prepare("SELECT used_at, token_hash FROM invites WHERE id = ?1")
      .bind(made.invite.id)
      .first<{ used_at: string | null; token_hash: string }>();
    expect(row?.used_at).not.toBeNull();
    // Only the token's hash is kept.
    expect(row?.token_hash).not.toContain(made.token);
  });

  it("asks for a name when the owner gave none", async () => {
    const owner = await setUp(await newSoftPasskey());
    const made = await invite(owner);

    const options = await call("POST", `/auth/invites/${made.token}/options`, { body: {} });
    expect(options.status).toBe(400);
    expect(await codeOf(options)).toBe("name_needed");

    const response = await accept(made.token, await newSoftPasskey(), "Lin");
    expect(response.status).toBe(200);
    expect(SignedIn.parse(await response.json()).member.displayName).toBe("Lin");
  });

  it("makes one member when the same invite is used twice at once", async () => {
    const owner = await setUp(await newSoftPasskey());
    const made = await invite(owner, { name: "Twice" });
    const ask = async (passkey: SoftPasskey) => {
      const challenge = await challengeFrom(
        await call("POST", `/auth/invites/${made.token}/options`, { body: {} }),
      );
      return softRegister(passkey, { challenge, origin: APP, rpId: RP });
    };
    const first = await ask(await newSoftPasskey());
    const second = await ask(await newSoftPasskey());

    // Both answers carry the same time, to the millisecond.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const answers = await Promise.all([
      call("POST", `/auth/invites/${made.token}`, { body: { answer: first } }),
      call("POST", `/auth/invites/${made.token}`, { body: { answer: second } }),
    ]).finally(() => vi.useRealTimers());

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 404]);
    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM members WHERE display_name = 'Twice'")
      .first<{ n: number }>();
    expect(count?.n).toBe(1);
    const keys = await db.prepare("SELECT COUNT(*) AS n FROM passkeys").first<{ n: number }>();
    expect(keys?.n).toBe(2);
  });

  it("is refused once it has run out, and once the owner has canceled it", async () => {
    const owner = await setUp(await newSoftPasskey());
    const late = await invite(owner, { name: "Late" });
    const canceled = await invite(owner, { name: "Canceled" });
    await db
      .prepare("UPDATE invites SET expires_at = ?1 WHERE id = ?2")
      .bind(new Date(Date.now() - 1000).toISOString(), late.invite.id)
      .run();
    expect((await call("DELETE", `/invites/${canceled.invite.id}`, { cookie: owner })).status).toBe(
      204,
    );
    // Canceled once is enough.
    expect((await call("DELETE", `/invites/${canceled.invite.id}`, { cookie: owner })).status).toBe(
      404,
    );

    for (const made of [late, canceled]) {
      const response = await call("GET", `/auth/invites/${made.token}`);
      expect(response.status).toBe(404);
      expect(await codeOf(response)).toBe("invite_ended");
    }
    const list = InviteListResponse.parse(
      await (await call("GET", "/invites", { cookie: owner })).json(),
    );
    expect(list.items).toEqual([]);
  });

  it("is refused when it was canceled between asking and answering", async () => {
    const owner = await setUp(await newSoftPasskey());
    const made = await invite(owner, { name: "Slow" });
    const challenge = await challengeFrom(
      await call("POST", `/auth/invites/${made.token}/options`, { body: {} }),
    );
    const answer = await softRegister(await newSoftPasskey(), {
      challenge,
      origin: APP,
      rpId: RP,
    });
    await call("DELETE", `/invites/${made.invite.id}`, { cookie: owner });

    const response = await call("POST", `/auth/invites/${made.token}`, { body: { answer } });

    expect(await codeOf(response)).toBe("invite_ended");
    const count = await db.prepare("SELECT COUNT(*) AS n FROM members").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("refuses a token it does not know, and a passkey made for another invite", async () => {
    const owner = await setUp(await newSoftPasskey());
    expect(await codeOf(await call("GET", "/auth/invites/not-a-token"))).toBe("invite_ended");
    expect(await codeOf(await call("GET", `/auth/invites/${"A".repeat(43)}`))).toBe("invite_ended");

    const one = await invite(owner, { name: "One" });
    const other = await invite(owner, { name: "Other" });
    const challenge = await challengeFrom(
      await call("POST", `/auth/invites/${one.token}/options`, { body: {} }),
    );
    const answer = await softRegister(await newSoftPasskey(), {
      challenge,
      origin: APP,
      rpId: RP,
    });

    const response = await call("POST", `/auth/invites/${other.token}`, { body: { answer } });

    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("passkey_refused");
    // Neither invite was used: the passkey's own invite may still be.
    const list = InviteListResponse.parse(
      await (await call("GET", "/invites", { cookie: owner })).json(),
    );
    expect(list.items).toHaveLength(2);
  });

  it("refuses a passkey the household already has, and stays open", async () => {
    const ownerKey = await newSoftPasskey();
    const owner = await setUp(ownerKey);
    const made = await invite(owner, { name: "Copy" });

    const response = await accept(made.token, ownerKey);

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe("passkey_exists");
    const info = await call("GET", `/auth/invites/${made.token}`);
    expect(info.status).toBe(200);
    const count = await db.prepare("SELECT COUNT(*) AS n FROM members").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("answers none of its routes on an install without passkeys", async () => {
    const owner = await setUp(await newSoftPasskey());
    const made = await invite(owner, { name: "Off" });
    const accessOnly = settings({ AUTH_PROVIDERS: undefined });

    const response = await call("GET", `/auth/invites/${made.token}`, { bindings: accessOnly });

    expect(response.status).toBe(404);
  });
});

describe("an invite for a member who needs a passkey", () => {
  it("adds a passkey to that member, and makes nobody", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);
    const made = await invite(owner, { memberId: grace.id, name: "ignored" });
    expect(made.invite).toMatchObject({ memberId: grace.id, name: "Grace" });
    const info = InviteInfo.parse(await (await call("GET", `/auth/invites/${made.token}`)).json());
    expect(info).toMatchObject({ kind: "passkey", name: "Grace" });

    const phone = await newSoftPasskey();
    const response = await accept(made.token, phone);

    expect(response.status).toBe(200);
    expect(SignedIn.parse(await response.json()).member.id).toBe(grace.id);
    const listed = (await members(owner)).find((member) => member.id === grace.id);
    expect(listed?.passkeys).toBe(2);
    const signedIn = await signIn(phone);
    expect(SignedIn.parse(await signedIn.json()).member.id).toBe(grace.id);
  });

  it("is refused for a member who has been disabled since", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);
    const made = await invite(owner, { memberId: grace.id });
    await call("PATCH", `/members/${grace.id}`, { cookie: owner, body: { disabled: true } });

    const options = await call("POST", `/auth/invites/${made.token}/options`, { body: {} });
    expect(options.status).toBe(403);
    expect(await codeOf(options)).toBe("member_disabled");

    const refused = await call("POST", "/invites", {
      cookie: owner,
      body: { memberId: grace.id },
    });
    expect(refused.status).toBe(409);
    expect(await codeOf(refused)).toBe("member_disabled");
  });

  it("is refused for a member the household does not have", async () => {
    const owner = await setUp(await newSoftPasskey());

    const response = await call("POST", "/invites", { cookie: owner, body: { memberId: newId() } });

    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe("validation_failed");
  });
});

describe("the owner's routes", () => {
  it("refuse every member but the owner", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);
    const made = await invite(owner, { name: "Someone" });

    const tries: [string, string, unknown?][] = [
      ["GET", "/members"],
      ["PATCH", `/members/${grace.id}`, { displayName: "Me" }],
      ["POST", `/members/${grace.id}/sign-out`],
      ["GET", "/invites"],
      ["POST", "/invites", { name: "Friend" }],
      ["DELETE", `/invites/${made.invite.id}`],
    ];
    for (const [method, path, body] of tries) {
      const response = await call(method, path, { cookie: grace.cookie, body });
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(await codeOf(response)).toBe("forbidden");
    }
    // Nobody signed in is not even asked.
    expect((await call("GET", "/members")).status).toBe(401);
  });

  it("list the members, the owner first, with their passkeys", async () => {
    const owner = await setUp(await newSoftPasskey(), "Ada");
    await newMember(owner, "Zed");
    await newMember(owner, "Bea");

    const listed = await members(owner);

    expect(listed.map((member) => member.displayName)).toEqual(["Ada", "Bea", "Zed"]);
    expect(listed[0]).toMatchObject({ role: "owner", disabled: false, passkeys: 1 });
    expect(listed.every((member) => MemberSummary.safeParse(member).success)).toBe(true);
  });

  it("list open invites only, newest first", async () => {
    const owner = await setUp(await newSoftPasskey());
    const first = await invite(owner, { name: "First" });
    await new Promise((done) => setTimeout(done, 5));
    const second = await invite(owner, { name: "Second" });

    const list = InviteListResponse.parse(
      await (await call("GET", "/invites", { cookie: owner })).json(),
    );

    expect(list.items.map((item) => item.id)).toEqual([second.invite.id, first.invite.id]);
    // The token is never listed.
    expect(JSON.stringify(list)).not.toContain(first.token);
  });
});

describe("disabling a member", () => {
  it("ends their sessions at once and refuses their passkeys", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);

    const response = await call("PATCH", `/members/${grace.id}`, {
      cookie: owner,
      body: { disabled: true },
    });

    expect(response.status).toBe(200);
    expect(MemberSummary.parse(await response.json()).disabled).toBe(true);
    expect((await me(grace.cookie)).status).toBe(401);
    const sessions = await db
      .prepare("SELECT COUNT(*) AS n FROM sessions WHERE member_id = ?1")
      .bind(grace.id)
      .first<{ n: number }>();
    expect(sessions?.n).toBe(0);
    const again = await signIn(grace.passkey);
    expect(again.status).toBe(403);
    expect(await codeOf(again)).toBe("member_disabled");

    // Enabled again, the passkey works.
    await call("PATCH", `/members/${grace.id}`, { cookie: owner, body: { disabled: false } });
    expect((await signIn(grace.passkey)).status).toBe(200);
  });

  it("is refused for the owner", async () => {
    const owner = await setUp(await newSoftPasskey());
    const [self] = await members(owner);

    const response = await call("PATCH", `/members/${self?.id}`, {
      cookie: owner,
      body: { disabled: true },
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe("owner_stays");
    expect((await me(owner)).status).toBe(200);
  });
});

describe("signing a member out everywhere", () => {
  it("ends their sessions and leaves them a member", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);

    const response = await call("POST", `/members/${grace.id}/sign-out`, { cookie: owner });

    expect(response.status).toBe(204);
    expect((await me(grace.cookie)).status).toBe(401);
    expect((await me(owner)).status).toBe(200);
    expect((await signIn(grace.passkey)).status).toBe(200);
    expect((await call("POST", `/members/${newId()}/sign-out`, { cookie: owner })).status).toBe(
      404,
    );
  });
});

describe("a member's address", () => {
  const ADDRESS = "grace@example.com";

  /** A link emailed from an address, as Email Routing hands it over with DMARC passed. */
  function emailFrom(from: string) {
    const domain = from.split("@")[1] ?? "";
    const raw = [
      `Authentication-Results: mx.cloudflare.net; dmarc=pass header.from=${domain}`,
      `From: Cook <${from}>`,
      "To: recipes@kitchen.example.com",
      "Subject: Soup",
      `Message-ID: <${newId()}@example.com>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "https://kitchen.example.com/recipes/mailed-soup",
    ].join("\r\n");
    const bytes = new TextEncoder().encode(raw);
    return {
      from,
      to: "recipes@kitchen.example.com",
      headers: new Headers(),
      raw: new Response(bytes).body as ReadableStream<Uint8Array>,
      rawSize: bytes.byteLength,
      canBeForwarded: true,
      setReject: vi.fn(),
      forward: vi.fn(),
      reply: vi.fn(),
    } as unknown as ForwardableEmailMessage;
  }
  const bindings = { DB: db, IMPORT_QUEUE: { send: vi.fn(async () => {}) } as unknown as Queue };
  const offline = (async () => {
    throw new Error("no network in this test");
  }) as unknown as typeof fetch;

  it("is set by the owner, and a link emailed from it is imported in their name", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);
    expect(await receiveEmail(emailFrom(ADDRESS), bindings, offline)).toMatchObject({
      code: expect.any(String),
    });

    const response = await call("PATCH", `/members/${grace.id}`, {
      cookie: owner,
      body: { email: "Grace@Example.com", displayName: "Grace H." },
    });

    expect(MemberSummary.parse(await response.json())).toMatchObject({
      email: ADDRESS,
      displayName: "Grace H.",
    });
    expect(await receiveEmail(emailFrom(ADDRESS), bindings, offline)).toMatchObject({
      importId: expect.any(String),
    });
    const job = await db
      .prepare("SELECT created_by FROM import_jobs")
      .first<{ created_by: string }>();
    expect(job?.created_by).toBe(grace.id);

    // Taken away, the address imports nothing.
    await call("PATCH", `/members/${grace.id}`, { cookie: owner, body: { email: null } });
    expect(await receiveEmail(emailFrom(ADDRESS), bindings, offline)).toMatchObject({
      code: expect.any(String),
    });
  });

  it("is refused when another member has it", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner, "Grace");
    const bea = await newMember(owner, "Bea");
    await call("PATCH", `/members/${grace.id}`, { cookie: owner, body: { email: ADDRESS } });

    const response = await call("PATCH", `/members/${bea.id}`, {
      cookie: owner,
      body: { email: ADDRESS },
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe("duplicate");
  });

  it("refuses a change that says nothing, and a member the household does not have", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await newMember(owner);

    const empty = await call("PATCH", `/members/${grace.id}`, { cookie: owner, body: {} });
    expect(empty.status).toBe(400);
    const missing = await call("PATCH", `/members/${newId()}`, {
      cookie: owner,
      body: { displayName: "Nobody" },
    });
    expect(missing.status).toBe(404);
  });
});
