"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Bell,
  Calendar,
  CheckCheck,
  ChevronRight,
  Clock,
  Gift,
  Loader2,
  MailQuestion,
  RefreshCw,
  Settings,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

export interface AdminNotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  url?: string | null;
  tag?: string | null;
  bookingId?: string | null;
  sentCount: number;
  failedCount: number;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

type NotificationFilter = "all" | "booking_new" | "changes" | "inquiry" | "giftcard";

interface AdminNotificationsManagerProps {
  onUnreadCountChange?: (count: number) => void;
  onOpenBooking?: (bookingId: string, url?: string | null) => void;
  onNavigateTab?: (
    tab: "upcoming" | "archive" | "inquiries" | "giftcards" | "settings",
    search?: string
  ) => void;
  onOpenPushSettings?: () => void;
}

function formatNotificationTime(isoString: string): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return "Akkurat nå";
  if (diffMins < 60) return `For ${diffMins} min siden`;

  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const timeFmt = new Intl.DateTimeFormat("nb-NO", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const dateOslo = dayFmt.format(date);
  const todayOslo = dayFmt.format(now);
  const yesterdayOslo = dayFmt.format(new Date(now.getTime() - 86400000));
  const hhmm = timeFmt.format(date);

  if (dateOslo === todayOslo) return `I dag ${hhmm}`;
  if (dateOslo === yesterdayOslo) return `I går ${hhmm}`;

  const [y, m, d] = dateOslo.split("-");
  return `${d}.${m}.${y.slice(-2)} ${hhmm}`;
}

function getTypeMeta(type: string): {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  bgClass: string;
} {
  switch (type) {
    case "booking_new":
      return {
        label: "Ny booking",
        icon: Calendar,
        iconClass: "text-zinc-200",
        bgClass: "bg-white/[0.08] border-white/[0.14]",
      };
    case "booking_cancelled":
      return {
        label: "Kansellert",
        icon: XCircle,
        iconClass: "text-red-400",
        bgClass: "bg-red-500/10 border-red-500/20",
      };
    case "booking_names":
      return {
        label: "Navneliste",
        icon: Users,
        iconClass: "text-emerald-400",
        bgClass: "bg-emerald-500/10 border-emerald-500/20",
      };
    case "booking_change":
      return {
        label: "Endring",
        icon: Clock,
        iconClass: "text-amber-300",
        bgClass: "bg-amber-500/10 border-amber-500/20",
      };
    case "inquiry":
      return {
        label: "Forespørsel",
        icon: MailQuestion,
        iconClass: "text-sky-300",
        bgClass: "bg-sky-500/10 border-sky-500/20",
      };
    case "giftcard":
      return {
        label: "Gavekort",
        icon: Gift,
        iconClass: "text-amber-300",
        bgClass: "bg-amber-500/10 border-amber-500/20",
      };
    default:
      return {
        label: "Varsel",
        icon: Bell,
        iconClass: "text-zinc-300",
        bgClass: "bg-white/[0.06] border-white/[0.1]",
      };
  }
}

