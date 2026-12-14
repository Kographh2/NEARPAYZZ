const TLS_VERIFICATION_CODES = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

export function isSupabasePooler(connectionString: string): boolean {
  try {
    const host = new URL(connectionString).hostname.toLowerCase();
    return (
      host === "supabase.co" ||
      host === "supabase.com" ||
      host.endsWith(".supabase.co") ||
      host.endsWith(".supabase.com")
    );
  } catch {
    return false;
  }
}

export function isTlsVerificationError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && TLS_VERIFICATION_CODES.has(code)) {
    return true;
  }
  const message = error instanceof Error ? error.message : "";
  return /self-signed certificate in (the )?(certificate )?chain|unable to verify the first certificate/i.test(
    message,
  );
}