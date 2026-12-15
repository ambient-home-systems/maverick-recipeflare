import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/** The passkey server's setup secret (scripts/e2e-server.mjs). Invented for the run. */
export const SETUP_SECRET = "e2e-setup-secret-not-a-real-one";

/**
 * Gives a page a phone's passkey keeper: Chromium's virtual authenticator, through
 * the DevTools protocol. It makes and keeps real passkeys, asks nobody, and
 * confirms it is its owner as a phone's lock would. The Worker checks what it
 * answers as it checks a phone's.
 */
export async function withAuthenticator(page: Page): Promise<() => Promise<number>> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  const { authenticatorId } = await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  // How many passkeys it keeps.
  return async () =>
    (await devtools.send("WebAuthn.getCredentials", { authenticatorId })).credentials.length;
}

/** Findings that would stop someone using the screen, as the accessibility spec counts them. */
export async function blocking(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({
      rule: violation.id,
      where: violation.nodes.map((node) => node.target.join(" ")).slice(0, 5),
    }));
}
