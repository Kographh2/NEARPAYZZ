#!/usr/bin/env node
// Read-only BinderPay production configuration diagnostic.
//
// This script NEVER calls the BinderPay API and NEVER prints key contents.
// It checks local env files and key files, validates PEM structure/key type/
// size, and reports whether the live configuration is ready.
//
// Usage:
//   node scripts/binderpay-diagnostic-production.mjs
//
// Exit codes:
//   0 = live configuration ready (warnings may still be present)
//   1 = not ready, simulator mode, or invalid configuration

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const PRODUCTION_BASE_URL = "https://api.binderpay.id";
const SANDBOX_BASE_URL = "https://api-sandbox.binderpay.id";
const OFFICIAL_CALLBACK_FINGERPRINT =
  "0bf155373586f65fd31fa50c35e9f47a159d97b997e786e9585d39d6608f7be7";
const LIVE_ALIASES = new Set(["live", "production", "prod"]);
const SIMULATOR_ALIASES = new Set([
  "simulator",
  "sandbox",
  "test",
  "dev",
  "development",
]);
const DISABLED_ALIASES = new Set(["disabled", "off", "none"]);

function parseEnvFile(file) {
  const env = {};
  let lines;
  try {
    lines = fs.readFileSync(path.join(root, file), "utf8").split(/\r?\n/);
  } catch {
    return env;
  }

  let current = null;
  let inPem = false;

  for (const raw of lines) {
    const line = raw.replace(/\r$/, "");
    if (inPem) {
      env[current] += `\n${line}`;
      if (line.includes("-----END")) inPem = false;
      continue;
    }

    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (match) {
      current = match[1];
      env[current] = match[2];
      if (
        env[current].includes("-----BEGIN") &&
        !env[current].includes("-----END")
      ) {
        inPem = true;
      }
      continue;
    }

    if (/^\s*#/.test(line) || line.trim() === "") {
      current = null;
      inPem = false;
      continue;
    }
    current = null;
  }

  for (const key of Object.keys(env)) {
    env[key] = env[key].trim().replace(/\\n/g, "\n");
  }
  return env;
}

function loadEnv() {
  const env = {};
  // Next.js precedence for production: .env.production.local > .env.local >
  // .env.production > .env. Later files win.
  for (const file of [
    ".env",
    ".env.production",
    ".env.local",
    ".env.production.local",
  ]) {
    Object.assign(env, parseEnvFile(file));
  }
  // Runtime/deployment variables win over local files.
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("BINDERPAY_")) env[key] = process.env[key];
  }
  return env;
}

function readPemFile(filePath) {
  if (filePath.includes("-----BEGIN") && filePath.includes("-----END")) {
    return {
      pem: "",
      error: "Nilai KEY_PATH berisi isi PEM, bukan path file. Gunakan variabel *_PEM atau isi path file yang benar.",
    };
  }

  let raw;
  try {
    raw = fs.readFileSync(path.resolve(root, filePath), "utf8");
  } catch {
    return { pem: "", error: `Path tidak ditemukan: ${filePath}` };
  }
  const pem = raw.trim();
  if (pem.includes("-----BEGIN") && pem.includes("-----END")) {
    return { pem };
  }
  return { pem: "", error: `Bukan blok PEM: ${filePath}` };
}

