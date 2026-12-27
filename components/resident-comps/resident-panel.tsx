"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { getAnnouncementsAction, type AnnouncementRow } from "@/app/actions/announcement-actions";
import BlotterReportingForm from "@/components/resident-comps/blotter";
import {
  getResidentEmergencyHistoryAction,
  type EmergencyHistoryItem,
} from "@/app/actions/history-actions";
import { AccountHeader, ProfileSection, PasswordSection } from "@/components/resident-comps/resident-account";
import { AlarmChannels } from "@/lib/native-alarm-channels";
import { readLocationAndMic, geoFailure, mediaFailure, type Perm } from "@/lib/native-permissions";

export type ResidentPanel = "account" | "history" | "announcements" | "blotter";

interface ResidentPanelsProps {
  panel: ResidentPanel;
  fullScreen?: boolean;
}

type PermState = Perm;
type PermissionKey = "notifications" | "location" | "microphone";
type BadgeTone = "ok" | "bad" | "warn" | "idle";
type Context = "ios-app" | "ios-browser" | "android-app" | "android-browser" | "desktop";

type HelpModalState = {
  title: string;
  message: string;
  steps: string[];
} | null;

const PAGE_SIZE = 10;

const PERMISSION_LABELS: Record<PermissionKey, string> = {
  notifications: "Notifications",
  location: "Location",
  microphone: "Microphone",
};

const FALLBACK_ANNOUNCEMENTS = [
  {
    key: "road-closure",
    title: "Community Road Closure",
    description: "A portion of Regalado Avenue will be closed for maintenance from 8:00 AM to 5:00 PM.",
    date: "Today",
  },
  {
    key: "health-schedule",
    title: "Barangay Health Schedule",
    description: "Free blood pressure checkups are available at the community center.",
    date: "Yesterday",
  },
];

const getContext = (): Context => {
  // The APK is a native shell, so it has no address bar or Home Screen install steps.
  if (Capacitor.isNativePlatform()) return "android-app";

  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  if (isIOS) return standalone ? "ios-app" : "ios-browser";
  if (isAndroid) return standalone ? "android-app" : "android-browser";
  return "desktop";
};

const buildEnableSteps = (key: PermissionKey): string[] => {
  const label = PERMISSION_LABELS[key];

  switch (getContext()) {
    case "ios-app":
      return [
        "Open your iPhone Settings app.",
        "Scroll down and tap BGLRR.",
        `Tap ${label} and set it to Allow.`,
      ];
    case "ios-browser":
      return [
        "Tap the aA button in the address bar.",
        "Tap Website Settings.",
        `Set ${label} to Allow.`,
        "Reload the page.",
      ];
    case "android-app":
      return [
        "Long-press the BGLRR app icon on your home screen.",
        "Tap App info (ⓘ), then Permissions.",
        `Turn on ${label}.`,
      ];
    case "android-browser":
      return [
        "Tap the lock or tune icon next to the address bar.",
        "Tap Permissions.",
        `Set ${label} to Allow.`,
        "Reload the page.",
      ];
    default:
      return [
        "Click the lock or settings icon next to the URL bar.",
        "Open Site settings.",
        `Set ${label} to Allow, then reload the page.`,
      ];
  }
};

