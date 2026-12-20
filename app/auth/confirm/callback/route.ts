import { NextRequest, NextResponse } from "next/server";

import { createCustomerServerClient } from "../../../lib/supabase/customer-server";

function getSafeNextPath(value: string | null) {
  if (!value) return "/ucet";

  if (!value.startsWith("/") || value.startsWith("//")) {
    return "/ucet";
  }

  return value;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = getSafeNextPath(
    request.nextUrl.searchParams.get("next")
  );

  if (!code) {
    return NextResponse.redirect(
      new URL("/prihlaseni?error=recovery", request.url)
    );
  }

  try {
    const supabase = await createCustomerServerClient();

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("AUTH CALLBACK ERROR:", error);

      return NextResponse.redirect(
        new URL("/prihlaseni?error=recovery", request.url)
      );
    }

    return NextResponse.redirect(new URL(nextPath, request.url));
  } catch (error) {
    console.error("AUTH CALLBACK EXCEPTION:", error);

    return NextResponse.redirect(
      new URL("/prihlaseni?error=recovery", request.url)
    );
  }
}