function loadPem(
  env,
  inlineName,
  pathName,
  preferredDefault,
  fallbackDefault,
) {
  const inline = String(env[inlineName] ?? "")
    .replace(/\\n/g, "\n")
    .trim();
  if (inline) {
    if (inline.includes("-----BEGIN") && inline.includes("-----END")) {
      return { pem: inline, source: "env" };
    }
    return { pem: "", source: "env", error: `${inlineName} bukan blok PEM.` };
  }

  const configuredPath = (env[pathName] ?? "").trim();
  if (configuredPath) {
    if (configuredPath.includes("-----BEGIN") && configuredPath.includes("-----END")) {
      return {
        pem: "",
        source: "path",
        error: "Nilai KEY_PATH berisi isi PEM, bukan path file. Gunakan variabel *_PEM atau isi path file yang benar.",
      };
    }
    const loaded = readPemFile(configuredPath);
    return loaded.pem
      ? { pem: loaded.pem, source: "path", path: configuredPath }
      : {
          pem: "",
          source: "path",
          path: configuredPath,
          error: loaded.error,
        };
  }

  const primary = readPemFile(preferredDefault);
  if (primary.pem) {
    return { pem: primary.pem, source: "default", path: preferredDefault };
  }
  if (fallbackDefault) {
    const fallback = readPemFile(fallbackDefault);
    if (fallback.pem) {
      return {
        pem: fallback.pem,
        source: "default",
        path: fallbackDefault,
        fallback: true,
      };
    }
  }
  return {
    pem: "",
    source: "none",
    error: `Kunci tidak ditemukan (default: ${preferredDefault}).`,
  };
}

function inspectKey(pem, kind, loaded) {
  const base = {
    present: loaded.source !== "none" || Boolean(loaded.error),
    valid: false,
    type: null,
    bits: null,
    source: loaded.source,
    path: loaded.path,
  };

  if (!pem) {
    return {
      ...base,
      error:
        loaded.error ??
        (loaded.source === "none"
          ? "Kunci tidak ditemukan."
          : "Kunci kosong."),
    };
  }

  try {
    const key =
      kind === "private" ? crypto.createPrivateKey(pem) : crypto.createPublicKey(pem);
    return {
      ...base,
      valid: true,
      type: key.asymmetricKeyType,
      bits: key.asymmetricKeyDetails?.modulusLength ?? null,
    };
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : "PEM tidak valid.",
    };
  }
}

function publicFingerprint(pem) {
  try {
    const key = crypto.createPublicKey(pem);
    return crypto
      .createHash("sha256")
      .update(key.export({ type: "spki", format: "der" }))
      .digest("hex");
  } catch {
    return null;
  }
}

function normalizeMode(raw, isProd) {
  const value = raw.trim().toLowerCase();
  if (LIVE_ALIASES.has(value)) return { mode: "live", recognized: true, empty: false };
  if (SIMULATOR_ALIASES.has(value))
    return { mode: "simulator", recognized: true, empty: false };
  if (DISABLED_ALIASES.has(value))
    return { mode: "disabled", recognized: true, empty: false };
  if (value === "")
    return {
      mode: isProd ? "disabled" : "simulator",
      recognized: true,
      empty: true,
    };
  return { mode: "disabled", recognized: false, empty: false };
}

function printKey(label, key) {
  console.log(`  ${label}:`);
  console.log(`    present: ${key.present}`);
  console.log(`    valid: ${key.valid}`);
  console.log(`    type: ${key.type ?? "-"}`);
  console.log(`    bits: ${key.bits ?? "-"}`);
  console.log(`    source: ${key.source}`);
  if (key.path) console.log(`    path: ${key.path}`);
  if (key.error) console.log(`    error: ${key.error}`);
}

