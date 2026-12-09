(process.env as Record<string, string | undefined>).NODE_ENV =
  process.env.NODE_ENV ?? "test";
process.env.BINDERPAY_MODE = "simulator";
process.env.API_KEY_PEPPER = process.env.API_KEY_PEPPER ?? "test-api-key-pepper";
process.env.APP_ENCRYPTION_KEY =
  process.env.APP_ENCRYPTION_KEY ?? "test-app-encryption-key";
process.env.TOTP_ENCRYPTION_KEY =
  process.env.TOTP_ENCRYPTION_KEY ?? "test-totp-encryption-key";
process.env.CRON_SECRET = process.env.CRON_SECRET ?? "test-cron-secret";
process.env.SUPER_ADMIN_EMAIL = "";
process.env.SUPER_ADMIN_PASSWORD = "";

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
