import { env } from "cloudflare:workers";
import {
  DeviceCreated,
  ImportJob,
  InviteCreated,
  MemberListResponse,
  MySignIn,
  newId,
  SignedIn,
} from "@recipeflare/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_USE_EVERY_MS } from "../src/auth/device";
import { hashToken } from "../src/auth/session";
import { MAX_DEVICES } from "../src/routes/auth";
import {
  APP,
  type Call,
  call,
  challengeFrom,
  codeOf,
  emptySignIn,
  newAddress,
  RP,
  sessionOf,
  settings,
  setUp,
} from "./passkeyApp";
import { newSoftPasskey, softRegister } from "./softPasskey";

const db = env.DB;
const queue = { send: vi.fn(async () => {}) } as unknown as Queue;

/** An install with passkeys and device tokens on, as ours is after the cutover. */
const on = (overrides: Parameters<typeof settings>[0] = {}) =>
  settings({ AUTH_PROVIDERS: "session,device", IMPORT_QUEUE: queue, ...overrides });

const send = (method: string, path: string, options: Call = {}) =>
  call(method, path, { bindings: on(), ...options });

/** What the Shortcut sends: a link to import, with its token. */
const shortcut = (token: string, path = "/imports", method = "POST") =>
  send(method, path, {
    // Not a browser: no Sec-Fetch-Site, and every request a JSON one, as the Shortcut sends.
    headers: {
      Authorization: `Bearer ${token}`,
      "Sec-Fetch-Site": "none",
      "Content-Type": "application/json",
    },
    body: method === "POST" ? { kind: "url", url: "https://kitchen.example.com/soup" } : undefined,
  });

async function makeDevice(cookie: string, name = "Ada's iPhone") {
  const response = await send("POST", "/me/devices", { cookie, body: { name } });
  expect(response.status).toBe(201);
  return DeviceCreated.parse(await response.json());
}

async function lastUsed(id: string) {
  return (
    await db
      .prepare("SELECT last_used_at FROM device_tokens WHERE id = ?1")
      .bind(id)
      .first<{ last_used_at: string | null }>()
  )?.last_used_at;
}

/** A second member, made by an invite. */
async function secondMember(owner: string) {
  const made = InviteCreated.parse(
    await (await send("POST", "/invites", { cookie: owner, body: { name: "Grace" } })).json(),
  );
  const challenge = await challengeFrom(
    await send("POST", `/auth/invites/${made.token}/options`, { body: {} }),
  );
  const answer = await softRegister(await newSoftPasskey(), { challenge, origin: APP, rpId: RP });
  const response = await send("POST", `/auth/invites/${made.token}`, { body: { answer } });
  return { cookie: sessionOf(response), id: SignedIn.parse(await response.json()).member.id };
}

beforeEach(async () => {
  newAddress();
  await emptySignIn();
  await db.prepare("DELETE FROM device_tokens").run();
});