function main() {
  const env = loadEnv();
  const modeRaw = (env.BINDERPAY_MODE ?? "").trim();
  const { mode, recognized, empty } = normalizeMode(modeRaw, true);

  const baseUrl = (
    env.BINDERPAY_BASE_URL?.trim() ||
    (mode === "simulator" ? SANDBOX_BASE_URL : "")
  ).replace(/\/$/, "");
  const partnerId = (env.BINDERPAY_PARTNER_ID ?? "").trim();
  const channelId = (env.BINDERPAY_CHANNEL_ID ?? "").trim() || "QRIS";

  const privateLoaded = loadPem(
    env,
    "BINDERPAY_PRIVATE_KEY_PEM",
    "BINDERPAY_PRIVATE_KEY_PATH",
    "private_key.pem",
  );
  const publicLoaded = loadPem(
    env,
    "BINDERPAY_PUBLIC_KEY_PEM",
    "BINDERPAY_PUBLIC_KEY_PATH",
    "binderpay-public.pem",
    "public_key.pem",
  );

  const privateKey = inspectKey(privateLoaded.pem, "private", privateLoaded);
  const publicKey = inspectKey(publicLoaded.pem, "public", publicLoaded);

  const reasons = [];
  const warnings = [];

  if (!recognized) {
    reasons.push(
      `BINDERPAY_MODE "${modeRaw || "(kosong)"}" tidak dikenali.`,
    );
  } else if (empty) {
    reasons.push("BINDERPAY_MODE kosong; production default nonaktif.");
  }

  if (mode === "disabled") {
    reasons.push("BinderPay nonaktif untuk environment ini.");
  }

  if (mode === "live") {
    if (!partnerId) reasons.push("BINDERPAY_PARTNER_ID kosong.");
    if (!privateKey.valid) {
      reasons.push(
        privateKey.error ??
          "Kunci private tidak tersedia atau tidak valid.",
      );
    }
    if (!publicKey.valid) {
      reasons.push(
        publicKey.error ??
          "Kunci public callback tidak tersedia atau tidak valid.",
      );
    }
    if (privateKey.valid && privateKey.type !== "rsa") {
      reasons.push("Kunci private harus RSA.");
    }
    if (privateKey.valid && privateKey.bits != null && privateKey.bits < 2048) {
      reasons.push("Kunci private harus 2048-bit atau lebih.");
    }
    if (publicKey.valid && publicKey.type !== "rsa") {
      reasons.push("Kunci public callback harus RSA.");
    }
    if (!channelId) reasons.push("BINDERPAY_CHANNEL_ID kosong.");
    if (baseUrl !== PRODUCTION_BASE_URL) {
      reasons.push(
        `Mode live tetapi BINDERPAY_BASE_URL bukan ${PRODUCTION_BASE_URL}.`,
      );
    }

    const privateFingerprint = privateKey.valid
      ? publicFingerprint(privateLoaded.pem)
      : null;
    const publicFingerprintValue = publicKey.valid
      ? publicFingerprint(publicLoaded.pem)
      : null;
    if (
      privateFingerprint &&
      publicFingerprintValue &&
      privateFingerprint === publicFingerprintValue
    ) {
      reasons.push(
        "Kunci public callback identik dengan pasangan private key; ini bukan public key BinderPay.",
      );
    }
    if (
      publicKey.valid &&
      publicFingerprintValue !== OFFICIAL_CALLBACK_FINGERPRINT
    ) {
      warnings.push(
        "Kunci public callback bukan fingerprint resmi BinderPay yang tercatat di docs (0bf15537...); verifikasi manual.",
      );
    }

    if (publicLoaded.fallback) {
      warnings.push(
        `Kunci public callback diambil dari fallback ${publicLoaded.path}; gunakan binderpay-public.pem.`,
      );
    }
    if (publicLoaded.path === "public_key.pem" && publicKey.valid) {
      const official = readPemFile("binderpay-public.pem").pem;
      const officialFingerprint = official
        ? publicFingerprint(official)
        : null;
      if (officialFingerprint && officialFingerprint !== publicFingerprintValue) {
        warnings.push(
          "BINDERPAY_PUBLIC_KEY_PATH menunjuk public_key.pem, tetapi binderpay-public.pem berbeda; gunakan file resmi.",
        );
      }
    }
    if (publicKey.valid && publicKey.bits != null && publicKey.bits < 2048) {
      warnings.push(
        `Kunci public callback ${publicKey.bits}-bit; non-standar, tetapi dicocokkan dengan unduhan resmi BinderPay.`,
      );
    }

    console.log("");
    console.log("Cek di dashboard BinderPay:");
    console.log(
      `  1. Public key request yang harus terdaftar untuk partner ${partnerId} punya fingerprint ${privateFingerprint}. Jika dashboard menampilkan fingerprint lain, upload/ganti kunci tersebut.`,
    );
    console.log(
      `  2. Fingerprint callback public key resmi: ${OFFICIAL_CALLBACK_FINGERPRINT}; terpasang: ${publicFingerprintValue ?? "-"}.`,
    );
    console.log(
      "  3. Pastikan base URL production dan partner ID sama; jangan campur kunci sandbox/production.",
    );
    console.log(
      "  4. Jika Vercel memakai *_PATH, hapus dan pakai *_PEM lengkap. Explicit PATH menang; PATH lama bisa memakai kunci salah.",
    );
    console.log(
      "  5. Setelah deploy, cek log `[binderpay] snap request rejected`: bandingkan privateKeyFingerprint dengan dashboard.",
    );
  }

  if (mode === "simulator" && baseUrl === PRODUCTION_BASE_URL) {
    warnings.push(
      "Mode simulator tidak melakukan request provider; base URL production hanya untuk referensi.",
    );
  }

  const readyForLive = mode === "live" && reasons.length === 0;

  console.log("BinderPay production diagnostic (read-only)");
  console.log("===========================================");
  console.log(`Mode env        : ${modeRaw || "(kosong)"}`);
  console.log(`Mode efektif    : ${mode}`);
  console.log(`Environment     : ${mode === "live" ? "Production" : mode === "simulator" ? "Simulator/local" : "Nonaktif"}`);
  console.log(`Base URL        : ${baseUrl || "(kosong)"}`);
  console.log(`Channel         : ${channelId || "(kosong)"}`);
  console.log(`Partner ID      : ${partnerId || "(kosong)"}`);
  console.log("");
  console.log("Variabel yang dipakai:");
  for (const name of [
    "BINDERPAY_MODE",
    "BINDERPAY_BASE_URL",
    "BINDERPAY_PARTNER_ID",
    "BINDERPAY_CHANNEL_ID",
    "BINDERPAY_PRIVATE_KEY_PEM",
    "BINDERPAY_PRIVATE_KEY_PATH",
    "BINDERPAY_PUBLIC_KEY_PEM",
    "BINDERPAY_PUBLIC_KEY_PATH",
  ]) {
    console.log(`  ${name}: ${env[name] ? "diset" : "tidak diset"}`);
  }
  console.log("");
  printKey("Private key (signing)", privateKey);
  console.log("");
  printKey("Public key (callback)", publicKey);
  console.log("");

  if (privateKey.valid) {
    try {
      const derived = crypto.createPublicKey(
        crypto.createPrivateKey(privateLoaded.pem),
      );
      const derivedDer = derived.export({ type: "spki", format: "der" });
      console.log(
        `Private derived public fingerprint: ${crypto
          .createHash("sha256")
          .update(derivedDer)
          .digest("hex")}`,
      );
    } catch {
      console.log("Private derived public fingerprint: unavailable");
    }
  }
  if (privateKey.valid && publicKey.valid) {
    const privateFingerprint = publicFingerprint(privateLoaded.pem);
    const publicFingerprintValue = publicFingerprint(publicLoaded.pem);
    console.log(
      `Private/public pair match: ${
        privateFingerprint === publicFingerprintValue ? "yes" : "no"
      } (expected: no for callback key)`,
    );
  }
  console.log("");

  console.log("Readiness:");
  if (reasons.length > 0) {
    for (const reason of reasons) console.log(`  - ${reason}`);
  }
  if (warnings.length > 0) {
    for (const warning of warnings) console.log(`  ! ${warning}`);
  }
  console.log("");
  console.log(
    readyForLive
      ? "RESULT: LIVE READY"
      : mode === "simulator"
        ? "RESULT: SIMULATOR (bukan produksi)"
        : "RESULT: NOT READY",
  );
  console.log("");
  console.log("No API request was sent. This is a configuration-only check.");
  console.log(
    "Production API/provider verification requires separate approval and must not create a transaction.",
  );
  console.log(
    "Catatan: ini cek env/file yang dipakai proses ini. Vercel punya env terpisah; pastikan *_PEM lengkap di Vercel dan *_PATH tidak menunjuk kunci lama.",
  );

  process.exitCode = readyForLive ? 0 : 1;
}

main();