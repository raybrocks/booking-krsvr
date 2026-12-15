import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStaffAuth } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const searchParams = req.nextUrl.searchParams;
    const summaryOnly = searchParams.get('summary') === '1';
    const typeFilter = searchParams.get('type');
    const rawLimit = Number(searchParams.get('limit'));
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 250) : 100;

    const unreadCount = await prisma.adminNotificationLog.count({
      where: { isRead: false },
    });

    if (summaryOnly) {
      return NextResponse.json({ unreadCount });
    }

    const where =
      typeFilter && typeFilter !== 'all'
        ? typeFilter === 'changes'
          ? { type: { in: ['booking_change', 'booking_cancelled', 'booking_names'] } }
          : { type: typeFilter }
        : undefined;

    const notifications = await prisma.adminNotificationLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json({
      notifications,
      unreadCount,
    });
  } catch (error) {
    console.error('GET /api/admin/notifications error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente varslingslogg' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const data = await req.json().catch(() => ({}));
    const now = new Date();

    if (data.markAllRead) {
      await prisma.adminNotificationLog.updateMany({
        where: { isRead: false },
        data: { isRead: true, readAt: now },
      });
      return NextResponse.json({ success: true, unreadCount: 0 });
    }

    if (typeof data.id === 'string' && data.id.trim().length > 0) {
      const nextRead = data.isRead !== undefined ? Boolean(data.isRead) : true;
      await prisma.adminNotificationLog.update({
        where: { id: data.id.trim() },
        data: {
          isRead: nextRead,
          readAt: nextRead ? now : null,
        },
      });
      const unreadCount = await prisma.adminNotificationLog.count({
        where: { isRead: false },
      });
      return NextResponse.json({ success: true, unreadCount });
    }

    return NextResponse.json({ error: 'Ugyldig forespørsel' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/admin/notifications error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke oppdatere varslingsstatus' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireStaffAuth(req, { allowedRoles: ['admin', 'gamemaster'] });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const searchParams = req.nextUrl.searchParams;
    const id = searchParams.get('id');
    const clearRead = searchParams.get('clearRead') === 'true';

    if (clearRead) {
      await prisma.adminNotificationLog.deleteMany({
        where: { isRead: true },
      });
    } else if (id) {
      await prisma.adminNotificationLog.delete({
        where: { id },
      });
    } else {
      return NextResponse.json({ error: 'Mangler id eller clearRead=true' }, { status: 400 });
    }

    const unreadCount = await prisma.adminNotificationLog.count({
      where: { isRead: false },
    });

    return NextResponse.json({ success: true, unreadCount });
  } catch (error) {
    console.error('DELETE /api/admin/notifications error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke slette varsling' },
      { status: 500 }
    );
  }
}
