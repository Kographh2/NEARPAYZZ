import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

const VARIANTS = {
  info: {
    className: "border-sky-500/25 bg-sky-500/10 text-sky-100",
    Icon: Info,
  },
  success: {
    className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-100",
    Icon: CheckCircle2,
  },
  warning: {
    className: "border-amber-500/25 bg-amber-500/10 text-amber-100",
    Icon: AlertTriangle,
  },
  danger: {
    className: "border-red-500/25 bg-red-500/10 text-red-100",
    Icon: XCircle,
  },
} as const;

export type AlertVariant = keyof typeof VARIANTS;

export function Alert({
  variant = "info",
  title,
  children,
  className = "",
}: {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { className: variantClass, Icon } = VARIANTS[variant];
  return (
    <div
      role={variant === "danger" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-md border px-4 py-3 text-sm ${variantClass} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>
      </div>
    </div>
  );
}
