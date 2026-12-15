import { prisma } from "@/lib/prisma";
import {
  generateRosterHeadsetPdfBuffer,
  generateSchedulePdfBuffer,
} from "./pdf-export";
import { getSessionPlanForBooking, type SessionPlannerDb } from "./service";

export type SessionPlanPdfType = "schedule" | "roster";

export type PdfHandlerResult =
  | {
      ok: true;
      status: 200;
      buffer: Buffer;
      filename: string;
      version: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code: string;
    };

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/**
 * Validates SessionPlan state, version match, and staleness before rendering
 * either `schedule` (Kampplan-PDF) or `roster` (Lagoppstilling & headset-PDF).
 */
export async function buildSessionPlanPdfPayload(
  bookingId: string,
  options: {
    type: string | null;
    expectedVersion?: number | null;
  },
  db: SessionPlannerDb = prisma
): Promise<PdfHandlerResult> {
  const type = (options.type || "").trim().toLowerCase();
  if (type !== "schedule" && type !== "roster") {
    return {
      ok: false,
      status: 400,
      error: "Ugyldig PDF-type. Bruk ?type=schedule eller ?type=roster.",
      code: "INVALID_PDF_TYPE",
    };
  }

  const planRes = await getSessionPlanForBooking(bookingId, db);
  if (!planRes.ok) {
    return {
      ok: false,
      status: planRes.status,
      error: planRes.error,
      code: planRes.code,
    };
  }

  const sp = planRes.data.sessionPlan;
  if (!sp) {
    return {
      ok: false,
      status: 404,
      error: "Det finnes ingen lagret Session Plan for denne bookingen ennå.",
      code: "SESSION_PLAN_NOT_FOUND",
    };
  }

  if (sp.status === "archived") {
    return {
      ok: false,
      status: 409,
      error: "Arkiverte øktplaner kan ikke eksporteres som aktiv PDF.",
      code: "PLAN_ARCHIVED",
    };
  }

  if (
    typeof options.expectedVersion === "number" &&
    Number.isInteger(options.expectedVersion) &&
    options.expectedVersion !== sp.version
  ) {
    return {
      ok: false,
      status: 409,
      error: `PDF-forespørselen gjelder versjon ${options.expectedVersion}, men lagret plan er versjon ${sp.version}. Last inn på nytt.`,
      code: "VERSION_MISMATCH",
    };
  }

  if (!planRes.data.isHistorical && (sp.isStale || sp.planData.hasErrors)) {
    return {
      ok: false,
      status: 409,
      error: sp.isStale
        ? "Øktplanen er utdatert i forhold til booking eller headsetstatus. Revalider og lagre før PDF-eksport."
        : "Øktplanen inneholder konflikter eller valideringsfeil. Rett feilene før PDF-eksport.",
      code: "PLAN_STALE_OR_INVALID",
    };
  }

  const pdfInput = {
    booking: planRes.data.booking,
    plan: sp.planData,
    version: sp.version,
    isHistorical: planRes.data.isHistorical,
  };

  const buffer =
    type === "schedule"
      ? await generateSchedulePdfBuffer(pdfInput)
      : await generateRosterHeadsetPdfBuffer(pdfInput);

  const customerSlug =
    sanitizeFilenamePart(
      planRes.data.booking.companyName ||
        `${planRes.data.booking.firstName}-${planRes.data.booking.lastName}`
    ) || "arrangement";
  const prefix = type === "schedule" ? "kampplan" : "lagoppstilling-headset";
  const filename = `${prefix}-${planRes.data.booking.date}-${customerSlug}-v${sp.version}.pdf`;

  return {
    ok: true,
    status: 200,
    buffer,
    filename,
    version: sp.version,
  };
}
