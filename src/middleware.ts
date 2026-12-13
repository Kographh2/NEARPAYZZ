import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/constants";

const AUTH_PATHS = ["/login", "/register", "/forgot-password", "/reset-password"];
const PROTECTED_PREFIXES = ["/dashboard", "/admin", "/checkout", "/price", "/support"];
const API_CRON_PATH = "/api/cron/tick";

function normalizeHost(value: string | null): string {
  if (!value) return "";
  let host = value.split(",")[0].trim().toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) {
    const closing = host.indexOf("]");
    if (closing !== -1) host = host.slice(0, closing + 1);
  } else {
    host = host.replace(/:\d+$/, "");
  }
  return host;
}

function isLocalHost(host: string): boolean {
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]"
  );
}

function isProductionEnvironment(): boolean {
  const vercelEnv = process.env.VERCEL_ENV;
  return vercelEnv ? vercelEnv === "production" : process.env.NODE_ENV === "production";
}

let domainPolicyWarned = false;

function warnDomainPolicy(reason: string): void {
  if (domainPolicyWarned) return;
  domainPolicyWarned = true;
  console.warn(
    `[middleware] Domain routing not enforced: ${reason}. Set NEXT_PUBLIC_APP_URL and NEXT_PUBLIC_API_URL explicitly for production.`,
  );
}

function parseUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function deriveApiUrl(mainUrl: URL): URL | null {
  if (mainUrl.port) return null;
  const host = mainUrl.hostname.replace(/^www\./, "");
  if (!host) return null;
  try {
    return new URL(`${mainUrl.protocol}//api.${host}`);
  } catch {
    return null;
  }
}

function getDomains(): { mainHosts: Set<string>; apiUrl: URL } | null {
  const mainUrl = parseUrl(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  if (!mainUrl) {
    warnDomainPolicy("NEXT_PUBLIC_APP_URL tidak valid atau kosong");
    return null;
  }

  const configuredApiUrl = parseUrl(process.env.NEXT_PUBLIC_API_URL);
  const apiUrl = configuredApiUrl ?? deriveApiUrl(mainUrl);
  if (!apiUrl) {
    warnDomainPolicy("URL API tidak valid atau tidak bisa diturunkan");
    return null;
  }

  if (
    isProductionEnvironment() &&
    (mainUrl.protocol !== "https:" || apiUrl.protocol !== "https:")
  ) {
    warnDomainPolicy("URL utama/API harus HTTPS di production");
    return null;
  }

  const mainHost = mainUrl.hostname.toLowerCase();
  const mainHosts = new Set([mainHost]);
  if (mainHost.startsWith("www.")) mainHosts.add(mainHost.slice(4));
  else mainHosts.add(`www.${mainHost}`);

  if (mainHosts.has(apiUrl.hostname.toLowerCase())) {
    warnDomainPolicy("domain API sama dengan domain utama");
    return null;
  }
  return { mainHosts, apiUrl };
}

function isApiPath(pathname: string): boolean {
  return (
    pathname === "/v1" ||
    pathname.startsWith("/v1/") ||
    pathname === "/v1.0" ||
    pathname.startsWith("/v1.0/")
  );
}

function isStaticAsset(pathname: string): boolean {
  return pathname.startsWith("/_next/") || pathname === "/favicon.ico";
}

function notFound(): NextResponse {
  return NextResponse.json(
    { error: "NOT_FOUND", message: "Lalu lintas tidak diizinkan untuk domain ini." },
    { status: 404 },
  );
}

function buildApiUrl(apiUrl: URL, pathname: string, search: string): URL {
  const target = new URL(apiUrl.toString());
  const basePath = target.pathname.replace(/\/+$/, "");
  target.pathname = `${basePath}${pathname}`;
  target.search = search;
  return target;
}

export function middleware(request: NextRequest) {
  if (!isProductionEnvironment()) return NextResponse.next();

  const host = normalizeHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  if (!host || isLocalHost(host)) return NextResponse.next();

  const domains = getDomains();
  // Tanpa konfigurasi domain, jangan buat aplikasi mati; domain diatur di
  // Vercel/env production. Fail-open ini mencegah error 500 saat env belum lengkap.
  if (!domains) return NextResponse.next();

  const { mainHosts, apiUrl } = domains;
  const { pathname, search } = request.nextUrl;

  if (isStaticAsset(pathname)) return NextResponse.next();

  if (mainHosts.has(host)) {
    if (isApiPath(pathname)) {
      const target = buildApiUrl(apiUrl, pathname, search);
      if (target.origin === request.nextUrl.origin) return NextResponse.next();
      return NextResponse.redirect(target, 308);
    }
    if (pathname === API_CRON_PATH) return NextResponse.next();

    const hasSession = request.cookies.has(SESSION_COOKIE);
    if (!hasSession && PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(url);
    }

    if (hasSession && AUTH_PATHS.includes(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }

    return NextResponse.next();
  }

  if (apiUrl.hostname.toLowerCase() === host) {
    if (isApiPath(pathname) || pathname === API_CRON_PATH) return NextResponse.next();
    return notFound();
  }

  return notFound();
}

export const config = {
  matcher: ["/:path*"],
};