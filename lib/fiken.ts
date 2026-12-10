import type { DailySettlementDay } from '@/lib/receipts';

const FIKEN_API_BASE = 'https://api.fiken.no/api/v2';

/**
 * Customer `Nettbutikk / Dagsoppgjør` and bank account `Vipps Oppgjørskonto`
 * in Fiken company `krs-vr-arena-as`.
 */
export const FIKEN_VIPPS_CONTACT_ID = 15438622376;
export const FIKEN_VIPPS_PAYMENT_ACCOUNT = '1960:10001';

export function getFikenCompanySlug(): string {
  return process.env.FIKEN_COMPANY_SLUG?.trim() || 'krs-vr-arena-as';
}

export function isFikenConfigured(): boolean {
  return Boolean(process.env.FIKEN_API_TOKEN?.trim());
}

function getFikenToken(): string {
  const token = process.env.FIKEN_API_TOKEN?.trim();
  if (!token) {
    throw new Error('FIKEN_API_TOKEN er ikke konfigurert i miljøvariabler');
  }
  return token;
}

async function fikenFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getFikenToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${FIKEN_API_BASE}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(
      `Fiken API HTTP ${response.status} på ${init.method || 'GET'} ${path}${errorBody ? `: ${errorBody.slice(0, 500)}` : ''}`
    );
  }

  return response;
}

function extractIdFromLocation(locationHeader: string | null): string | null {
  if (!locationHeader) return null;
  const trimmed = locationHeader.trim().replace(/\/+$/, '');
  const parts = trimmed.split('/');
  const id = parts[parts.length - 1];
  return id || null;
}

interface FikenSaleSummary {
  saleId: number;
  date?: string;
  deleted?: boolean;
  netAmount?: number;
  vatAmount?: number;
  customer?: { contactId?: number };
  lines?: Array<{ description?: string | null }>;
}

async function fetchAllFikenSalesForContact(contactId: number): Promise<FikenSaleSummary[]> {
  const slug = getFikenCompanySlug();
  const sales: FikenSaleSummary[] = [];
  let page = 0;

  while (true) {
    const res = await fikenFetch(
      `/companies/${slug}/sales?contactId=${contactId}&pageSize=100&page=${page}`
    );
    const batch = (await res.json()) as FikenSaleSummary[];
    if (Array.isArray(batch)) {
      sales.push(...batch);
    }

    const pageCount = Number(res.headers.get('x-request-page-count') || '1');
    page += 1;
    if (page >= pageCount || !Array.isArray(batch) || batch.length === 0) {
      break;
    }
  }

  return sales.filter((s) => !s.deleted && s.customer?.contactId === contactId);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks Fiken for an already-booked sale belonging to `Nettbutikk / Dagsoppgjør`
 * matching this settlement code (`DO-xxx` as a discrete token) or matching both date and gross amount.
 */
export async function findExistingVippsDailySettlementSale(
  day: Pick<DailySettlementDay, 'date' | 'settlementCode' | 'netTurnover'>
): Promise<{ saleId: string } | null> {
  const existingSales = await fetchAllFikenSalesForContact(FIKEN_VIPPS_CONTACT_ID);
  const expectedGrossOre = Math.round(Number(day.netTurnover) * 100);
  const codePattern = day.settlementCode
    ? new RegExp(`(^|[^A-Z0-9])${escapeRegExp(day.settlementCode)}([^A-Z0-9]|$)`, 'i')
    : null;

  for (const sale of existingSales) {
    const hasMatchingCode =
      Boolean(codePattern) &&
      Boolean(
        sale.lines?.some((line) => line.description && codePattern!.test(line.description))
      );

    if (hasMatchingCode) {
      return { saleId: String(sale.saleId) };
    }

    const saleGrossOre = Number(sale.netAmount ?? 0) + Number(sale.vatAmount ?? 0);
    if (sale.date === day.date && saleGrossOre === expectedGrossOre) {
      return { saleId: String(sale.saleId) };
    }
  }

  return null;
}

/**
 * Uploads a PDF attachment to an existing Fiken sales draft before `createSale`.
 */
export async function uploadPdfAttachmentToSaleDraft(
  draftId: string,
  filename: string,
  pdfBuffer: Buffer
): Promise<void> {
  const slug = getFikenCompanySlug();
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const form = new FormData();
  form.set('filename', safeFilename);
  form.set('file', new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }), safeFilename);

  await fikenFetch(`/companies/${slug}/sales/drafts/${draftId}/attachments`, {
    method: 'POST',
    body: form,
  });
}

