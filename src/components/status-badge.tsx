import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  MinusCircle,
  XCircle,
} from "lucide-react";

type Tone = "success" | "warning" | "danger" | "neutral";

const STATUS_MAP: Record<string, { label: string; tone: Tone }> = {
  active: { label: "Aktif", tone: "success" },
  paid: { label: "Lunas", tone: "success" },
  completed: { label: "Selesai", tone: "success" },
  delivered: { label: "Terkirim", tone: "success" },
  approved: { label: "Disetujui", tone: "success" },
  enabled: { label: "Aktif", tone: "success" },
  sent: { label: "Terkirim", tone: "success" },
  pending: { label: "Menunggu", tone: "warning" },
  review: { label: "Perlu review", tone: "warning" },
  suspended: { label: "Ditangguhkan", tone: "warning" },
  open: { label: "Terbuka", tone: "warning" },
  queued: { label: "Dalam antrean", tone: "neutral" },
  sending: { label: "Mengirim", tone: "warning" },
  expired: { label: "Kedaluwarsa", tone: "neutral" },
  cancelled: { label: "Dibatalkan", tone: "neutral" },
  revoked: { label: "Dicabut", tone: "danger" },
  failed: { label: "Gagal", tone: "danger" },
  rejected: { label: "Ditolak", tone: "danger" },
  terminated: { label: "Dihentikan", tone: "danger" },
  dead: { label: "Gagal permanen", tone: "danger" },
  blocked: { label: "Diblokir", tone: "danger" },
  unknown: { label: "Tidak diketahui", tone: "neutral" },
};

const TONE_STYLES: Record<
  Tone,
  { className: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-200",
    Icon: CheckCircle2,
  },
  warning: {
    className: "border-amber-500/25 bg-amber-500/10 text-amber-200",
    Icon: AlertTriangle,
  },
  danger: {
    className: "border-red-500/25 bg-red-500/10 text-red-200",
    Icon: XCircle,
  },
  neutral: {
    className: "border-white/10 bg-white/5 text-zinc-300",
    Icon: MinusCircle,
  },
};

const EXTRA_STATUS: Record<string, { label: string; tone: Tone }> = {
  delivered_failed: { label: "Gagal terkirim", tone: "danger" },
};

export function StatusBadge({
  status,
  label,
  className = "",
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const normalized = status?.toLowerCase?.() ?? "unknown";
  const mapped = STATUS_MAP[normalized] ?? EXTRA_STATUS[normalized] ?? {
    label: status,
    tone: "neutral" as Tone,
  };
  const tone = TONE_STYLES[mapped.tone];
  const Icon = normalized === "delivered_failed" ? Ban : tone.Icon;
  return (
    <span className={`badge ${tone.className} ${className}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label ?? mapped.label}
    </span>
  );
}
