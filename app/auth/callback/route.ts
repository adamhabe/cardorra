
import { NextRequest, NextResponse } from "next/server";

import { createCustomerServerClient } from "../../../lib/supabase/customer-server";

export async function GET(request: NextRequest) {
  const requestUrl = request.nextUrl;
  const code = requestUrl.searchParams.get("code");
  const requestedNext = requestUrl.searchParams.get("next");

  // Povolená cílová stránka po obnově hesla.
  // Ostatní hodnoty odmítneme kvůli bezpečnosti přesměrování.
  const next =
    requestedNext === "/obnova-hesla"
      ? "/obnova-hesla"
      : "/ucet";

  const loginUrl = new URL("/prihlaseni?error=recovery", request.url);

  if (!code) {
    return NextResponse.redirect(loginUrl);
  }

  try {
    const supabase = await createCustomerServerClient();

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("AUTH CALLBACK ERROR:", error);
      return NextResponse.redirect(loginUrl);
    }

    return NextResponse.redirect(new URL(next, request.url));
  } catch (error) {
    console.error("AUTH CALLBACK EXCEPTION:", error);
    return NextResponse.redirect(loginUrl);
  }
}
