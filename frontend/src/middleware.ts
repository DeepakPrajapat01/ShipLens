import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_ROUTES = ["/login", "/register"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip Next.js internal static assets and api paths
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/static") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get("cg_access_token")?.value;
  const refreshToken = request.cookies.get("cg_refresh_token")?.value;
  const hasTokens = !!(accessToken || refreshToken);

  const isPublicRoute = PUBLIC_ROUTES.some((route) => pathname.startsWith(route));

  // If user is already authenticated and visits /login or /register, redirect to dashboard
  if (isPublicRoute && hasTokens) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // If user is unauthenticated and visits a protected route, redirect to /login
  if (!isPublicRoute && !hasTokens) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    if (pathname !== "/") {
      url.searchParams.set("from", pathname);
    }
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/onboarding/:path*",
    "/repositories/:path*",
    "/pull-requests/:path*",
    "/risk-analysis/:path*",
    "/dependency-graph/:path*",
    "/test-intelligence/:path*",
    "/notifications/:path*",
    "/settings/:path*",
    "/login",
    "/register",
  ],
};