export default function AdminNotificationsManager({
  onUnreadCountChange,
  onOpenBooking,
  onNavigateTab,
  onOpenPushSettings,
}: AdminNotificationsManagerProps) {
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const hasLoadedOnceRef = useRef(false);
  const onUnreadCountChangeRef = useRef(onUnreadCountChange);

  useEffect(() => {
    onUnreadCountChangeRef.current = onUnreadCountChange;
  }, [onUnreadCountChange]);

  const fetchNotifications = useCallback(async (silent = false) => {
    if (silent || hasLoadedOnceRef.current) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch(`/api/admin/notifications?limit=100&t=${Date.now()}`);
      if (!res.ok) throw new Error("Failed to load notifications");
      const data = await res.json();
      const list = Array.isArray(data.notifications) ? data.notifications : [];
      const unread = typeof data.unreadCount === "number" ? data.unreadCount : 0;
      setNotifications(list);
      setUnreadCount(unread);
      onUnreadCountChangeRef.current?.(unread);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      console.error("Failed to fetch notifications:", err);
      toast.error("Kunne ikke hente varslingslogg");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isRead: true, readAt: new Date().toISOString() } : item
      )
    );
    setUnreadCount((prev) => {
      const next = Math.max(0, prev - 1);
      onUnreadCountChange?.(next);
      return next;
    });

    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isRead: true }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
          onUnreadCountChange?.(data.unreadCount);
        }
      }
    } catch (err) {
      console.error("Failed to mark notification read:", err);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      if (!res.ok) throw new Error("Failed");
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => ({ ...item, isRead: true, readAt: item.readAt || nowIso }))
      );
      setUnreadCount(0);
      onUnreadCountChange?.(0);
      toast.success("Alle varslinger markert som lest");
    } catch {
      toast.error("Kunne ikke oppdatere varslingsstatus");
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (item: AdminNotificationItem) => {
    if (!item.isRead) {
      markAsRead(item.id);
    }

    if (item.bookingId && onOpenBooking) {
      onOpenBooking(item.bookingId, item.url);
      return;
    }

    if (item.url && onNavigateTab) {
      try {
        const parsed = new URL(item.url, window.location.origin);
        const tabParam = parsed.searchParams.get("tab");
        const searchParam = parsed.searchParams.get("search") || undefined;
        if (
          tabParam === "inquiries" ||
          tabParam === "giftcards" ||
          tabParam === "archive" ||
          tabParam === "upcoming" ||
          tabParam === "settings"
        ) {
          onNavigateTab(tabParam, searchParam);
          return;
        }
        if (searchParam) {
          onNavigateTab("upcoming", searchParam);
          return;
        }
      } catch {
        // Fallback below
      }
      onNavigateTab("upcoming");
    }
  };

  const filteredNotifications = notifications.filter((item) => {
    if (filter === "all") return true;
    if (filter === "changes") {
      return (
        item.type === "booking_change" ||
        item.type === "booking_cancelled" ||
        item.type === "booking_names"
      );
    }
    return item.type === filter;
  });

  const filterButtons: Array<{ id: NotificationFilter; label: string }> = [
    { id: "all", label: "Alle" },
    { id: "booking_new", label: "Nye bookinger" },
    { id: "changes", label: "Endringer & avbestilling" },
    { id: "inquiry", label: "Forespørsler" },
    { id: "giftcard", label: "Gavekort" },
  ];

  return (
    <div className="space-y-5">
      {/* Header Summary & Actions */}
      <div className="apple-surface rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-white">Varslingslogg</div>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {unreadCount > 0
                ? `${unreadCount} ${unreadCount === 1 ? "ulest varsel" : "uleste varsler"} · ${notifications.length} siste totalt`
                : `Alle varsler er lest · ${notifications.length} siste totalt`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll}
                className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-xs font-medium text-zinc-200 hover:text-white disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Marker alle som lest</span>
              </button>
            )}
            {onOpenPushSettings && (
              <button
                type="button"
                onClick={onOpenPushSettings}
                className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-400" />
                <span>Push-innstillinger</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchNotifications(true)}
              disabled={refreshing}
              className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span>Oppdater</span>
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 pt-1 overflow-x-auto pb-1">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`apple-press px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  active
                    ? "bg-white text-black font-semibold"
                    : "bg-black/40 text-zinc-400 hover:text-white border border-white/[0.07] font-medium"
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Log List */}
      {loading ? (
        <div className="apple-surface rounded-2xl p-10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-300" />
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="apple-surface rounded-2xl p-8 text-center space-y-2">
          <Bell className="w-6 h-6 text-zinc-500 mx-auto" />
          <p className="text-sm text-zinc-300">Ingen varslinger i denne visningen.</p>
          <p className="text-xs text-zinc-500">
            Nye bookinger, endringer, navnelister, forespørsler og gavekort logges automatisk her.
          </p>
        </div>
      ) : (
        <div className="apple-surface rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {filteredNotifications.map((item) => {
            const meta = getTypeMeta(item.type);
            const Icon = meta.icon;
            const clickable = Boolean(item.bookingId || item.url);

            return (
              <div
                key={item.id}
                onClick={() => clickable && handleItemClick(item)}
                role={clickable ? "button" : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={(e) => {
                  if (clickable && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    handleItemClick(item);
                  }
                }}
                className={`p-4 flex items-start gap-3.5 transition-colors ${
                  clickable ? "cursor-pointer hover:bg-white/[0.04]" : ""
                } ${!item.isRead ? "bg-white/[0.04]" : ""}`}
              >
                <div
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.bgClass}`}
                >
                  <Icon className={`w-4 h-4 ${meta.iconClass}`} />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {!item.isRead && (
                        <span
                          className="w-2 h-2 rounded-full bg-white shrink-0"
                          aria-label="Ulest"
                        />
                      )}
                      <span
                        className={`text-sm font-medium truncate ${
                          item.isRead ? "text-zinc-200" : "text-white"
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[11px] text-zinc-500 shrink-0 tabular-nums">
                      {formatNotificationTime(item.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed break-words">
                    {item.body}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-zinc-500">
                    <span>{meta.label}</span>
                    {item.sentCount > 0 && (
                      <span>
                        · Push til {item.sentCount}{" "}
                        {item.sentCount === 1 ? "enhet" : "enheter"}
                      </span>
                    )}
                    {!item.isRead && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(item.id);
                        }}
                        className="text-zinc-200 hover:text-white hover:underline ml-auto"
                      >
                        Marker lest
                      </button>
                    )}
                  </div>
                </div>

                {clickable && (
                  <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0 mt-2.5" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
