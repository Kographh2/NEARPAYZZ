export const PLATFORM_FEE_IDR = 100;
export const MIN_WITHDRAWAL_IDR = 50_000;
export const LICENSE_ORDER_EXPIRY_MINUTES = 30;
export const TRANSACTION_EXPIRY_MINUTES = 30;
export const MAX_TRANSACTION_AMOUNT_IDR = 100_000_000;

export const LICENSE_STATUSES = [
  "active",
  "expired",
  "suspended",
  "revoked",
] as const;
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];

export const LICENSE_ORDER_STATUSES = [
  "pending",
  "paid",
  "expired",
  "cancelled",
  "failed",
  "review",
] as const;
export type LicenseOrderStatus = (typeof LICENSE_ORDER_STATUSES)[number];

export const TRANSACTION_STATUSES = [
  "pending",
  "paid",
  "expired",
  "cancelled",
  "failed",
  "review",
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const WITHDRAWAL_STATUSES = [
  "pending",
  "completed",
  "rejected",
  "cancelled",
] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

export const LICENSE_ORDER_STATUS_LABEL: Record<LicenseOrderStatus, string> = {
  pending: "Menunggu pembayaran",
  paid: "Lunas",
  expired: "Kedaluwarsa",
  cancelled: "Dibatalkan",
  failed: "Gagal",
  review: "Perlu ditinjau",
};

export const TRANSACTION_STATUS_LABEL: Record<TransactionStatus, string> = {
  pending: "Menunggu pembayaran",
  paid: "Pembayaran berhasil",
  expired: "Kedaluwarsa",
  cancelled: "Dibatalkan",
  failed: "Gagal",
  review: "Perlu ditinjau",
};

export const LICENSE_STATUS_LABEL: Record<LicenseStatus, string> = {
  active: "Aktif",
  expired: "Kedaluwarsa",
  suspended: "Ditangguhkan",
  revoked: "Dicabut",
};

export const WITHDRAWAL_STATUS_LABEL: Record<WithdrawalStatus, string> = {
  pending: "Menunggu review",
  completed: "Selesai",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
};

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatIDR(amount: number): string {
  return idrFormatter.format(amount);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted} WIB`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(
    0,
    Math.ceil((date.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
  );
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function featureFlagLabels(flags: Record<string, unknown>): string[] {
  const labels: Record<string, string> = {
    api: "Akses API QRIS",
    webhooks: "Webhook developer",
    transactions: "Dashboard transaksi",
    support: "Dukungan prioritas",
  };
  return Object.entries(flags)
    .filter(([, value]) => Boolean(value))
    .map(([key]) => labels[key] ?? key);
}
