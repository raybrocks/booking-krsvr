import { NextRequest, NextResponse } from 'next/server';
import {
  createFikenCustomer,
  createFikenInvoiceDraft,
  isFikenConfigured,
  type FikenInvoiceDraftLineInput,
} from '@/lib/fiken';
import { isValidIsoDate } from '@/lib/store-settings';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const VALID_ACCOUNTS = new Set(['3050', '3006', '3007', '3000', '3220']);
const VALID_VAT_TYPES = new Set(['LOW', 'HIGH', 'OUTSIDE']);

/**
 * POST /api/admin/fiken/invoice-draft
 * Creates an unbooked invoice draft in Fiken (`POST /invoices/drafts`),
 * optionally creating the Fiken customer first when `newCustomer` is provided.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!isFikenConfigured()) {
      return NextResponse.json(
        { error: 'FIKEN_API_TOKEN er ikke konfigurert på serveren' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const issueDate = typeof body?.issueDate === 'string' ? body.issueDate.trim() : '';
    const daysUntilDueDate = Math.round(Number(body?.daysUntilDueDate ?? 14));

    if (!isValidIsoDate(issueDate)) {
      return NextResponse.json(
        { error: 'Ugyldig fakturadato (bruk ÅÅÅÅ-MM-DD)' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(daysUntilDueDate) || daysUntilDueDate < 0 || daysUntilDueDate > 180) {
      return NextResponse.json(
        { error: 'Betalingsfrist må være mellom 0 og 180 dager' },
        { status: 400 }
      );
    }

    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length === 0) {
      return NextResponse.json(
        { error: 'Fakturautkastet må inneholde minst én linje' },
        { status: 400 }
      );
    }

    const lines: FikenInvoiceDraftLineInput[] = [];
    for (let i = 0; i < rawLines.length; i += 1) {
      const l = rawLines[i];
      const description = typeof l?.description === 'string' ? l.description.trim() : '';
      const quantity = Number(l?.quantity);
      const unitPriceNok = Number(l?.unitPriceNok);
      const priceIncludesVat = l?.priceIncludesVat !== false;
      const incomeAccount = String(l?.incomeAccount || '');
      const vatType = String(l?.vatType || '');
      const comment = typeof l?.comment === 'string' ? l.comment.trim() : undefined;

      if (!description) {
        return NextResponse.json(
          { error: `Linje ${i + 1} mangler beskrivelse` },
          { status: 400 }
        );
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return NextResponse.json(
          { error: `Linje ${i + 1} må ha antall større enn 0` },
          { status: 400 }
        );
      }
      if (!Number.isFinite(unitPriceNok) || unitPriceNok < 0) {
        return NextResponse.json(
          { error: `Linje ${i + 1} har ugyldig enhetspris` },
          { status: 400 }
        );
      }
      if (!VALID_ACCOUNTS.has(incomeAccount) || !VALID_VAT_TYPES.has(vatType)) {
        return NextResponse.json(
          { error: `Linje ${i + 1} har ugyldig inntektskonto eller MVA-kode` },
          { status: 400 }
        );
      }

      lines.push({
        description,
        quantity,
        unitPriceNok,
        priceIncludesVat,
        incomeAccount: incomeAccount as FikenInvoiceDraftLineInput['incomeAccount'],
        vatType: vatType as FikenInvoiceDraftLineInput['vatType'],
        comment,
      });
    }

    let customerId = Number(body?.customerId);
    let customerName = typeof body?.customerName === 'string' ? body.customerName.trim() : '';

    if (body?.newCustomer && typeof body.newCustomer === 'object') {
      const nc = body.newCustomer;
      const created = await createFikenCustomer({
        name: String(nc.name || ''),
        email: typeof nc.email === 'string' ? nc.email : undefined,
        organizationNumber:
          typeof nc.organizationNumber === 'string' ? nc.organizationNumber : undefined,
        phoneNumber: typeof nc.phoneNumber === 'string' ? nc.phoneNumber : undefined,
        address: nc.address && typeof nc.address === 'object' ? nc.address : undefined,
      });
      customerId = created.contactId;
      customerName = created.name;
    }

    if (!Number.isFinite(customerId) || customerId <= 0) {
      return NextResponse.json(
        { error: 'Velg en Fiken-kunde eller opprett en ny kunde før utkastet lagres' },
        { status: 400 }
      );
    }

    const result = await createFikenInvoiceDraft({
      customerId,
      issueDate,
      daysUntilDueDate,
      yourReference: typeof body?.yourReference === 'string' ? body.yourReference : undefined,
      ourReference: typeof body?.ourReference === 'string' ? body.ourReference : undefined,
      orderReference: typeof body?.orderReference === 'string' ? body.orderReference : undefined,
      invoiceText: typeof body?.invoiceText === 'string' ? body.invoiceText : undefined,
      lines,
    });

    return NextResponse.json({
      success: true,
      draftId: result.draftId,
      uuid: result.uuid,
      fikenUrl: result.fikenUrl,
      customerId,
      customerName: customerName || undefined,
    });
  } catch (error: any) {
    console.error('POST /api/admin/fiken/invoice-draft error:', error);
    return NextResponse.json(
      { error: error?.message || 'Kunne ikke opprette fakturautkast i Fiken' },
      { status: 500 }
    );
  }
}
