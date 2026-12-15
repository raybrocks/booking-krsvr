import { NextRequest, NextResponse } from 'next/server';
import { isFikenConfigured, listFikenCustomers } from '@/lib/fiken';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/fiken/customers
 * - Without `?orgNr`: returns active Fiken customers for `krs-vr-arena-as`.
 * - With `?orgNr=<9 digits>`: looks up company details from Brønnøysundregistrene.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const orgNrParam = req.nextUrl.searchParams.get('orgNr');

    if (orgNrParam !== null) {
      const cleanOrgNr = orgNrParam.replace(/\D/g, '');
      if (!/^\d{9}$/.test(cleanOrgNr)) {
        return NextResponse.json(
          { error: 'Organisasjonsnummer må være 9 siffer' },
          { status: 400 }
        );
      }

      const brregRes = await fetch(
        `https://data.brreg.no/enhetsregisteret/api/enheter/${cleanOrgNr}`,
        { cache: 'no-store' }
      );

      if (brregRes.status === 404) {
        return NextResponse.json(
          { found: false, error: `Fant ingen enhet med org.nr ${cleanOrgNr} i Brønnøysundregistrene` },
          { status: 404 }
        );
      }

      if (!brregRes.ok) {
        return NextResponse.json(
          { error: `Brønnøysund-oppslag feilet (HTTP ${brregRes.status})` },
          { status: 502 }
        );
      }

      const data = await brregRes.json();
      const addrObj = data.forretningsadresse || data.postadresse || {};
      const streetAddress = Array.isArray(addrObj.adresse)
        ? addrObj.adresse.filter(Boolean).join(', ')
        : '';

      return NextResponse.json({
        found: true,
        name: data.navn || '',
        organizationNumber: data.organisasjonsnummer || cleanOrgNr,
        address: {
          streetAddress,
          postCode: addrObj.postnummer || '',
          city: addrObj.poststed || '',
          country: addrObj.land || 'Norge',
        },
      });
    }

    if (!isFikenConfigured()) {
      return NextResponse.json(
        { configured: false, customers: [], error: 'FIKEN_API_TOKEN er ikke konfigurert' },
        { status: 200 }
      );
    }

    const customers = await listFikenCustomers();
    return NextResponse.json({ configured: true, customers });
  } catch (error: any) {
    console.error('GET /api/admin/fiken/customers error:', error);
    return NextResponse.json(
      { error: error?.message || 'Kunne ikke hente Fiken-kunder' },
      { status: 500 }
    );
  }
}
