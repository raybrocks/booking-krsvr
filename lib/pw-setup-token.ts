import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PW_SETUP_TTL_SECONDS = 900; // 15 minutes

export type PwSetupFlow = "invite" | "recovery";

export interface PwSetupTokenPayload {
  uid: string;
  nonce: string;
  exp: number;
  flow: PwSetupFlow;
}

const activeNonceLocks = new Set<string>();

export function tryAcquireNonceLock(nonce: string): boolean {
  if (!nonce || activeNonceLocks.has(nonce)) {
    return false;
  }
  activeNonceLocks.add(nonce);
  return true;
}

export function releaseNonceLock(nonce: string): void {
  activeNonceLocks.delete(nonce);
}

export function deriveSetupSigningKey(secret: string): Buffer {
  return createHash("sha256").update(`krsvr:pw-setup:v1:${secret}`).digest();
}

export function generateSetupNonce(): string {
  return randomBytes(24).toString("hex");
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", deriveSetupSigningKey(secret))
    .update(payloadB64)
    .digest("base64url");
}

/**
 * Creates an HMAC-SHA256 signed setup token bound to user ID, flow, single-use nonce, and expiry.
 */
export function createSignedSetupToken(params: {
  uid: string;
  nonce: string;
  exp: number;
  flow: PwSetupFlow;
  secret: string;
}): string {
  const payload: PwSetupTokenPayload = {
    uid: params.uid,
    nonce: params.nonce,
    exp: params.exp,
    flow: params.flow,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = signPayload(payloadB64, params.secret);
  return `${payloadB64}.${sigB64}`;
}

export function extractVerifiedSetupPayload(
  token: string | null | undefined,
  secret: string
):
  | { ok: true; payload: PwSetupTokenPayload }
  | { ok: false; reason: "missing_token" | "invalid_format" | "invalid_signature" | "invalid_payload" } {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) {
    return { ok: false, reason: "missing_token" };
  }

  const parts = cleanToken.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: "invalid_format" };
  }

  const [payloadB64, sigB64] = parts;
  const expectedSigB64 = signPayload(payloadB64, secret);

  const actualSigBuf = Buffer.from(sigB64, "utf8");
  const expectedSigBuf = Buffer.from(expectedSigB64, "utf8");
  if (
    actualSigBuf.length !== expectedSigBuf.length ||
    !timingSafeEqual(actualSigBuf, expectedSigBuf)
  ) {
    return { ok: false, reason: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "invalid_payload" };
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as any).uid !== "string" ||
    typeof (parsed as any).nonce !== "string" ||
    typeof (parsed as any).exp !== "number" ||
    ((parsed as any).flow !== "invite" && (parsed as any).flow !== "recovery")
  ) {
    return { ok: false, reason: "invalid_payload" };
  }

  return { ok: true, payload: parsed as PwSetupTokenPayload };
}

export type VerifySetupTokenResult =
  | { ok: true; payload: PwSetupTokenPayload }
  | {
      ok: false;
      reason:
        | "missing_token"
        | "invalid_format"
        | "invalid_signature"
        | "invalid_payload"
        | "uid_mismatch"
        | "flow_mismatch"
        | "expired"
        | "nonce_mismatch";
    };

/**
 * Verifies cryptographic signature, user binding, flow binding, expiry, and server-stored single-use nonce.
 */
export function verifySignedSetupToken(params: {
  token: string | null | undefined;
  expectedUid: string;
  expectedNonce: unknown;
  expectedFlow: unknown;
  serverExp: unknown;
  nowSeconds?: number;
  secret: string;
}): VerifySetupTokenResult {
  const verified = extractVerifiedSetupPayload(params.token, params.secret);
  if (!verified.ok) {
    return verified;
  }

  const { payload } = verified;

  if (!params.expectedUid || payload.uid !== params.expectedUid) {
    return { ok: false, reason: "uid_mismatch" };
  }

  const expectedFlow =
    params.expectedFlow === "invite" || params.expectedFlow === "recovery"
      ? params.expectedFlow
      : null;
  if (!expectedFlow || payload.flow !== expectedFlow) {
    return { ok: false, reason: "flow_mismatch" };
  }

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const serverExpNum =
    typeof params.serverExp === "number" ? params.serverExp : Number(params.serverExp);
  if (!Number.isFinite(serverExpNum) || payload.exp <= now || serverExpNum <= now) {
    return { ok: false, reason: "expired" };
  }

  const expectedNonce =
    typeof params.expectedNonce === "string" ? params.expectedNonce : "";
  const actualNonceBuf = Buffer.from(payload.nonce, "utf8");
  const expectedNonceBuf = Buffer.from(expectedNonce, "utf8");
  if (
    !expectedNonce ||
    actualNonceBuf.length !== expectedNonceBuf.length ||
    !timingSafeEqual(actualNonceBuf, expectedNonceBuf)
  ) {
    return { ok: false, reason: "nonce_mismatch" };
  }

  return { ok: true, payload };
}
