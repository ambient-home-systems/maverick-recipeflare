import { firstLink } from "@recipeflare/schema";
import PostalMime, { type Email } from "postal-mime";
import { memberForEmail } from "./auth/members";
import { AuthError } from "./auth/types";
import { startLinkImport } from "./imports/start";

/**
 * A link sent by email (docs/phase-3-plan.md §6, decision 6). Email Routing
 * hands a message sent to the household's address to the Worker's `email()`
 * handler. A message from a member's own address, shown by DMARC to come from
 * there, with a link in its words, becomes an import of that link in the
 * member's name. Anything else is refused with a reason, which the sender's
 * mail server reports back, and nothing is imported. No reply is sent: the
 * import is in the list.
 */

/** Far more than a message carrying a link; a message with attachments is not read whole for one. */
export const EMAIL_SIZE_LIMIT = 2 * 1024 * 1024;

/** Who wrote the Authentication-Results this handler trusts: Email Routing, as Cloudflare's MX. */
const CLOUDFLARE_MX = "mx.cloudflare.net";

/** Why a message was not imported. The reason goes back to the sender's mail server. */
export type EmailRefusal = { code: string; reason: string };

const refusal = (code: string, reason: string): EmailRefusal => ({ code, reason });

/**
 * Whether Email Routing found the message to come from the domain in its
 * From header. It prepends an `Authentication-Results` field with its SPF,
 * DKIM and DMARC results before the Worker sees the message; only the first
 * such field is Cloudflare's, and only when it names Cloudflare's MX. A field
 * further down was written by someone else, and is not read.
 */
export function dmarcPassed(email: Email, fromDomain: string): boolean {
  const field = email.headers.find((header) => header.key === "authentication-results");
  if (!field) {
    return false;
  }
  // RFC 8601: authserv-id [version] *( ";" resinfo ), each resinfo "method=result" and properties.
  const [server = "", ...results] = field.value.split(";").map((part) => part.trim());
  if (server.split(/\s+/)[0]?.toLowerCase() !== CLOUDFLARE_MX) {
    return false;
  }
  const dmarc = results.find((result) => /^dmarc\s*=/i.test(result));
  if (!dmarc || !/^dmarc\s*=\s*pass\b/i.test(dmarc)) {
    return false;
  }
  // When the result says which domain it was for, it must be the From header's.
  const checked = /\bheader\.from\s*=\s*([^\s;()]+)/i.exec(dmarc)?.[1]?.toLowerCase();
  return checked === undefined || checked === fromDomain;
}

/** Subjects and words mail programs put on a forwarded message. */
const FORWARDED_SUBJECT = /^\s*(fwd?|fw|wg|tr|rv)\s*:/i;
const FORWARDED_TEXT =
  /(-{2,}\s*forwarded message\s*-{2,}|^\s*begin forwarded message:|-{2,}\s*original message\s*-{2,})/im;

/** The message's words to look for a link in: its text, or its HTML's links and words when it has no text. */
function wordsOf(email: Email): string {
  if ((email.text ?? "").trim() !== "") {
    return email.text ?? "";
  }
  const html = email.html ?? "";
  const hrefs = [...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map((found) => found[1]);
  return [...hrefs, html.replace(/<[^>]*>/g, " ")].join("\n");
}

/**
 * What a message asks for: the member who sent it and the link, or why it is
 * refused. Reads nothing but the message and the members table.
 */
export async function readEmail(
  db: D1Database,
  email: Email,
): Promise<{ memberId: string; url: string } | EmailRefusal> {
  const from = email.from;
  const address = from?.address?.trim().toLowerCase() ?? "";
  const domain = address.split("@")[1] ?? "";
  if (address === "" || domain === "") {
    return refusal("no_sender", "The message does not say who it is from.");
  }
  if (!dmarcPassed(email, domain)) {
    return refusal(
      "not_authenticated",
      "The message could not be shown to come from its sender's address (DMARC). Nothing was imported.",
    );
  }
  let memberId: string;
  try {
    memberId = (await memberForEmail(db, address, { autoEnroll: false, existingOnly: true })).id;
  } catch (error) {
    if (error instanceof AuthError) {
      return refusal(
        "not_a_member",
        "This address is not a member's of the household. Send the link from the address you sign in with.",
      );
    }
    throw error;
  }
  const text = email.text ?? "";
  if (FORWARDED_SUBJECT.test(email.subject ?? "") || FORWARDED_TEXT.test(text)) {
    return refusal(
      "forwarded",
      "A forwarded message is not imported. Send the link itself in a message of your own.",
    );
  }
  const url = firstLink(wordsOf(email));
  if (url === null) {
    return refusal(
      "no_link",
      "No link to a recipe or a video was found in the message's words. A link in an attachment is not read.",
    );
  }
  return { memberId, url };
}

/**
 * The Worker's `email()` handler. A refusal is a permanent rejection; a
 * failure of our own (the database, the queue) is let through, so that Email
 * Routing answers with a temporary error and the sender's server tries again.
 */
export async function receiveEmail(
  message: ForwardableEmailMessage,
  env: { DB: D1Database; IMPORT_QUEUE: Queue },
  fetcher: typeof fetch,
): Promise<EmailRefusal | { importId: string }> {
  const refuse = (refused: EmailRefusal) => {
    // The code only: a log names no address and no link.
    console.log(`email: refused, ${refused.code}`);
    message.setReject(refused.reason);
    return refused;
  };
  if (message.rawSize > EMAIL_SIZE_LIMIT) {
    return refuse(
      refusal(
        "too_large",
        "The message is too large. Send the link in a short message of its own.",
      ),
    );
  }
  const read = await readEmail(env.DB, await PostalMime.parse(message.raw));
  if ("code" in read) {
    return refuse(read);
  }
  const job = await startLinkImport(env, { url: read.url }, read.memberId, fetcher);
  return { importId: job.id };
}
