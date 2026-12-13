import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

const originalEnv = { ...process.env };

function request(url: string, host: string): NextRequest {
  return new NextRequest(url, { headers: { "x-forwarded-host": host } });
}

function expectAllowed(response: Response): void {
  expect(response.status).toBe(200);
  expect(response.headers.get("location")).toBeNull();
}

describe("middleware domain separation", () => {
  beforeEach(() => {
    process.env.VERCEL_ENV = "production";
    process.env.NEXT_PUBLIC_APP_URL = "https://www.nearpay.biz.id";
    process.env.NEXT_PUBLIC_API_URL = "https://api.nearpay.biz.id";
  });

  afterAll(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("mengizinkan endpoint API dan webhook di domain API", () => {
    for (const path of [
      "/v1/qris/create",
      "/v1.0/qr/qr-mpm-notify",
      "/v1/webhooks/telegram",
      "/v1/webhooks/binderpay/qris",
      "/api/cron/tick",
    ]) {
      expectAllowed(middleware(request(`https://api.nearpay.biz.id${path}`, "api.nearpay.biz.id")));
    }
  });

  it("menolak halaman web di domain API", () => {
    for (const path of ["/", "/docs", "/dashboard", "/login"]) {
      expect(middleware(request(`https://api.nearpay.biz.id${path}`, "api.nearpay.biz.id")).status).toBe(404);
    }
  });

  it("menolak host yang tidak dikonfigurasi di production", () => {
    expect(middleware(request("https://evil.example.com/docs", "evil.example.com")).status).toBe(404);
  });

  it("redirect /v1 di domain utama ke domain API", () => {
    const response = middleware(
      request("https://www.nearpay.biz.id/v1/qris/create?x=1", "www.nearpay.biz.id"),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://api.nearpay.biz.id/v1/qris/create?x=1");
  });

  it("redirect callback /v1.0 di domain utama ke domain API", () => {
    const response = middleware(
      request(
        "https://www.nearpay.biz.id/v1.0/qr/qr-mpm-notify",
        "www.nearpay.biz.id",
      ),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://api.nearpay.biz.id/v1.0/qr/qr-mpm-notify",
    );
  });

  it("memungkinkan API internal web di domain utama dan menolaknya di domain API", () => {
    expectAllowed(
      middleware(request("https://www.nearpay.biz.id/api/license/me", "www.nearpay.biz.id")),
    );
    expect(
      middleware(request("https://api.nearpay.biz.id/api/license/me", "api.nearpay.biz.id")).status,
    ).toBe(404);
  });

  it("memungkinkan cron di domain utama dan API", () => {
    expectAllowed(
      middleware(request("https://www.nearpay.biz.id/api/cron/tick", "www.nearpay.biz.id")),
    );
    expectAllowed(
      middleware(request("https://api.nearpay.biz.id/api/cron/tick", "api.nearpay.biz.id")),
    );
  });

  it("menyediakan halaman web di domain utama dan apex", () => {
    expectAllowed(middleware(request("https://www.nearpay.biz.id/docs", "www.nearpay.biz.id")));
    expectAllowed(middleware(request("https://nearpay.biz.id/docs", "nearpay.biz.id")));
  });

  it("melewati statik dan lingkungan non-production", () => {
    expectAllowed(
      middleware(request("https://api.nearpay.biz.id/_next/static/chunk.css", "api.nearpay.biz.id")),
    );

    process.env.VERCEL_ENV = "preview";
    expectAllowed(middleware(request("https://evil.example.com/docs", "evil.example.com")));
  });

  it("memakai fallback API domain saat env API belum diisi", () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    const response = middleware(
      request("https://www.nearpay.biz.id/v1/qris/create", "www.nearpay.biz.id"),
    );
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(
      "https://api.nearpay.biz.id/v1/qris/create",
    );
  });

  it("fail open dan memberi warning bila domain API sama dengan utama", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.NEXT_PUBLIC_API_URL = "https://www.nearpay.biz.id";

    expectAllowed(middleware(request("https://www.nearpay.biz.id/docs", "www.nearpay.biz.id")));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("fail open bila URL utama/API bukan HTTPS di production", async () => {
    vi.resetModules();
    const { middleware: freshMiddleware } = await import("@/middleware");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.NEXT_PUBLIC_APP_URL = "http://www.nearpay.biz.id";
    process.env.NEXT_PUBLIC_API_URL = "http://api.nearpay.biz.id";

    expectAllowed(freshMiddleware(request("https://www.nearpay.biz.id/docs", "www.nearpay.biz.id")));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});