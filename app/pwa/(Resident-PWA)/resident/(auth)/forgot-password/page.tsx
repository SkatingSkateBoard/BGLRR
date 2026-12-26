"use client";

import { Suspense, useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

const supabase = createClient();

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

    // Sent from the browser so the verifier is saved in this browser's cookies.
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/pwa/resident/reset-password`,
    });

    setLoading(false);

    if (error) {
      setError(error.message);
      return;
    }
    setSent(true);
  }

  return (
    <main className="fixed left-0 top-0 h-lvh w-screen bg-white overflow-hidden">
      <div className="absolute left-0 top-0 h-lvh w-full">
        <div className="absolute inset-0 bg-gradient-to-b from-[rgba(35,35,184,0.90)] to-white" />
        <div className="absolute inset-0 bg-transparent bg-[radial-gradient(rgba(255,255,255,0.15)_2px,transparent_1px)] [background-size:24px_24px]" />
      </div>

      <div className="relative inset-0 flex items-center justify-center">
        <div className="flex flex-col h-full place-items-center">
          <div className="flex items-end gap-2 mb-auto mt-20">
            <img
              src="/new_icon_bgl.png"
              className="flex flex-col items-center bg-white h-22 w-22 rounded-full object-cover"
              alt="BGLRR Logo"
            />
            <div className="grid-row-2 text-white">
              <p>Barangay Greater Lagro</p>
              <p className="font-bold text-[34px]">Rapid Response</p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-white/0 flex flex-col p-7 w-screen md:w-115 text-white mt-10 mb-30"
          >
            <h1 className="text-center font-bold text-[22px] mb-2">Forgot your password?</h1>
            <p className="text-center text-[14px] mb-6">
              Enter the email on your account. We will send you a link to set a new password.
            </p>

            {linkFailed && !error && (
              <p className="text-red-500 font-bold text-[14px] mb-4 bg-white/90 p-2 rounded-xl text-center shadow-sm">
                That reset link is invalid or has expired. Request a new one.
              </p>
            )}

            {error && (
              <p className="text-red-500 font-bold text-[14px] mb-4 bg-white/90 p-2 rounded-xl text-center shadow-sm">
                {error}
              </p>
            )}

            {sent ? (
              <p className="text-green-700 font-bold text-[14px] mb-4 bg-white/90 p-3 rounded-xl text-center shadow-sm">
                If an account exists for that email, a reset link is on its way. Check your spam folder too.
              </p>
            ) : (
              <>
                <label htmlFor="reset-email">Email</label>
                <input
                  id="reset-email"
                  type="email"
                  placeholder="example@gmail.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                  autoComplete="email"
                  required
                  className="text-[14px] p-2 border border-white rounded-[3vw] md:rounded-xl focus:outline-none w-full h-12 bg-white/20"
                />

                <button
                  type="submit"
                  disabled={loading || !email}
                  className="shadow-md/20 cursor-pointer mt-6 mb-3 bg-[rgb(237,41,44)] hover:bg-red-700 disabled:bg-gray-400 text-[16px] text-white font-bold py-2 px-4 rounded-[3vw] md:rounded-xl w-full h-13"
                >
                  {loading ? "Sending..." : "Send reset link"}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => router.push("/pwa/resident/login")}
              className="shadow-md/20 cursor-pointer bg-[rgb(32,32,162)] hover:bg-blue-800 text-[16px] text-white font-bold py-2 px-4 rounded-[3vw] md:rounded-xl w-full h-13"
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