const Badge = ({ tone, children }: { tone: BadgeTone; children: ReactNode }) => {
  const styles: Record<BadgeTone, string> = {
    ok: "bg-emerald-50 text-emerald-700",
    bad: "bg-red-50 text-red-600",
    warn: "bg-amber-50 text-amber-700",
    idle: "bg-blue-50 text-[#2020a2]",
  };
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${styles[tone]}`}>
      {children}
    </span>
  );
};

const permBadge = (state: PermState) => {
  if (state === "granted") return <Badge tone="ok">Allowed</Badge>;
  if (state === "denied") return <Badge tone="bad">Blocked</Badge>;
  if (state === "unsupported") return <Badge tone="warn">Not supported</Badge>;
  return <Badge tone="idle">Turn on</Badge>;
};

const SettingRow = ({
  title,
  subtitle,
  badge,
  onClick,
  bordered = true,
}: {
  title: string;
  subtitle: string;
  badge?: ReactNode;
  onClick?: () => void;
  bordered?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={`flex w-full items-center justify-between gap-3 px-4 py-4 text-left disabled:cursor-default ${
      bordered ? "border-t border-zinc-200" : ""
    }`}
  >
    <span className="min-w-0">
      <span className="block font-semibold text-zinc-900">{title}</span>
      <span className="mt-0.5 block text-xs text-zinc-500">{subtitle}</span>
    </span>
    {badge ?? <span className="text-zinc-400">›</span>}
  </button>
);

function usePagination<T>(items: T[], resetKey: unknown, pageSize = PAGE_SIZE) {
  const [page, setPage] = useState(1);

  // Return to page 1 when the filter or data source changes.
  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return { page: safePage, setPage, totalPages, pageItems };
}

const Pagination = ({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) => {
  if (totalPages <= 1) return null;

  const btn =
    "rounded-full bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className="flex items-center justify-between pt-2">
      <button
        type="button"
        className={btn}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        ← Previous
      </button>
      <span className="text-xs font-semibold text-zinc-500">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className={btn}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next →
      </button>
    </div>
  );
};

export function ResidentPanels({ panel, fullScreen = false }: ResidentPanelsProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [emergencyHistory, setEmergencyHistory] = useState<EmergencyHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<"all" | "resolved" | "cancelled">("all");
  const [swVersion, setSwVersion] = useState<string>("");

  const [notifPerm, setNotifPerm] = useState<PermState>("prompt");
  const [locPerm, setLocPerm] = useState<PermState>("prompt");
  const [micPerm, setMicPerm] = useState<PermState>("prompt");
  const [helpModal, setHelpModal] = useState<HelpModalState>(null);

  // Derived data and pagination. These run on every render, before the early return below.
  const filteredHistory = emergencyHistory.filter((item) => {
    if (historyFilter === "all") return true;
    return item.status.toLowerCase() === historyFilter;
  });

  const announcementItems =
    announcements.length > 0
      ? announcements.map((a) => ({
          key: String(a.id),
          title: a.title,
          description: a.description,
          date: new Date(a.scheduled_at).toLocaleString(),
        }))
      : FALLBACK_ANNOUNCEMENTS;

  const historyPager = usePagination(filteredHistory, historyFilter);
  const announcementPager = usePagination(announcementItems, announcements.length);

  const openEnableHelp = (key: PermissionKey, reason: string) => {
    setHelpModal({
      title: `Turn on ${PERMISSION_LABELS[key]}`,
      message: reason,
      steps: buildEnableSteps(key),
    });
  };

  // When a permission is refused: on the APK, open BGLRR's permission page directly.
  // In the browser, show the steps.
  const openDeniedPermission = (key: PermissionKey, reason: string) => {
    if (Capacitor.isNativePlatform()) {
      setHelpModal({
        title: `Turn on ${PERMISSION_LABELS[key]}`,
        message: `${reason} Turn it on in the screen that opened, then come back.`,
        steps: [],
      });
      AlarmChannels.openAppSettings().catch(() => openEnableHelp(key, reason));
      return;
    }
    openEnableHelp(key, reason);
  };

  // A message with no steps, shown in the same box.
  const showNotice = (title: string, message: string) => {
    setHelpModal({ title, message, steps: [] });
  };

  // The phone's own location service is switched off. On the APK, open the Location screen.
  const showLocationOffNotice = () => {
    const native = Capacitor.isNativePlatform();
    showNotice(
      "Turn on Location",
      native
        ? "Your phone's location is off. Turn it on in the screen that opened, then try again."
        : "Your device's location service is off. Turn it on, then try again."
    );
    if (native) AlarmChannels.openLocationSettings().catch(() => {});
  };

  // Announcements
  useEffect(() => {
    if (panel !== "announcements") return;
    getAnnouncementsAction().then(setAnnouncements);
  }, [panel]);

  // History
  useEffect(() => {
    if (panel !== "history") return;

    let cancelled = false;
    setIsLoadingHistory(true);

    getResidentEmergencyHistoryAction()
      .then((rows) => {
        if (!cancelled) setEmergencyHistory(rows);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [panel]);

  // Service worker version (browser only; the APK has no service worker)
  useEffect(() => {
    if (panel !== "account") return;
    if (Capacitor.isNativePlatform()) return;
    if (!("serviceWorker" in navigator)) return;

    let cancelled = false;
    navigator.serviceWorker.ready.then((reg) => {
      if (cancelled || !reg.active) return;
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => {
        if (event.data?.version) setSwVersion(event.data.version);
      };
      reg.active.postMessage({ type: "GET_VERSION" }, [channel.port2]);
    });

    return () => {
      cancelled = true;
    };
  }, [panel]);

  // Live permission states. Read when the account page opens, and again when the phone comes back
  // from the settings screen, so the badges are never stale.
  useEffect(() => {
    if (panel !== "account") return;

    const refresh = async () => {
      const rw = await readLocationAndMic();
      setLocPerm(rw.location);
      setMicPerm(rw.microphone);

      if (Capacitor.isNativePlatform()) {
        PushNotifications.checkPermissions()
          .then((res) =>
            setNotifPerm(
              res.receive === "granted" ? "granted" : res.receive === "denied" ? "denied" : "prompt"
            )
          )
          .catch(() => setNotifPerm("prompt"));
      } else if ("Notification" in window) {
        const p = Notification.permission;
        setNotifPerm(p === "default" ? "prompt" : (p as PermState));
      } else {
        setNotifPerm("unsupported");
      }
    };

    refresh();
    const onReturn = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);

    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [panel]);

  // Always try the real prompt first. Android and browsers only show it when they still allow it,
  // so the steps appear only if the request is refused.
  const handleNotifications = async () => {
    if (Capacitor.isNativePlatform()) {
      const { receive } = await PushNotifications.requestPermissions();
      if (receive === "granted") {
        setNotifPerm("granted");
        await PushNotifications.register();
      } else {
        setNotifPerm("denied");
        openDeniedPermission("notifications", "Notifications are off, so emergency alerts may not reach you.");
      }
      return;
    }

    if (!("Notification" in window) || getContext() === "ios-browser") {
      setHelpModal({
        title: "Add the app to your Home Screen",
        message: "Alerts on iPhone only work after you add BGLRR to your Home Screen.",
        steps: [
          "Tap the Share button at the bottom of Safari.",
          "Tap 'Add to Home Screen'.",
          "Open BGLRR from your Home Screen and turn on Notifications.",
        ],
      });
      return;
    }

    const result = await Notification.requestPermission();
    setNotifPerm(result === "default" ? "prompt" : (result as PermState));
    if (result === "denied") {
      openEnableHelp("notifications", "Notifications are blocked for this site.");
    }
  };

  const handleLocation = () => {
    if (!("geolocation" in navigator)) {
      setLocPerm("unsupported");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => setLocPerm("granted"),
      (err) => {
        const failure = geoFailure(err);
        if (failure === "denied") {
          setLocPerm(Capacitor.isNativePlatform() ? "prompt" : "denied");
          openDeniedPermission("location", "Responders need your location to find you.");
        } else if (failure === "unavailable") {
          showLocationOffNotice();
        } else {
          showNotice("Location", "Could not get your location. Try again with a clear view of the sky.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleVoiceSos = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPerm("unsupported");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMicPerm("granted");
    } catch (err) {
      switch (mediaFailure(err)) {
        case "denied":
          setMicPerm(Capacitor.isNativePlatform() ? "prompt" : "denied");
          openDeniedPermission("microphone", "Microphone access was denied, so voice SOS is off.");
          break;
        case "no-device":
          showNotice("Voice SOS", "No microphone was found on this phone.");
          break;
        case "busy":
          showNotice("Voice SOS", "The microphone is being used by another app. Close that app, then try again.");
          break;
        default:
          showNotice("Voice SOS", "Could not turn on the microphone. Try again.");
      }
    }
  };

  const voiceSosSubtitle =
    micPerm === "granted"
      ? "You can call for help by voice."
      : micPerm === "denied"
        ? "Blocked. Tap to turn it on."
        : micPerm === "unsupported"
          ? "Not supported in this browser."
          : "Lets you call for help by voice.";

  if (panel === "blotter") {
    return <BlotterReportingForm />;
  }

  const title =
    panel === "account"
      ? "Account & App Settings"
      : panel === "history"
        ? "Emergency History"
        : "Announcement Inbox";

  const resolvedCount = emergencyHistory.filter(
    (i) => i.status.toLowerCase() === "resolved"
  ).length;
  const cancelledCount = emergencyHistory.filter(
    (i) => i.status.toLowerCase() === "cancelled"
  ).length;

  return (
    <main
      className={
        fullScreen
          ? "min-h-screen bg-white text-[#0a0a0a]"
          : "absolute inset-0 z-[60] flex items-end justify-center bg-black/35 backdrop-blur-[2px]"
      }
    >
      <section
        className={
          fullScreen
            ? "mx-auto min-h-screen w-full max-w-105 overflow-y-auto px-6 py-5 pb-10"
            : "max-h-[82dvh] w-full max-w-105 overflow-y-auto rounded-t-[28px] bg-white p-5 pb-8 shadow-[0_-12px_40px_rgba(0,0,0,0.18)]"
        }
      >
        {fullScreen ? (
          <button
            type="button"
            onClick={() => window.history.back()}
            className="mb-6 inline-flex items-center gap-2 rounded-full bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-800"
          >
            <span aria-hidden="true">←</span> Back
          </button>
        ) : (
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-zinc-200" />
        )}

        <div className="mb-5">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-zinc-400">Resident</p>
          <h1 className="text-xl font-extrabold text-zinc-950">{title}</h1>
        </div>

        {panel === "account" && (
          <div className="space-y-4">
            <AccountHeader />

            {helpModal && (
              <div
                role="alert"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              >
                <p className="font-bold">{helpModal.title}</p>
                <p className="mt-1 leading-relaxed">{helpModal.message}</p>
                {helpModal.steps.length > 0 && (
                  <ol className="mt-3 list-decimal space-y-1 pl-5 leading-relaxed">
                    {helpModal.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                )}
                <button
                  type="button"
                  onClick={() => setHelpModal(null)}
                  className="mt-3 text-xs font-bold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            <ProfileSection />
            <PasswordSection />

            <div className="overflow-hidden rounded-2xl border border-zinc-200 shadow-sm">
              <SettingRow
                bordered={false}
                title="Notifications"
                subtitle="Emergency and barangay alerts"
                badge={permBadge(notifPerm)}
                onClick={handleNotifications}
              />
              <SettingRow
                title="Location"
                subtitle="Lets responders find you while you use the app"
                badge={permBadge(locPerm)}
                onClick={handleLocation}
              />
              <SettingRow
                title="Voice SOS"
                subtitle={voiceSosSubtitle}
                badge={permBadge(micPerm)}
                onClick={handleVoiceSos}
              />
            </div>

            <button
              type="button"
              className="w-full rounded-xl border border-red-200 py-3 font-bold text-red-600"
            >
              Delete account
            </button>

            <p className="pt-2 text-center text-xs font-medium text-zinc-400">
              {Capacitor.isNativePlatform() ? "BGLRR app" : "BGLRR PWA"} {swVersion ? `• ${swVersion}` : ""}
            </p>
          </div>
        )}

        {panel === "history" && (
          <div className="space-y-4">
            {/* Filter toggles */}
            <div className="flex gap-1.5 rounded-xl bg-zinc-100 p-1">
              {(
                [
                  { key: "all", label: `All (${emergencyHistory.length})` },
                  { key: "resolved", label: `Resolved (${resolvedCount})` },
                  { key: "cancelled", label: `Cancelled (${cancelledCount})` },
                ] as const
              ).map((tab) => {
                const active = historyFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setHistoryFilter(tab.key)}
                    className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                      active
                        ? "bg-white text-zinc-950 shadow-sm"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* List */}
            <div className="space-y-3">
              {isLoadingHistory ? (
                [1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-2xl border border-zinc-100 bg-zinc-50 p-4"
                  />
                ))
              ) : filteredHistory.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-200 px-4 py-10 text-center">
                  <p className="text-sm font-bold text-zinc-700">
                    No {historyFilter !== "all" ? historyFilter : ""} reports found
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Your past emergency requests will appear here once completed or cancelled.
                  </p>
                </div>
              ) : (
                historyPager.pageItems.map((item) => {
                  const isCancelled = item.status.toLowerCase() === "cancelled";

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-base font-extrabold text-zinc-900">
                          {item.category}
                        </h2>
                        <Badge tone={isCancelled ? "bad" : "ok"}>
                          {isCancelled ? "Cancelled" : "Resolved"}
                        </Badge>
                      </div>

                      {isCancelled ? (
                        <div className="mt-2.5 rounded-xl border border-red-100 bg-red-50/70 px-3 py-2 text-xs text-red-900">
                          <span className="font-bold">Reason: </span>
                          {item.detail}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                          {item.detail}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-2.5 text-xs text-zinc-400">
                        <span className="font-mono font-medium">{item.id}</span>
                        <span>{item.date}</span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {!isLoadingHistory && (
              <Pagination
                page={historyPager.page}
                totalPages={historyPager.totalPages}
                onChange={historyPager.setPage}
              />
            )}
          </div>
        )}

        {panel === "announcements" && (
          <div className="space-y-3">
            {announcementPager.pageItems.map((item) => (
              <article key={item.key} className="rounded-2xl border border-zinc-200 p-4 shadow-sm">
                <p className="font-bold text-zinc-900">{item.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{item.description}</p>
                <p className="mt-3 text-xs text-zinc-400">{item.date}</p>
              </article>
            ))}

            <Pagination
              page={announcementPager.page}
              totalPages={announcementPager.totalPages}
              onChange={announcementPager.setPage}
            />
          </div>
        )}
      </section>
    </main>
  );
}