/**
 * Deletes an unbooked Fiken sales draft (best-effort cleanup if attachment upload fails).
 */
export async function deleteSaleDraft(draftId: string): Promise<void> {
  const slug = getFikenCompanySlug();
  await fikenFetch(`/companies/${slug}/sales/drafts/${draftId}`, {
    method: 'DELETE',
  });
}

/**
 * Books a positive Vipps daily settlement (`DO-xxx`) directly in Fiken API v2
 * under customer `Nettbutikk / Dagsoppgjør`, paid to `Vipps Oppgjørskonto`, with the PDF attached.
 */
export async function bookVippsDailySettlementInFiken(params: {
  day: DailySettlementDay;
  pdfBuffer: Buffer;
}): Promise<{
  saleId: string;
  draftId: string | null;
  alreadyExisted: boolean;
  companySlug: string;
}> {
  const { day, pdfBuffer } = params;
  const companySlug = getFikenCompanySlug();

  if (Number(day.netTurnover) <= 0) {
    throw new Error(
      `Kan ikke autobokføre ${day.settlementCode} (${day.date}) med nettobeløp <= 0 kr (${day.netTurnover} kr)`
    );
  }

  const existing = await findExistingVippsDailySettlementSale(day);
  if (existing) {
    return {
      saleId: existing.saleId,
      draftId: null,
      alreadyExisted: true,
      companySlug,
    };
  }

  const grossOre = Math.round(Number(day.netTurnover) * 100);
  const taxableBasis =
    Number(day.revenue12VatBasis || 0) +
    Number(day.revenue25VatBasis || 0) +
    Number(day.revenueOtherVatBasis || 0);
  const isVatDay = Number(day.outgoingVat || 0) > 0 || taxableBasis > 0;

  const incomeAccount = isVatDay ? '3050' : '3220';
  const vatType = isVatDay ? 'LOW' : 'OUTSIDE';
  const netOre = isVatDay ? Math.round(grossOre / 1.12) : grossOre;
  const lineText = `Vipps Dagsoppgjør ${day.settlementCode} (${day.date}) – Krs VR Arena AS`;

  const draftPayload = {
    invoiceIssueDate: day.date,
    contactId: FIKEN_VIPPS_CONTACT_ID,
    cash: false,
    currency: 'NOK',
    paid: true,
    payments: [
      {
        date: day.date,
        account: FIKEN_VIPPS_PAYMENT_ACCOUNT,
        amount: grossOre,
      },
    ],
    lines: [
      {
        text: lineText,
        vatType,
        incomeAccount,
        net: netOre,
        gross: grossOre,
      },
    ],
  };

  const draftRes = await fikenFetch(`/companies/${companySlug}/sales/drafts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': `vipps-do-draft-${day.settlementCode}-${day.date}`,
    },
    body: JSON.stringify(draftPayload),
  });

  const draftId = extractIdFromLocation(draftRes.headers.get('location'));
  if (!draftId) {
    throw new Error(
      `Fiken opprettet utkast for ${day.settlementCode} (${day.date}), men returnerte ikke draftId i Location-header`
    );
  }

  const attachmentFilename = `Dagsoppgjor_${day.settlementCode}_${day.date}.pdf`;
  try {
    await uploadPdfAttachmentToSaleDraft(draftId, attachmentFilename, pdfBuffer);
  } catch (attachmentErr) {
    await deleteSaleDraft(draftId).catch(() => {});
    throw attachmentErr;
  }

  const saleRes = await fikenFetch(`/companies/${companySlug}/sales/drafts/${draftId}/createSale`, {
    method: 'POST',
    headers: {
      'Idempotency-Key': `vipps-do-sale-${day.settlementCode}-${day.date}`,
    },
  });

  const saleId = extractIdFromLocation(saleRes.headers.get('location')) || draftId;
  return {
    saleId,
    draftId,
    alreadyExisted: false,
    companySlug,
  };
}
