import {
  ALL_HEADSETS,
  createDefaultPlayerTeams,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
  resolvePlayerHeadsetOverride,
  type HeadsetId,
  type PlayerHeadsetOverride,
  type PlayerTeamsConfig,
} from "../tactical-arena";
import type { SourceDiffResult, SourceSnapshot } from "./types";

/**
 * Pure TypeScript synchronous SHA-256 hex digest (works identically in Node, Edge, and browser).
 */
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const withOneLen = bytes.length + 1;
  const padLen = (64 - ((withOneLen + 8) % 64)) % 64;
  const totalLen = withOneLen + padLen + 8;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes, 0);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

export function buildSourceSnapshot(params: {
  playerNames: string[];
  playerTeams?: PlayerTeamsConfig | null;
  playerCount?: number;
  disabledHeadsets?: string[];
  bookingDate?: string | null;
  bookingStartTime?: string | null;
  bookingDurationMinutes: number;
}): SourceSnapshot {
  const safeNames = Array.isArray(params.playerNames)
    ? params.playerNames.map((n) => (typeof n === "string" ? n.trim() : "")).filter(Boolean)
    : [];
  const effectiveCount = Math.max(
    safeNames.length,
    typeof params.playerCount === "number" && Number.isFinite(params.playerCount)
      ? Math.max(0, Math.round(params.playerCount))
      : 0
  );

  const displayNames: string[] = [];
  for (let i = 0; i < effectiveCount; i++) {
    displayNames.push(safeNames[i] || `Spiller ${i + 1}`);
  }

  const normalized =
    normalizePlayerTeams(params.playerTeams, effectiveCount) ||
    createDefaultPlayerTeams(effectiveCount, 2);

  const hasLegacyMissingPlayerIds =
    !normalized.playerIds || normalized.playerIds.length < effectiveCount;
  const playerIds = hasLegacyMissingPlayerIds
    ? Array.from({ length: effectiveCount }, (_, i) => normalized.playerIds?.[i] || `legacy_idx_${i}`)
    : normalized.playerIds!.slice(0, effectiveCount);

  const cleanOverrides: Record<string, PlayerHeadsetOverride> = {};
  for (let i = 0; i < effectiveCount; i++) {
    const pid = playerIds[i];
    const resolved = resolvePlayerHeadsetOverride(
      normalized.headsetOverrides,
      i,
      hasLegacyMissingPlayerIds ? undefined : pid
    );
    if (resolved) {
      cleanOverrides[pid] = resolved;
    }
  }

  const disabledHeadsets: HeadsetId[] = normalizeDisabledHeadsets(params.disabledHeadsets);
  // Normalize active check implicitly against ALL_HEADSETS
  void ALL_HEADSETS;

  return {
    playerCount: effectiveCount,
    playerNames: displayNames,
    playerIds,
    hasLegacyMissingPlayerIds,
    squadCount: normalized.squadCount,
    squadNames: [...normalized.squadNames],
    assignments: normalized.assignments.slice(0, effectiveCount),
    headsetOverrides: cleanOverrides,
    disabledHeadsets,
    bookingDate: params.bookingDate?.trim() || null,
    bookingStartTime: params.bookingStartTime?.trim() || null,
    bookingDurationMinutes: Math.max(0, Math.round(params.bookingDurationMinutes)),
  };
}

/**
 * Computes structural fingerprint excluding cosmetic labels (`squadNames` and `playerNames` when
 * stable `playerIds` exist) so renaming a team or fixing a player's typo does not invalidate a plan.
 */
export function computeSourceFingerprint(snapshot: SourceSnapshot): string {
  const sortedOverrideKeys = Object.keys(snapshot.headsetOverrides).sort();
  const canonicalOverrides: Record<string, PlayerHeadsetOverride> = {};
  for (const key of sortedOverrideKeys) {
    canonicalOverrides[key] = snapshot.headsetOverrides[key];
  }

  const structuralPayload = {
    playerCount: snapshot.playerCount,
    playerIds: snapshot.playerIds,
    squadCount: snapshot.squadCount,
    assignments: snapshot.assignments,
    headsetOverrides: canonicalOverrides,
    disabledHeadsets: snapshot.disabledHeadsets,
    bookingDate: snapshot.bookingDate,
    bookingStartTime: snapshot.bookingStartTime,
    bookingDurationMinutes: snapshot.bookingDurationMinutes,
  };

  return sha256Hex(JSON.stringify(structuralPayload));
}

