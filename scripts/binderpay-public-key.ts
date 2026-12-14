import { createHash, createPublicKey } from "node:crypto";
import path from "node:path";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(path.join(process.cwd(), file));
  } catch {
    // Optional file; the shell environment may provide the values instead.
  }
}

function fingerprint(publicKeyPem: string): string {
  const der = createPublicKey(publicKeyPem).export({
    type: "spki",
    format: "der",
  });
  return createHash("sha256").update(der).digest("hex");
}

async function main() {
  const { config } = await import("../src/server/config");

  console.log("BinderPay request public key");
  console.log("============================");
  console.log(`Mode        : ${config.binderpay.mode}`);
  console.log(`Base URL    : ${config.binderpay.baseUrl || "(kosong)"}`);
  console.log(
    `Partner ID  : ${
      config.binderpay.partnerId
        ? `${config.binderpay.partnerId.slice(0, 2)}****${config.binderpay.partnerId.slice(-2)}`
        : "(kosong)"
    }`,
  );
  console.log("");

  if (!config.binderpay.privateKeyInfo.valid || !config.binderpay.privateKeyPem) {
    console.error(
      "Private key BinderPay tidak valid/tidak ditemukan. Perbaiki BINDERPAY_PRIVATE_KEY_PEM terlebih dahulu.",
    );
    console.error(config.binderpay.privateKeyInfo.error ?? "");
    process.exitCode = 1;
    return;
  }

  let publicKeyPem: string;
  try {
    publicKeyPem = createPublicKey(config.binderpay.privateKeyPem)
      .export({ type: "spki", format: "pem" })
      .toString();
  } catch (error) {
    console.error(
      "Gagal menurunkan public key dari private key:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
    return;
  }

  console.log("Public key untuk dashboard BinderPay (bukan private key):");
  console.log("");
  console.log(publicKeyPem.trim());
  console.log("");
  console.log(`SHA-256 SPKI fingerprint: ${fingerprint(publicKeyPem)}`);
  console.log("");
  console.log("Langkah:");
  console.log("1. Buka dashboard BinderPay > project production > Public Key request.");
  console.log(
    "2. Pastikan fingerprint yang terdaftar sama dengan nilai di atas. Jika berbeda, upload public key di atas.",
  );
  console.log(
    "3. Jalankan `npm run binderpay:check` untuk memastikan BinderPay menerima signature.",
  );
  console.log("");
  console.log(
    "Jangan pernah mengunggah atau membagikan private key. Script ini hanya mencetak public key.",
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
