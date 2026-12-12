import {
  INVITE_DAYS,
  InviteCreate,
  type InviteCreated,
  type InviteListResponse,
  type InviteSummary,
  type MemberListResponse,
  MemberRole,
  type MemberSummary,
  MemberUpdate,
  newId,
} from "@recipeflare/schema";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { hashToken, newToken } from "../auth/session";
import type { AppEnv } from "../auth/types";
import { errorBody, jsonBody, notFound } from "../http";
import { whenPasskeys } from "./auth";

/**
 * The owner's members and invites (docs/sign-in-plan.md §5). Every route here is the
 * owner's; another member is refused. A member's own sign-in is under `/me`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const ownerOnly = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get("member").role !== "owner") {
    return c.json(errorBody("forbidden", "Only the household's owner can do this"), 403);
  }
  await next();
});

type MemberRow = {
  id: string;
  email: string | null;
  display_name: string;
  role: string;
  disabled_at: string | null;
  passkeys: number;
  devices: number;
  last_signed_in_at: string | null;
};

const MEMBER_COLUMNS = `
  m.id, m.email, m.display_name, m.role, m.disabled_at,
  (SELECT COUNT(*) FROM passkeys p WHERE p.member_id = m.id) AS passkeys,
  (SELECT COUNT(*) FROM device_tokens d WHERE d.member_id = m.id) AS devices,
  (SELECT MAX(p.last_used_at) FROM passkeys p WHERE p.member_id = m.id) AS last_signed_in_at`;

function summaryOf(row: MemberRow): MemberSummary {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: MemberRole.parse(row.role),
    disabled: row.disabled_at !== null,
    passkeys: row.passkeys,
    devices: row.devices,
    lastSignedInAt: row.last_signed_in_at,
  };
}

async function memberSummary(db: D1Database, id: string): Promise<MemberSummary | null> {
  const row = await db
    .prepare(`SELECT ${MEMBER_COLUMNS} FROM members m WHERE m.id = ?1`)
    .bind(id)
    .first<MemberRow>();
  return row ? summaryOf(row) : null;
}

function isUniqueClash(error: unknown): boolean {
  return /UNIQUE/i.test(String(error));
}

export const memberRoutes = new Hono<AppEnv>()
  .use(ownerOnly)
  .get("/", async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT ${MEMBER_COLUMNS} FROM members m
       ORDER BY m.role = 'owner' DESC, m.display_name COLLATE NOCASE, m.id`,
    ).all<MemberRow>();
    const body: MemberListResponse = { items: results.map(summaryOf) };
    return c.json(body);
  })
  .patch("/:id", jsonBody(MemberUpdate), async (c) => {
    const db = c.env.DB;
    const id = c.req.param("id");
    const current = await memberSummary(db, id);
    if (!current) {
      return notFound(c);
    }
    const change = c.req.valid("json");
    if (change.disabled === true && current.role === "owner") {
      return c.json(errorBody("owner_stays", "The household's owner cannot be disabled"), 409);
    }
    const now = new Date().toISOString();
    const disabledAt =
      change.disabled === undefined
        ? undefined
        : change.disabled
          ? current.disabled
            ? undefined
            : now
          : null;
    const statements = [
      db
        .prepare(
          `UPDATE members SET
             display_name = COALESCE(?1, display_name),
             email = CASE WHEN ?2 = 1 THEN ?3 ELSE email END,
             disabled_at = CASE WHEN ?4 = 1 THEN ?5 ELSE disabled_at END,
             updated_at = ?6
           WHERE id = ?7`,
        )
        .bind(
          change.displayName ?? null,
          change.email === undefined ? 0 : 1,
          change.email ?? null,
          disabledAt === undefined ? 0 : 1,
          disabledAt ?? null,
          now,
          id,
        ),
    ];
    if (disabledAt) {
      // Disabling ends every session at once; the member check refuses what is left.
      statements.push(db.prepare("DELETE FROM sessions WHERE member_id = ?1").bind(id));
    }
    try {
      await db.batch(statements);
    } catch (error) {
      if (isUniqueClash(error)) {
        return c.json(
          errorBody("duplicate", "Another member has this address", [
            { path: ["email"], message: "Another member has this address" },
          ]),
          409,
        );
      }
      throw error;
    }
    return c.json(await memberSummary(db, id));
  })
  .post("/:id/sign-out", async (c) => {
    const id = c.req.param("id");
    if (!(await memberSummary(c.env.DB, id))) {
      return notFound(c);
    }
    await c.env.DB.prepare("DELETE FROM sessions WHERE member_id = ?1").bind(id).run();
    return c.body(null, 204);
  });

type InviteRow = {
  id: string;
  member_id: string | null;
  name: string | null;
  member_name: string | null;
  created_at: string;
  expires_at: string;
};

const inviteOf = (row: InviteRow): InviteSummary => ({
  id: row.id,
  memberId: row.member_id,
  name: row.member_id === null ? row.name : row.member_name,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
});

async function inviteSummary(db: D1Database, id: string): Promise<InviteSummary | null> {
  const row = await db
    .prepare(
      `SELECT i.id, i.member_id, i.name, m.display_name AS member_name, i.created_at, i.expires_at
       FROM invites i LEFT JOIN members m ON m.id = i.member_id WHERE i.id = ?1`,
    )
    .bind(id)
    .first<InviteRow>();
  return row ? inviteOf(row) : null;
}

const memberDisabled = (c: Context<AppEnv>) =>
  c.json(errorBody("member_disabled", "This member can no longer sign in"), 409);

export const inviteRoutes = new Hono<AppEnv>()
  .use(ownerOnly)
  .get("/", async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT i.id, i.member_id, i.name, m.display_name AS member_name, i.created_at, i.expires_at
       FROM invites i LEFT JOIN members m ON m.id = i.member_id
       WHERE i.used_at IS NULL AND i.canceled_at IS NULL AND i.expires_at > ?1
       ORDER BY i.created_at DESC`,
    )
      .bind(new Date().toISOString())
      .all<InviteRow>();
    const body: InviteListResponse = { items: results.map(inviteOf) };
    return c.json(body);
  })
  .post("/", whenPasskeys, jsonBody(InviteCreate), async (c) => {
    const db = c.env.DB;
    const { memberId, name } = c.req.valid("json");
    if (memberId) {
      const member = await memberSummary(db, memberId);
      if (!member) {
        return c.json(
          errorBody("validation_failed", "No such member", [
            { path: ["memberId"], message: "No such member" },
          ]),
          400,
        );
      }
      if (member.disabled) {
        return memberDisabled(c);
      }
    }
    const token = newToken();
    const id = newId();
    const now = Date.now();
    await db
      .prepare(
        `INSERT INTO invites (id, token_hash, member_id, name, created_by, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(
        id,
        await hashToken(token),
        memberId ?? null,
        memberId ? null : (name ?? null),
        c.get("member").id,
        new Date(now).toISOString(),
        new Date(now + INVITE_DAYS * DAY_MS).toISOString(),
      )
      .run();
    const invite = await inviteSummary(db, id);
    if (!invite) {
      throw new Error("An invite just made could not be read back");
    }
    const body: InviteCreated = { invite, token };
    return c.json(body, 201);
  })
  .delete("/:id", async (c) => {
    const result = await c.env.DB.prepare(
      `UPDATE invites SET canceled_at = ?1
       WHERE id = ?2 AND used_at IS NULL AND canceled_at IS NULL`,
    )
      .bind(new Date().toISOString(), c.req.param("id"))
      .run();
    return result.meta.changes ? c.body(null, 204) : notFound(c);
  });
