import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";

const ALLOWED_TYPES: EmailOtpType[] = ["recovery"];

export async function GET(request: NextRequest) {
  // Use the origin the request came in on, so localhost and production both work.
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const nextParam = searchParams.get("next") ?? "/pwa/resident/reset-password";
  // Only allow paths inside this app.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//")
    ? nextParam
    : "/pwa/resident/reset-password";

  const fail = () =>
    NextResponse.redirect(new URL("/pwa/resident/forgot-password?error=link", origin));

  if (!tokenHash || !type || !ALLOWED_TYPES.includes(type)) {
    return fail();
  }

  // Session cookies go on this response, so they reach the browser with the redirect.
  const response = NextResponse.redirect(new URL(next, origin));

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    return fail();
  }

  return response;
}