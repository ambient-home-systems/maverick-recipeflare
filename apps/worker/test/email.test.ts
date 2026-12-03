import { env } from "cloudflare:workers";
import { newId } from "@recipeflare/schema";
import { fixtureMember } from "@recipeflare/schema/fixtures";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_SIZE_LIMIT, receiveEmail } from "../src/email";
import { seedLists } from "./helpers";

const db = env.DB;
const MEMBER = fixtureMember.email ?? "";
const MEMBER_DOMAIN = MEMBER.split("@")[1] ?? "";
const DISABLED = "gone@example.com";
const PASSED = `mx.cloudflare.net; spf=pass smtp.mailfrom=${MEMBER_DOMAIN}; dkim=pass header.d=${MEMBER_DOMAIN}; dmarc=pass header.from=${MEMBER_DOMAIN}`;

type Letter = {
  from?: string;
  subject?: string;
  text?: string;
  /** The Authentication-Results fields, first first. Email Routing prepends its own. */
  results?: string[];
  /** A whole body of the writer's own, with its own Content-Type header line first. */
  body?: string;
};

/** A message as Email Routing hands it over. Invented senders and links throughout. */
function message(letter: Letter = {}) {
  const from = letter.from ?? MEMBER;
  const lines = [
    ...(letter.results ?? [PASSED]).map((value) => `Authentication-Results: ${value}`),
    `From: Cook <${from}>`,
    "To: recipes@kitchen.example.com",
    `Subject: ${letter.subject ?? "Soup"}`,
    `Message-ID: <${newId()}@example.com>`,
    "MIME-Version: 1.0",
    letter.body ??
      `Content-Type: text/plain; charset=utf-8\r\n\r\n${letter.text ?? "Try this: https://kitchen.example.com/recipes/mailed-soup\r\n\r\nSent from my phone"}`,
  ];
  const raw = lines.join("\r\n");
  const bytes = new TextEncoder().encode(raw);
  const setReject = vi.fn<(reason: string) => void>();
  const sent = {
    from,
    to: "recipes@kitchen.example.com",
    headers: new Headers(),
    raw: new Response(bytes).body as ReadableStream<Uint8Array>,
    rawSize: bytes.byteLength,
    canBeForwarded: true,
    setReject,
    forward: vi.fn(),
    reply: vi.fn(),
  } as unknown as ForwardableEmailMessage;
  return { sent, setReject };
}

/** A queue that keeps what it is sent. */
const queue = { send: vi.fn(async () => {}) } as unknown as Queue;
const bindings = { DB: db, IMPORT_QUEUE: queue };

/** Nothing is asked of the network unless a test says so. */
const offline = (async () => {
  throw new Error("no network in this test");
}) as unknown as typeof fetch;

const imports = async () =>
  (
    await db
      .prepare("SELECT kind, source_url, created_by FROM import_jobs ORDER BY created_at")
      .all<{ kind: string; source_url: string; created_by: string }>()
  ).results;

async function refusedWith(letter: Letter, code: string) {
  const { sent, setReject } = message(letter);
  const outcome = await receiveEmail(sent, bindings, offline);
  expect(outcome).toMatchObject({ code });
  expect(setReject).toHaveBeenCalledOnce();
  expect(await imports()).toEqual([]);
  return setReject.mock.calls[0]?.[0] ?? "";
}