export function diffSourceSnapshots(
  previous: SourceSnapshot,
  current: SourceSnapshot
): SourceDiffResult {
  const structuralReasons: string[] = [];
  const cosmeticReasons: string[] = [];
  const warnings: string[] = [];

  if (previous.bookingDurationMinutes !== current.bookingDurationMinutes) {
    structuralReasons.push(
      `Bookingvarighet endret fra ${previous.bookingDurationMinutes} til ${current.bookingDurationMinutes} min.`
    );
  }
  if (
    previous.bookingDate !== current.bookingDate ||
    previous.bookingStartTime !== current.bookingStartTime
  ) {
    structuralReasons.push("Bookingdato eller starttidspunkt er endret.");
  }
  if (previous.disabledHeadsets.join(",") !== current.disabledHeadsets.join(",")) {
    structuralReasons.push("Tilgjengelige VR-headset (aktive/defekte) er endret.");
  }
  if (previous.playerCount !== current.playerCount) {
    structuralReasons.push(
      `Deltakerantall endret fra ${previous.playerCount} til ${current.playerCount}.`
    );
  }
  if (previous.squadCount !== current.squadCount) {
    structuralReasons.push(
      `Antall lag endret fra ${previous.squadCount} til ${current.squadCount}.`
    );
  }

  // Track squad assignments & overrides by playerId when both snapshots have stable IDs
  const prevMap = new Map<
    string,
    { index: number; name: string; squadIndex: number; override?: PlayerHeadsetOverride }
  >();
  previous.playerIds.forEach((pid, idx) => {
    prevMap.set(pid, {
      index: idx,
      name: previous.playerNames[idx] || "",
      squadIndex: previous.assignments[idx] ?? 0,
      override: previous.headsetOverrides[pid],
    });
  });

  let orderChanged = false;
  let teamChanged = false;
  let overrideChanged = false;
  let nameChangedCosmetic = false;

  current.playerIds.forEach((pid, idx) => {
    const prevEntry = prevMap.get(pid);
    const currSquad = current.assignments[idx] ?? 0;
    const currOverride = current.headsetOverrides[pid];
    const currName = current.playerNames[idx] || "";

    if (!prevEntry) {
      teamChanged = true;
      return;
    }
    if (prevEntry.index !== idx) {
      orderChanged = true;
    }
    if (prevEntry.squadIndex !== currSquad) {
      teamChanged = true;
    }
    if (prevEntry.override !== currOverride) {
      overrideChanged = true;
    }
    if (prevEntry.name !== currName) {
      nameChangedCosmetic = true;
    }
  });

  if (teamChanged) {
    structuralReasons.push("Spillerfordeling eller lagoppstilling er endret.");
  }
  if (overrideChanged) {
    structuralReasons.push("Manuelle headset-overstyringer er endret.");
  }
  if (orderChanged && !previous.hasLegacyMissingPlayerIds && !current.hasLegacyMissingPlayerIds) {
    cosmeticReasons.push(
      "Rekkefølgen i navnelisten er endret (manuelle headset-valg er bevart på spiller-ID)."
    );
  } else if (
    (orderChanged || nameChangedCosmetic) &&
    (previous.hasLegacyMissingPlayerIds || current.hasLegacyMissingPlayerIds)
  ) {
    if (Object.keys(previous.headsetOverrides).length > 0) {
      structuralReasons.push(
        "Navn eller rekkefølge er endret på en eldre booking uten spiller-ID; manuelle headset-overstyringer må bekreftes."
      );
      warnings.push(
        "Eldre booking uten stabile spiller-ID-er: kontroller at manuelle headsetvalg tilhører riktige personer."
      );
    } else {
      cosmeticReasons.push("Spillernavn er oppdatert.");
    }
  } else if (nameChangedCosmetic) {
    cosmeticReasons.push("Spillernavn er oppdatert.");
  }

  if (previous.squadNames.join("|") !== current.squadNames.join("|")) {
    cosmeticReasons.push("Lagnavn er oppdatert.");
  }

  return {
    isStale: structuralReasons.length > 0,
    hasStructuralChanges: structuralReasons.length > 0,
    hasCosmeticChanges: cosmeticReasons.length > 0,
    structuralReasons,
    cosmeticReasons,
    warnings,
  };
}