describe("a device token", () => {
  it("is shown once, kept only as a hash, and listed by its member without it", async () => {
    const owner = await setUp(await newSoftPasskey());

    const made = await makeDevice(owner);

    expect(made.token).toMatch(/^[\w-]{43}$/);
    expect(made.device).toMatchObject({ name: "Ada's iPhone", scope: "import", lastUsedAt: null });
    const row = await db
      .prepare("SELECT token_hash FROM device_tokens WHERE id = ?1")
      .bind(made.device.id)
      .first<{ token_hash: string }>();
    expect(row?.token_hash).toBe(await hashToken(made.token));
    const mine = MySignIn.parse(await (await send("GET", "/me/sign-in", { cookie: owner })).json());
    expect(mine.devices).toEqual([made.device]);
    expect(JSON.stringify(mine)).not.toContain(made.token);
  });

  it("sends a link to import in its member's name", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { token, device } = await makeDevice(owner);

    const response = await shortcut(token);

    expect(response.status).toBe(202);
    const job = ImportJob.parse(await response.json());
    const row = await db
      .prepare("SELECT created_by FROM import_jobs WHERE id = ?1")
      .bind(job.id)
      .first<{ created_by: string }>();
    const [self] = MemberListResponse.parse(
      await (await send("GET", "/members", { cookie: owner })).json(),
    ).items;
    expect(row?.created_by).toBe(self?.id);
    expect(self?.devices).toBe(1);
    // A device token sets no cookie: the Shortcut keeps none.
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(await lastUsed(device.id)).not.toBeNull();
  });

  it("writes down its last use at most once an hour", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { token, device } = await makeDevice(owner);
    await shortcut(token);
    const first = await lastUsed(device.id);

    await shortcut(token);
    expect(await lastUsed(device.id)).toBe(first);

    const longAgo = new Date(Date.now() - DEVICE_USE_EVERY_MS - 1000).toISOString();
    await db
      .prepare("UPDATE device_tokens SET last_used_at = ?1 WHERE id = ?2")
      .bind(longAgo, device.id)
      .run();
    await shortcut(token);
    expect(await lastUsed(device.id)).not.toBe(longAgo);
  });

  it("is refused anything but sending a link to import", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { token, device } = await makeDevice(owner);

    const tries: [string, string][] = [
      ["GET", "/me"],
      ["GET", "/recipes"],
      ["GET", "/imports"],
      ["GET", "/me/sign-in"],
      ["POST", "/me/devices"],
      ["DELETE", `/me/devices/${device.id}`],
      ["POST", "/imports/compare"],
      ["POST", "/invites"],
      ["POST", "/auth/sign-out"],
    ];
    for (const [method, path] of tries) {
      const response = await shortcut(token, path, method);
      expect(response.status, `${method} ${path}`).toBe(403);
      expect(await codeOf(response)).toBe("device_token_scope");
    }
    expect(await db.prepare("SELECT COUNT(*) AS n FROM device_tokens").first("n")).toBe(1);
  });

  it("refuses a token it does not know, and does not fall through to another way in", async () => {
    const owner = await setUp(await newSoftPasskey());
    await makeDevice(owner);

    for (const token of ["A".repeat(43), "too-short", "a b"]) {
      const response = await shortcut(token);
      expect(response.status).toBe(401);
      expect(await codeOf(response)).toBe("unknown_device_token");
    }
    // With device tokens listed before Access, a bad token is refused even beside a
    // token Access signed: it is never handed on.
    const both = await call("POST", "/imports", {
      bindings: on({ AUTH_PROVIDERS: "device,access" }),
      headers: {
        Authorization: `Bearer ${"B".repeat(43)}`,
        "Cf-Access-Jwt-Assertion": "not.checked.here",
      },
      body: { kind: "url", url: "https://kitchen.example.com/soup" },
    });
    expect(await codeOf(both)).toBe("unknown_device_token");
  });

  it("leaves another kind of Authorization header to the other providers", async () => {
    const owner = await setUp(await newSoftPasskey());

    const response = await send("GET", "/me", {
      cookie: owner,
      headers: { Authorization: "Basic YWRhOnNlY3JldA==" },
    });

    expect(response.status).toBe(200);
  });

  it("is refused at once once removed, and only its member removes it", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { token, device } = await makeDevice(owner);
    const grace = await secondMember(owner);

    expect(
      (await send("DELETE", `/me/devices/${device.id}`, { cookie: grace.cookie })).status,
    ).toBe(404);
    expect((await shortcut(token)).status).toBe(202);

    expect((await send("DELETE", `/me/devices/${device.id}`, { cookie: owner })).status).toBe(204);

    const response = await shortcut(token);
    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("unknown_device_token");
  });

  it("does nothing for a disabled member, and works again once they are enabled", async () => {
    const owner = await setUp(await newSoftPasskey());
    const grace = await secondMember(owner);
    const { token } = await makeDevice(grace.cookie, "Grace's iPhone");

    await send("PATCH", `/members/${grace.id}`, { cookie: owner, body: { disabled: true } });
    const refused = await shortcut(token);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("member_disabled");

    await send("PATCH", `/members/${grace.id}`, { cookie: owner, body: { disabled: false } });
    expect((await shortcut(token)).status).toBe(202);
  });

  it("is not made past a member's limit", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { device } = await makeDevice(owner);
    const memberId = (
      await db
        .prepare("SELECT member_id FROM device_tokens WHERE id = ?1")
        .bind(device.id)
        .first<{ member_id: string }>()
    )?.member_id;
    const now = new Date().toISOString();
    await db.batch(
      Array.from({ length: MAX_DEVICES - 1 }, (_, n) =>
        db
          .prepare(
            `INSERT INTO device_tokens (id, member_id, name, token_hash, scope, created_at)
             VALUES (?1, ?2, ?3, ?4, 'import', ?5)`,
          )
          .bind(newId(), memberId, `Phone ${n}`, `hash-${n}`, now),
      ),
    );

    const response = await send("POST", "/me/devices", {
      cookie: owner,
      body: { name: "One more" },
    });

    expect(response.status).toBe(409);
    expect(await codeOf(response)).toBe("too_many_devices");
  });

  it("is not made, nor read, on an install that has not turned device tokens on", async () => {
    const owner = await setUp(await newSoftPasskey());
    const { token } = await makeDevice(owner);
    const passkeysOnly = on({ AUTH_PROVIDERS: "session" });

    const making = await call("POST", "/me/devices", {
      bindings: passkeysOnly,
      cookie: owner,
      body: { name: "Phone" },
    });
    expect(making.status).toBe(404);
    const sending = await call("POST", "/imports", {
      bindings: passkeysOnly,
      headers: { Authorization: `Bearer ${token}` },
      body: { kind: "url", url: "https://kitchen.example.com/soup" },
    });
    expect(sending.status).toBe(401);
    expect(await codeOf(sending)).toBe("unauthenticated");
  });
});
