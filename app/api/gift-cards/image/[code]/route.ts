import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { ImageResponse } from 'next/og';
import { prisma } from '@/lib/prisma';
import { setPngDpi } from '@/lib/png-dpi';
import { formatOsloDate } from '@/lib/giftcard-schedule';
import { buildGiftCardOgElement } from '@/lib/giftcard-og-card';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CachedAssets {
  serifRegular: Buffer;
  serifItalic: Buffer;
  sansRegular: Buffer;
  sansSemiBold: Buffer;
  logoDataUri: string;
}

let cachedAssets: CachedAssets | null = null;

function getAssets(): CachedAssets {
  if (cachedAssets) return cachedAssets;

  const root = process.cwd();
  const serifRegular = fs.readFileSync(
    path.join(root, 'assets/fonts/CormorantGaramond-SemiBold.ttf')
  );
  const serifItalic = fs.readFileSync(
    path.join(root, 'assets/fonts/CormorantGaramond-Italic.ttf')
  );
  const sansRegular = fs.readFileSync(path.join(root, 'assets/fonts/Inter-Regular.ttf'));
  const sansSemiBold = fs.readFileSync(path.join(root, 'assets/fonts/Inter-SemiBold.ttf'));
  const logoBuffer = fs.readFileSync(path.join(root, 'public/krsvrarena_logo_hvit.png'));

  cachedAssets = {
    serifRegular,
    serifItalic,
    sansRegular,
    sansSemiBold,
    logoDataUri: `data:image/png;base64,${logoBuffer.toString('base64')}`,
  };

  return cachedAssets;
}

function formatNokPlain(amount: number): string {
  return Math.round(amount)
    .toLocaleString('nb-NO')
    .replace(/\u00A0/g, ' ');
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const cleanCode = (code || '').trim().toUpperCase();

    if (!cleanCode) {
      return NextResponse.json({ error: 'Gavekortkode mangler' }, { status: 400 });
    }

    const giftCard = await prisma.giftCard.findUnique({
      where: { code: cleanCode },
    });

    if (!giftCard || !giftCard.isPaid || giftCard.status === 'cancelled') {
      return NextResponse.json({ error: 'Gavekort ikke funnet' }, { status: 404 });
    }

    const assets = getAssets();
    const isEn = giftCard.locale === 'en';
    const expiryFormatted = formatOsloDate(giftCard.expiresAt, isEn ? 'en' : 'no');
    const personsLabel =
      giftCard.targetPersons === 1
        ? '1 person'
        : isEn
          ? `${giftCard.targetPersons} persons`
          : `${giftCard.targetPersons} personer`;
    const amountLabel = `${formatNokPlain(giftCard.initialAmount)} kr`;

    const greeting = (giftCard.greetingMessage || '').trim();
    const greetingFontSize =
      greeting.length > 185 ? 21 : greeting.length > 110 ? 24 : 28;
    const hasPersonalization = Boolean(
      giftCard.recipientName || giftCard.senderName || greeting
    );

    const imageResponse = new ImageResponse(
      buildGiftCardOgElement({
        logoDataUri: assets.logoDataUri,
        isEn,
        personsLabel,
        amountLabel,
        recipientName: giftCard.recipientName,
        senderName: giftCard.senderName,
        greeting,
        greetingFontSize,
        hasPersonalization,
        code: giftCard.code,
        expiryFormatted,
      }),
      {
        width: 1800,
        height: 1200,
        fonts: [
          {
            name: 'Cormorant Garamond',
            data: assets.serifRegular,
            style: 'normal',
            weight: 600,
          },
          {
            name: 'Cormorant Garamond',
            data: assets.serifItalic,
            style: 'italic',
            weight: 600,
          },
          {
            name: 'Inter',
            data: assets.sansRegular,
            style: 'normal',
            weight: 400,
          },
          {
            name: 'Inter',
            data: assets.sansSemiBold,
            style: 'normal',
            weight: 600,
          },
        ],
      }
    );

    const rawBuffer = Buffer.from(await imageResponse.arrayBuffer());
    const dpiBuffer = setPngDpi(rawBuffer, 300);
    const shouldDownload = req.nextUrl.searchParams.get('download') === '1';

    const headers: Record<string, string> = {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-store',
    };

    if (shouldDownload) {
      headers['Content-Disposition'] =
        `attachment; filename="KRS-VR-Arena-Gavekort-${giftCard.code}-10x15cm-300dpi.png"`;
    }

    return new NextResponse(new Uint8Array(dpiBuffer), { headers });
  } catch (error) {
    console.error('Error generating gift card PNG:', error);
    return NextResponse.json(
      { error: 'Kunne ikke generere gavekortbilde' },
      { status: 500 }
    );
  }
}