beforeAll(async () => {
  await seedLists(db);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO members (id, email, display_name, role, created_at, updated_at, disabled_at)
       VALUES (?1, ?2, 'Gone', 'member', ?3, ?3, ?3)`,
    )
    .bind(newId(), DISABLED, now)
    .run();
});

beforeEach(async () => {
  await db.prepare("DELETE FROM import_jobs").run();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

const memberId = async () =>
  (await db.prepare("SELECT id FROM members WHERE email = ?1").bind(MEMBER).first<{ id: string }>())
    ?.id;

describe("a link sent by email", () => {
  it("is imported in the name of the member who sent it", async () => {
    const { sent, setReject } = message();

    const outcome = await receiveEmail(sent, bindings, offline);

    expect(outcome).toMatchObject({ importId: expect.any(String) });
    expect(setReject).not.toHaveBeenCalled();
    expect(await imports()).toEqual([
      {
        kind: "url",
        source_url: "https://kitchen.example.com/recipes/mailed-soup",
        created_by: await memberId(),
      },
    ]);
    expect(queue.send).toHaveBeenCalled();
  });

  it("makes a video import of a video's link, as pasting it would", async () => {
    const { sent } = message({
      text: "Look!\r\n\r\nhttps://www.tiktok.com/@cook/video/7400000000000000003?is_from_webapp=1.",
    });

    await receiveEmail(sent, bindings, offline);

    expect(await imports()).toMatchObject([{ kind: "video" }]);
  });

  it("finds the link in a message that is only HTML", async () => {
    const { sent } = message({
      body: 'Content-Type: text/html; charset=utf-8\r\n\r\n<p>Look at <a href="https://kitchen.example.com/recipes/html-soup">this soup</a></p>',
    });

    await receiveEmail(sent, bindings, offline);

    expect(await imports()).toMatchObject([
      { source_url: "https://kitchen.example.com/recipes/html-soup" },
    ]);
  });

  it("knows its member however the address is written", async () => {
    const { sent } = message({ from: MEMBER.toUpperCase() });

    await receiveEmail(sent, bindings, offline);

    expect(await imports()).toMatchObject([{ created_by: await memberId() }]);
  });
});

describe("a message that is refused, and imports nothing", () => {
  it("from someone who is not a member", async () => {
    const reason = await refusedWith(
      {
        from: `stranger@${MEMBER_DOMAIN}`,
        results: [`mx.cloudflare.net; dmarc=pass header.from=${MEMBER_DOMAIN}`],
      },
      "not_a_member",
    );
    expect(reason).toMatch(/not a member/);
  });

  it("from a member who has been disabled", async () => {
    await refusedWith(
      { from: DISABLED, results: ["mx.cloudflare.net; dmarc=pass header.from=example.com"] },
      "not_a_member",
    );
  });

  it("that failed DMARC, or whose DMARC was for another domain", async () => {
    for (const results of [
      [`mx.cloudflare.net; spf=pass; dkim=pass; dmarc=fail header.from=${MEMBER_DOMAIN}`],
      ["mx.cloudflare.net; spf=pass; dkim=pass; dmarc=none"],
      ["mx.cloudflare.net; spf=pass; dkim=pass"],
      ["mx.cloudflare.net; dmarc=pass header.from=elsewhere.example.net"],
    ]) {
      await refusedWith({ results }, "not_authenticated");
    }
  });

  it("whose passing result was not written by Cloudflare, or not first", async () => {
    for (const results of [
      [],
      [`mx.elsewhere.example.net; dmarc=pass header.from=${MEMBER_DOMAIN}`],
      // The sender's own field, further down, under Cloudflare's failing one.
      [`mx.cloudflare.net; dmarc=fail header.from=${MEMBER_DOMAIN}`, PASSED],
    ]) {
      await refusedWith({ results }, "not_authenticated");
    }
  });

  it("with no link in its words, or a link only in an attachment", async () => {
    await refusedWith({ text: "I forgot the link, sorry" }, "no_link");
    const reason = await refusedWith(
      {
        body: [
          'Content-Type: multipart/mixed; boundary="cut"',
          "",
          "--cut",
          "Content-Type: text/plain; charset=utf-8",
          "",
          "See the attached.",
          "--cut",
          'Content-Type: text/plain; name="link.txt"',
          'Content-Disposition: attachment; filename="link.txt"',
          "",
          "https://kitchen.example.com/recipes/attached-soup",
          "--cut--",
        ].join("\r\n"),
      },
      "no_link",
    );
    expect(reason).toMatch(/attachment/);
  });

  it("that was forwarded", async () => {
    await refusedWith({ subject: "Fwd: Soup" }, "forwarded");
    await refusedWith(
      {
        text: "Have a look\r\n\r\n---------- Forwarded message ---------\r\nFrom: Someone\r\nhttps://kitchen.example.com/recipes/forwarded-soup",
      },
      "forwarded",
    );
    await refusedWith(
      {
        text: "Begin forwarded message:\r\n\r\nhttps://kitchen.example.com/recipes/forwarded-soup",
      },
      "forwarded",
    );
  });

  it("that is too large to be a link, before it is read", async () => {
    const { sent, setReject } = message();
    Object.defineProperty(sent, "rawSize", { value: EMAIL_SIZE_LIMIT + 1 });

    expect(await receiveEmail(sent, bindings, offline)).toMatchObject({ code: "too_large" });
    expect(setReject).toHaveBeenCalledOnce();
    expect(await imports()).toEqual([]);
  });

  it("with no sender", async () => {
    await refusedWith({ from: "" }, "no_sender");
  });

  it("and logs no address or link", async () => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    await refusedWith({ from: `stranger@${MEMBER_DOMAIN}` }, "not_a_member");

    expect(JSON.stringify(logged.mock.calls)).not.toContain("stranger");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("kitchen.example.com");
  });
});
