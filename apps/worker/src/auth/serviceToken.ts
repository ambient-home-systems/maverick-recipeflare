import { decodeJwt } from "jose";
import { z } from "zod";
import type { AccessTokens } from "./access";
import { AuthError, type IdentityProvider } from "./types";

/**
 * `ACCESS_SERVICE_TOKENS`: each phone's service token, by its client ID, and
 * the email address of the member whose phone it is.
 * `{ "<client id>.access": "cook@example.com" }`. A secret, because client IDs
 * name the household's Access set-up.
 */
const ServiceTokens = z.record(z.string().trim().min(1), z.email().trim().toLowerCase());

/** What a phone's token may do: send a link to import, and nothing else. */
function isSendingALink(request: Request): boolean {
  return request.method === "POST" && new URL(request.url).pathname === "/api/v1/imports";
}

const notConfigured = () =>
  new AuthError(500, "auth_not_configured", "Sign-in is not set up on this server");

function membersByClientId(setting: string | undefined): Map<string, string> {
  if ((setting ?? "").trim() === "") {
    return new Map();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(setting ?? "");
  } catch {
    // Says nothing of the value: it is a secret.
    console.error("auth: ACCESS_SERVICE_TOKENS is not JSON");
    throw notConfigured();
  }
  const tokens = ServiceTokens.safeParse(parsed);
  if (!tokens.success) {
    console.error("auth: ACCESS_SERVICE_TOKENS is not an object of client IDs and email addresses");
    throw notConfigured();
  }
  return new Map(Object.entries(tokens.data));
}

/** The client ID a token names when it is a service token's: no email, and a `common_name`. */
function clientIdOf(claims: Record<string, unknown>): string | null {
  const { email, common_name: clientId } = claims;
  if (typeof email === "string" && email.trim() !== "") {
    return null;
  }
  return typeof clientId === "string" && clientId.trim() !== "" ? clientId.trim() : null;
}

/**
 * Cloudflare Access, for a phone: the iPhone Shortcut sends a service token
 * made for one phone, and Access, admitting it by a Service Auth policy, signs
 * a token that names the service token's client ID and no person
 * (docs/phase-3-plan.md §6). The client ID is looked up in
 * `ACCESS_SERVICE_TOKENS`, and the request acts as that phone's member.
 *
 * It is asked before the Access provider, and takes only a token that is a
 * service token's; a person's is left to that provider. Once it has taken one
 * it answers or refuses: an unknown client ID, or a request other than sending
 * a link to import, is refused and never falls through to another provider.
 * A phone's token never makes a member: its member must already be one.
 */
export function serviceTokenProvider(tokens: AccessTokens): IdentityProvider {
  return {
    name: "service-token",
    async identify(request, env) {
      const token = request.headers.get("Cf-Access-Jwt-Assertion");
      if (!token) {
        return null;
      }
      // Whose kind of token it is, read before it is checked. Nothing is
      // granted on this reading: a token that only says it is a service
      // token's is checked below, and one that cannot be read is the Access
      // provider's to refuse.
      let unchecked: Record<string, unknown>;
      try {
        unchecked = decodeJwt(token);
      } catch {
        return null;
      }
      if (clientIdOf(unchecked) === null) {
        return null;
      }

      const clientId = clientIdOf(await tokens.verify(token, env));
      if (clientId === null) {
        throw new AuthError(403, "not_a_member", "This sign-in is not a member of the household");
      }
      const email = membersByClientId(env.ACCESS_SERVICE_TOKENS).get(clientId);
      if (email === undefined) {
        throw new AuthError(
          403,
          "unknown_service_token",
          "This service token is not given to a member of the household",
        );
      }
      if (!isSendingALink(request)) {
        throw new AuthError(
          403,
          "service_token_scope",
          "A phone's service token can only send a link to import",
        );
      }
      return { email, existingOnly: true };
    },
  };
}
