"use client";

import { Suspense, useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { forgotPassword } from "@/app/actions/auth";

function ForgotPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const linkFailed = params.get("error") === "link";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");

    const result = await forgotPassword(email);
    setLoading(false);

    if (!result.success) {
      setError(result.error ?? "Something went wrong. Please try again.");
      return;
    }
    setSent(true);
  }

  return (
    <main className="fixed left-0 top-0 h-lvh w-screen overflow-hidden bg-white">
      <div className="absolute left-0 top-0 h-[62vh] w-full">
        <div className="absolute inset-0 bg-gradient-to-b from-[rgba(35,35,184,0.92)] to-white" />
      </div>

      <div className="relative flex h-full min-h-lvh items-center justify-center overflow-y-auto px-5 py-10">
        <div className="flex w-full max-w-md flex-col items-center">
          <div className="mt-12 flex items-end gap-2">
            <img
              src="/icon_bgl.png"
              alt="Barangay Greater Lagro logo"
              className="h-20 w-22 rounded-md bg-white object-contain shadow-sm"
            />
            <div className="mb-1 text-white">
              <p className="text-[13px] sm:text-[15px]">Barangay Greater Lagro</p>
              <p className="text-[27px] font-bold leading-tight sm:text-[34px]">Rapid Response</p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-14 mb-8 w-full rounded-2xl bg-white/10 p-6 backdrop-blur-[2px] sm:p-7"
          >
            <div className="mb-7 text-center">
              <h1 className="text-2xl font-bold text-blue-900">Forgot your password?</h1>
              <p className="mt-2 text-sm leading-relaxed text-gray-700">
                Enter the email on your account. We will send you a link to set a new password.
              </p>
            </div>

            {linkFailed && !error && (
              <p role="alert" className="mb-4 rounded-xl bg-red-100 p-3 text-center text-sm font-semibold text-red-700">
                That reset link is invalid or has expired. Request a new one.
              </p>
            )}

            {error && (
              <p role="alert" className="mb-4 rounded-xl bg-red-100 p-3 text-center text-sm font-semibold text-red-700">
                {error}
              </p>
            )}

            {sent ? (
              <p role="status" className="mb-4 rounded-xl bg-green-100 p-3 text-center text-sm font-semibold text-green-700">
                If an account exists for that email, a reset link is on its way. Check your spam folder too.
              </p>
            ) : (
              <>
                <label htmlFor="reset-email" className="mb-2 block text-sm font-semibold text-blue-900">
                  Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  autoComplete="email"
                  placeholder="example@gmail.com"
                  required
                  className="h-13 w-full rounded-xl border border-blue-300 bg-white/80 px-4 text-base text-blue-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-300"
                />

                <button
                  type="submit"
                  disabled={loading || !email}
                  className="mt-6 h-13 w-full cursor-pointer rounded-xl bg-[rgb(237,41,44)] px-4 py-2 text-base font-bold text-white shadow-md hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-gray-400"
                >
                  {loading ? "Sending..." : "Send reset link"}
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

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  );
}