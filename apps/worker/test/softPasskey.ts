/**
 * A software passkey for tests: a real P-256 key, and authenticator data, attestation
 * objects and signatures built by hand to the WebAuthn spec (attestation "none"). It plays
 * the browser and the phone, so that making a passkey and signing in with it are checked
 * from end to end by the Worker's WebAuthn library. WebCrypto only, so it runs in workerd.
 *
 * Taken from NoteFlare's tests (tests/helpers/webauthn.ts), by the same owner:
 *
 *   MIT License. Copyright (c) 2026 NoteFlare contributors.
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this
 *   software and associated documentation files (the "Software"), to deal in the Software
 *   without restriction, including without limitation the rights to use, copy, modify,
 *   merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 *   permit persons to whom the Software is furnished to do so, subject to the following
 *   conditions: The above copyright notice and this permission notice shall be included in
 *   all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 *   WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
 *   NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR
 *   OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 *   OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

export const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const fromB64url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const utf8 = (text: string) => new TextEncoder().encode(text);
const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

// CBOR, just what WebAuthn needs.

type Cbor = number | string | Uint8Array | Map<number | string, Cbor>;
function head(major: number, n: number): Uint8Array {
  if (n < 24) return new Uint8Array([(major << 5) | n]);
  if (n < 256) return new Uint8Array([(major << 5) | 24, n]);
  if (n < 65536) return new Uint8Array([(major << 5) | 25, n >> 8, n & 255]);
  return new Uint8Array([
    (major << 5) | 26,
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ]);
}
function cbor(value: Cbor): Uint8Array {
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") return concat(head(3, utf8(value).length), utf8(value));
  if (value instanceof Uint8Array) return concat(head(2, value.length), value);
  return concat(head(5, value.size), ...[...value].flatMap(([k, x]) => [cbor(k), cbor(x)]));
}

// The authenticator.

export const FLAG = { UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40 } as const;

/** An ECDSA signature from WebCrypto (r‖s) in the DER form WebAuthn uses. */
function derSignature(raw: Uint8Array): Uint8Array {
  const integer = (bytes: Uint8Array) => {
    let i = 0;
    while (i < bytes.length - 1 && bytes[i] === 0) i++;
    let value = bytes.slice(i);
    if ((value[0] ?? 0) & 0x80) value = concat(new Uint8Array([0]), value);
    return concat(new Uint8Array([0x02, value.length]), value);
  };
  const body = concat(integer(raw.slice(0, 32)), integer(raw.slice(32)));
  return concat(new Uint8Array([0x30, body.length]), body);
}

export type SoftPasskey = {
  credentialId: Uint8Array;
  id: string;
  userHandle: Uint8Array;
  counter: number;
  keys: CryptoKeyPair;
};

export async function newSoftPasskey(
  userHandle: Uint8Array = new Uint8Array(16),
): Promise<SoftPasskey> {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const credentialId = crypto.getRandomValues(new Uint8Array(32));
  return { credentialId, id: b64url(credentialId), userHandle, counter: 0, keys };
}

export type Ceremony = {
  challenge: string;
  origin: string;
  rpId: string;
  /** Flags to set; UP and UV unless said. */
  flags?: number;
  /** The client data's type, to try a wrong one. */
  type?: string;
};

/** What `navigator.credentials.create()` gives, as JSON. */
export async function softRegister(passkey: SoftPasskey, ceremony: Ceremony) {
  const jwk = (await crypto.subtle.exportKey("jwk", passkey.keys.publicKey)) as JsonWebKey;
  const cose = cbor(
    new Map<number, Cbor>([
      [1, 2], // kty: EC2
      [3, -7], // alg: ES256
      [-1, 1], // crv: P-256
      [-2, fromB64url(jwk.x ?? "")],
      [-3, fromB64url(jwk.y ?? "")],
    ]),
  );
  const flags = (ceremony.flags ?? FLAG.UP | FLAG.UV) | FLAG.AT;
  const idLength = new Uint8Array([
    passkey.credentialId.length >> 8,
    passkey.credentialId.length & 255,
  ]);
  const authData = concat(
    await sha256(utf8(ceremony.rpId)),
    new Uint8Array([flags]),
    new Uint8Array(4),
    new Uint8Array(16),
    idLength,
    passkey.credentialId,
    cose,
  );
  const clientData = utf8(
    JSON.stringify({
      type: ceremony.type ?? "webauthn.create",
      challenge: ceremony.challenge,
      origin: ceremony.origin,
      crossOrigin: false,
    }),
  );
  const attestationObject = cbor(
    new Map<string, Cbor>([
      ["fmt", "none"],
      ["attStmt", new Map()],
      ["authData", authData],
    ]),
  );
  return {
    id: passkey.id,
    rawId: passkey.id,
    type: "public-key" as const,
    response: {
      clientDataJSON: b64url(clientData),
      attestationObject: b64url(attestationObject),
      transports: ["internal"],
    },
    clientExtensionResults: {},
    authenticatorAttachment: "platform" as const,
  };
}

/** What `navigator.credentials.get()` gives, as JSON. */
export async function softAssert(passkey: SoftPasskey, ceremony: Ceremony) {
  passkey.counter++;
  const count = new Uint8Array([
    (passkey.counter >>> 24) & 255,
    (passkey.counter >>> 16) & 255,
    (passkey.counter >>> 8) & 255,
    passkey.counter & 255,
  ]);
  const authData = concat(
    await sha256(utf8(ceremony.rpId)),
    new Uint8Array([ceremony.flags ?? FLAG.UP | FLAG.UV]),
    count,
  );
  const clientData = utf8(
    JSON.stringify({
      type: ceremony.type ?? "webauthn.get",
      challenge: ceremony.challenge,
      origin: ceremony.origin,
      crossOrigin: false,
    }),
  );
  const signed = concat(authData, await sha256(clientData));
  const raw = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      passkey.keys.privateKey,
      signed as Uint8Array<ArrayBuffer>,
    ),
  );
  return {
    id: passkey.id,
    rawId: passkey.id,
    type: "public-key" as const,
    response: {
      clientDataJSON: b64url(clientData),
      authenticatorData: b64url(authData),
      signature: b64url(derSignature(raw)),
      userHandle: b64url(passkey.userHandle),
    },
    clientExtensionResults: {},
    authenticatorAttachment: "platform" as const,
  };
}
