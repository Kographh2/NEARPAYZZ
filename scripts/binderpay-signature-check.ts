import { randomUUID } from "node:crypto";
import path from "node:path";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(process.cwd(), file));
  } catch {
    // Optional file; the shell environment may provide the values instead.
  }
}

const SIGNATURE_CODES = new Set(["4014700", "4015100", "4017700"]);

async function main() {
  const { config, requireBinderPayConfig } = await import("../src/server/config");
  const { fingerprintPrivateKey, queryQris } = await import(
    "../src/server/providers/binderpay"
  );
  const { ProviderError } = await import("../src/server/provider-error");

  console.log("BinderPay signature check (read-only)");
  console.log("=====================================");
  console.log(`Mode        : ${config.binderpay.mode}`);
  console.log(`Base URL    : ${config.binderpay.baseUrl || "(kosong)"}`);
  console.log(
    `Partner ID  : ${
      config.binderpay.partnerId
        ? `${config.binderpay.partnerId.slice(0, 2)}****${config.binderpay.partnerId.slice(-2)}`
        : "(kosong)"
    }`,
  );
  console.log(
    `Request key fingerprint: ${
      config.binderpay.privateKeyPem
        ? fingerprintPrivateKey(config.binderpay.privateKeyPem)
        : "-"
    }`,
  );
  console.log("");

  if (config.binderpay.mode !== "live" || !config.binderpay.readyForLive) {
    console.error("Konfigurasi BinderPay live belum siap.");
    for (const reason of config.binderpay.reasons) console.error(`- ${reason}`);
    process.exitCode = 1;
    return;
  }

  try {
    requireBinderPayConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  let reference = "";
  try {
    reference = `NP-CHECK-${Date.now()}`;
    const result = await queryQris({
      partnerReferenceNo: reference,
      contractId: randomUUID(),
      externalId: `NPCHK-${randomUUID()}`,
    });
    console.log("Signature DITERIMA oleh BinderPay.");
    console.log(
      `Query dummy tidak menemukan transaksi (status: ${result.providerStatusCode ?? "unknown"}), tetapi signature lolos verifikasi.`,
    );
  } catch (error) {
    if (error instanceof ProviderError) {
      if (error.providerCode && SIGNATURE_CODES.has(error.providerCode)) {
        console.error("Signature DITOLAK oleh BinderPay.");
        console.error(`Provider code: ${error.providerCode}`);
        console.error(`Message: ${error.message}`);
        console.error("");
        console.error("Perbaikan:");
        console.error(
          "1. Jalankan `npm run binderpay:public-key`, lalu upload public key yang tercetak ke dashboard BinderPay untuk partner/project production ini.",
        );
        console.error(
          "2. Pastikan fingerprint di dashboard sama dengan fingerprint di atas.",
        );
        console.error(
          "3. Pastikan base URL production dan partner ID tidak tertukar dengan sandbox.",
        );
        console.error(
          "4. Jika sudah sama, minta BinderPay memeriksa IP allowlist dan status key/project.",
        );
        process.exitCode = 2;
        return;
      }

      console.log("Signature DITERIMA oleh BinderPay.");
      console.log(
        `Provider menolak referensi dummy (${error.providerCode ?? "tanpa kode"}) setelah signature lolos, jadi masalahnya bukan signature.`,
      );
      console.log(`Message: ${error.message}`);
      return;
    }

    throw error;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
