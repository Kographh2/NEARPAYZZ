"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult, ServerAction } from "@/lib/action-result";
import { Alert } from "@/components/alert";

export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Memproses...",
  className = "",
  buttonClassName = "btn-primary w-full",
  icon,
  hidden,
  footer,
}: {
  action: ServerAction;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
  buttonClassName?: string;
  icon?: React.ReactNode;
  hidden?: Record<string, string>;
  footer?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    action,
    null,
  );

  return (
    <form action={formAction} className={className}>
      {hidden
        ? Object.entries(hidden).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))
        : null}
      {children}
      {state?.error ? (
        <Alert variant="danger" className="mt-4">
          {state.error}
        </Alert>
      ) : null}
      {state?.message ? (
        <Alert variant={state.ok ? "success" : "warning"} className="mt-4">
          {state.message}
        </Alert>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className={`${buttonClassName} mt-4`}
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          icon ?? null
        )}
        {pending ? pendingLabel : submitLabel}
      </button>
      {footer}
    </form>
  );
}
