"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

const supabase = createClient();

export default function ResetPasswordPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  // Guard so the one-time code is only exchanged once.
  const exchanged = useRef(false);

  // The emailed link carries a one-time code. Trade it for a session here.
  useEffect(() => {
    if (exchanged.current) return;
    exchanged.current = true;

    (async () => {
      const code = new URLSearchParams(window.location.search).get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          // Temporary: shows the real reason while we debug production. Remove the reason later.
          setError(`This reset link is invalid or has expired. (${error.message})`);
        }
        // Remove the code from the address bar.
        window.history.replaceState({}, "", window.location.pathname);
      }

      const { data: userData } = await supabase.auth.getUser();
      if (userData.user?.email) setEmail(userData.user.email);

      setChecking(false);
    })();
  }, []);

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setError("");
    setMessage("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Sign out so the user logs in with the new password.
    await supabase.auth.signOut();
    setMessage("Password updated. You can now log in with your new password.");
    setTimeout(() => {
      router.push("/pwa/resident/login");
    }, 1500);
  }

  const inputClass =
    "h-13 w-full rounded-xl border border-blue-300 bg-white/80 px-4 text-base text-blue-900 outline-none transition placeholder:text-gray-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-300";

  return (
    <main className="fixed left-0 top-0 h-lvh w-screen overflow-hidden bg-white">
      <div className="absolute left-0 top-0 h-[62vh] w-full">
        <div className="absolute inset-0 bg-gradient-to-b from-[rgba(35,35,184,0.92)] to-white" />
      </div>

      <div className="relative flex h-full min-h-lvh items-center justify-center overflow-y-auto px-5 py-10">
        <div className="flex min-h-full w-full max-w-md flex-col items-center">
          <div className="mt-12 flex items-end gap-2">
            <img
              src="/icon_bgl.png"
              alt="Barangay Greater Lagro logo"
              className="h-20 w-22 rounded-md bg-white object-contain shadow-sm"
            />
            <div className="mb-1 text-white">
              <p className="text-[13px] leading-tight sm:text-[15px]">Barangay Greater Lagro</p>
              <p className="text-[27px] font-bold leading-tight sm:text-[34px]">Rapid Response</p>
            </div>
          </div>

          <form
            onSubmit={handleReset}
            className="mt-14 mb-8 w-full rounded-2xl bg-white/10 p-6 backdrop-blur-[2px] sm:p-7"
          >
            <div className="mb-7 text-center">
              <h1 className="text-2xl font-bold text-blue-900">Reset your password</h1>
              <p className="mt-2 text-sm leading-relaxed text-gray-700">
                Enter your new password below.
              </p>
              {email && (
                <p className="mt-3 text-sm font-semibold text-blue-900">
                  Resetting password for {email}
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="mb-4 rounded-xl bg-red-100 p-3 text-center text-sm font-semibold text-red-700 shadow-sm">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="mb-4 rounded-xl bg-green-100 p-3 text-center text-sm font-semibold text-green-700 shadow-sm">
                {message}
              </p>
            )}

            {checking ? (
              <p className="text-center text-sm text-gray-700">Checking your link...</p>
            ) : (
              <>
                <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-blue-900">
                  New password
                </label>
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  required
                  className={inputClass}
                />

                <label htmlFor="confirm-password" className="mt-4 mb-2 block text-sm font-semibold text-blue-900">
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError("");
                  }}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  required
                  className={inputClass}
                />

                <label className="mt-3 flex cursor-pointer items-center gap-2 select-none text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(e) => setShowPassword(e.target.checked)}
                    className="h-4 w-4 rounded border-blue-300 accent-blue-800"
                  />
                  Show password
                </label>

                <button
                  type="submit"
                  disabled={loading || !password || !confirmPassword}
                  className="mt-6 h-13 w-full cursor-pointer rounded-xl bg-[rgb(237,41,44)] px-4 py-2 text-base font-bold text-white shadow-md hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-gray-400"
                >
                  {loading ? "Saving..." : "Update password"}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => router.push("/pwa/resident/login")}
              className="mt-3 h-12 w-full cursor-pointer rounded-xl bg-[rgb(32,32,162)] px-4 py-2 text-sm font-bold text-white shadow-md hover:bg-blue-800"
            >
              Back to login
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}