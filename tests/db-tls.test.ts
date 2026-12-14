import { describe, expect, it } from "vitest";
import {
  isSupabasePooler,
  isTlsVerificationError,
} from "../src/server/db/tls";

describe("Supabase TLS fallback helpers", () => {
  it("detects Supabase pooler and direct hosts", () => {
    expect(
      isSupabasePooler(
        "postgresql://postgres:password@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
      ),
    ).toBe(true);
    expect(
      isSupabasePooler(
        "postgresql://postgres:password@db.example.supabase.co:5432/postgres",
      ),
    ).toBe(true);
    expect(isSupabasePooler("postgresql://postgres:password@localhost:5432/postgres")).toBe(
      false,
    );
  });

  it("detects TLS verification failures but not other errors", () => {
    expect(
      isTlsVerificationError(
        Object.assign(new Error("self-signed certificate in certificate chain"), {
          code: "SELF_SIGNED_CERT_IN_CHAIN",
        }),
      ),
    ).toBe(true);
    expect(isTlsVerificationError(new Error("connection refused"))).toBe(false);
  });
});