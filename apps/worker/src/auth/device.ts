import { DeviceScope } from "@recipeflare/schema";
import { hashToken, type MemberRow, memberOf } from "./session";
import { AuthError, type IdentityProvider } from "./types";

/**
 * Device tokens (docs/sign-in-plan.md §6): the iPhone Shortcut cannot use a passkey or a
 * cookie, so it sends `Authorization: Bearer` with a token its member made in the app.
 * D1 keeps only the token's SHA-256.
 *
 * A token does exactly what its scope says, and `import` is sending a link to import:
 * `POST /api/v1/imports`, nothing else. It never makes a member, and does nothing for a
 * disabled one. A request that carries a bearer token is this provider's: an unknown
 * token, or one asked to do more than its scope, is refused and never falls through to
 * another provider.
 */

/** 32 bytes in base64url: 43 characters, no padding. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** How often a token's last use is written down. */
export const DEVICE_USE_EVERY_MS = 60 * 60 * 1000;

/** Whether a scope lets a request through. */
export function inScope(scope: DeviceScope, request: Request): boolean {
  switch (scope) {
    case "import":
      return request.method === "POST" && new URL(request.url).pathname === "/api/v1/imports";
  }
}

/** The token in an `Authorization: Bearer` header; null when the request sends none. */
function bearerOf(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (header === null) {
    return null;
  }
  const match = /^Bearer\s+(.*)$/i.exec(header.trim());
  return match ? (match[1] ?? "").trim() : null;
}

export function deviceProvider(now: () => number = Date.now): IdentityProvider {
  return {
    name: "device",
    async identify(request, env) {
      const token = bearerOf(request);
      if (token === null) {
        return null;
      }
      const unknown = () =>
        new AuthError(
          401,
          "unknown_device_token",
          "This device token is not one of this household's",
        );
      if (!TOKEN.test(token)) {
        throw unknown();
      }
      const row = await env.DB.prepare(
        `SELECT d.id AS device_id, d.scope, d.last_used_at,
                m.id AS member_id, m.email, m.display_name, m.role, m.disabled_at
         FROM device_tokens d JOIN members m ON m.id = d.member_id
         WHERE d.token_hash = ?1`,
      )
        .bind(await hashToken(token))
        .first<MemberRow & { device_id: string; scope: string; last_used_at: string | null }>();
      if (!row) {
        throw unknown();
      }
      const member = memberOf(row);
      const scope = DeviceScope.safeParse(row.scope);
      if (!scope.success || !inScope(scope.data, request)) {
        throw new AuthError(
          403,
          "device_token_scope",
          "A device token can only send a link to import",
        );
      }
      const at = now();
      if (row.last_used_at === null || at - Date.parse(row.last_used_at) >= DEVICE_USE_EVERY_MS) {
        await env.DB.prepare("UPDATE device_tokens SET last_used_at = ?1 WHERE id = ?2")
          .bind(new Date(at).toISOString(), row.device_id)
          .run();
      }
      return { member };
    },
  };
}
