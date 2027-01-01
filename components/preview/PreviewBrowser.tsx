"use client";

import { useEffect, useState } from "react";

const screens = [
  { group: "Resident", label: "Login", path: "/pwa/resident/login?preview=1" },
  { group: "Resident", label: "Sign up", path: "/pwa/resident/signup?preview=1" },
  { group: "Resident", label: "Email verification", path: "/pwa/resident/otp?preview=1" },
  { group: "Resident", label: "Dashboard", path: "/pwa/resident/dashboard?preview=1" },
  { group: "Resident", label: "Emergency history", path: "/pwa/resident/history?preview=1" },
  { group: "Resident", label: "Account settings", path: "/pwa/resident/settings?preview=1" },
  { group: "Resident", label: "Announcements", path: "/pwa/resident/announcements?preview=1" },
  { group: "Resident", label: "Verification pending", path: "/pwa/resident/unverified?preview=1" },
  { group: "Resident", label: "Verification rejected", path: "/pwa/resident/rejected?preview=1" },
  { group: "Resident", label: "Emergency call", path: "/pwa/resident/call/emergency-1048?preview=1&category=fire" },
  { group: "Responder", label: "Login", path: "/pwa/responder/login?preview=1" },
  { group: "Responder", label: "Dashboard", path: "/pwa/responder/dashboard?preview=1" },
  { group: "Responder", label: "Emergency call", path: "/pwa/responder/call/emergency-1048?preview=1&category=fire" },
  { group: "Operator", label: "Login", path: "/operator/login?preview=1" },
  { group: "Operator", label: "Dashboard", path: "/operator/dashboard?preview=1" },
  { group: "Operator", label: "Emergency call", path: "/operator/call/emergency-1048?preview=1&token=preview&category=fire" },
  { group: "Admin", label: "Accounts", path: "/admin/accounts?preview=1" },
  { group: "Admin", label: "Create account", path: "/admin/create?preview=1" },
  { group: "System", label: "Unauthorized", path: "/unauthorized?preview=1" },
];

const previewCookie = "bglrr_preview";

function clearPreviewCookie() {
  document.cookie = `${previewCookie}=; Max-Age=0; Path=/; SameSite=Lax`;
}

export default function PreviewBrowser() {
  const [selectedPath, setSelectedPath] = useState(screens[3].path);
  const [previewEnded, setPreviewEnded] = useState(false);

  useEffect(() => {
    document.cookie = `${previewCookie}=1; Path=/; SameSite=Lax`;

    const clearCookie = () => clearPreviewCookie();
    window.addEventListener("beforeunload", clearCookie);
    return () => {
      window.removeEventListener("beforeunload", clearCookie);
      clearPreviewCookie();
    };
  }, []);

  const selectedScreen =
    screens.find((screen) => screen.path === selectedPath) ?? screens[3];
  const groups = [...new Set(screens.map((screen) => screen.group))];
  const phonePreview =
    selectedScreen.group === "Resident" || selectedScreen.group === "Responder";

  return (
    <main className="flex h-dvh flex-col bg-white text-slate-900">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <h1 className="mr-auto text-sm font-bold">Preview mode</h1>
        <span className="hidden text-xs text-slate-500 sm:inline">
          Development UI preview · login-free
        </span>
        <button
          type="button"
          onClick={() => {
            clearPreviewCookie();
            setPreviewEnded(true);
            window.dispatchEvent(new Event("bglrr-preview-change"));
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50"
        >
          Exit preview
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 p-3">
          <nav aria-label="Preview screens" className="space-y-5">
            {groups.map((group) => (
              <section key={group}>
                <h2 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {group}
                </h2>
                <ul className="space-y-1">
                  {screens
                    .filter((screen) => screen.group === group)
                    .map((screen) => (
                      <li key={screen.path}>
                        <button
                          type="button"
                          aria-pressed={selectedPath === screen.path}
                          onClick={() => setSelectedPath(screen.path)}
                          className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                            selectedPath === screen.path
                              ? "bg-blue-100 font-semibold text-blue-900"
                              : "text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {screen.label}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </nav>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
            {selectedScreen.group} / {selectedScreen.label} —{" "}
            {selectedScreen.path.split("?")[0]}
          </p>

          {!previewEnded ? (
            <div className="min-h-0 flex-1 overflow-auto bg-slate-200 p-4">
              {phonePreview ? (
                <div
                  className="mx-auto overflow-hidden rounded-[24px] border border-slate-300 bg-white shadow-[0_16px_40px_rgba(15,23,42,0.18)]"
                  style={{
                    height: "min(844px, calc(100dvh - 118px))",
                    aspectRatio: "9 / 19.5",
                    width: "auto",
                    maxWidth: "100%",
                  }}
                >
                  <iframe
                    key={selectedPath}
                    title={`${selectedScreen.group} ${selectedScreen.label} preview`}
                    src={selectedPath}
                    className="h-full w-full border-0 bg-white"
                  />
                </div>
              ) : (
                <iframe
                  key={selectedPath}
                  title={`${selectedScreen.group} ${selectedScreen.label} preview`}
                  src={selectedPath}
                  className="h-full w-full border border-slate-300 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12)]"
                />
              )}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-slate-600">
                Preview ended. Reload this page to start preview mode again.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
