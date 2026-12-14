"use client";

import { useActionState } from "react";
import { KeyRound, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/alert";
import { CopyButton } from "@/components/copy-button";
import type { SecretActionResult } from "@/lib/action-result";
import {
  createApiKeyAction,
  rotateWebhookSecretAction,
  saveWebhookAction,
} from "./actions";

function SecretBox({ secret }: { secret: string }) {
  return (
    <div className="mt-4 rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-200">
        Tampil sekali — salin sekarang
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded border border-white/10 bg-[#0B0B0F] px-3 py-2 font-mono text-xs text-white">
          {secret}
        </code>
        <CopyButton value={secret} label="Salin" />
      </div>
    </div>
  );
}

export function ApiKeyCreateForm() {
  const [state, formAction, pending] = useActionState<SecretActionResult, FormData>(
    createApiKeyAction,
    null,
  );

  return (
    <form action={formAction}>
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
        <div>
          <label htmlFor="keyName" className="label">
            Nama key
          </label>
          <input
            id="keyName"
            name="name"
            type="text"
            maxLength={60}
            placeholder="Backend produksi"
            className="input"
          />
        </div>
        <div>
          <label htmlFor="environment" className="label">
            Environment
          </label>
          <select id="environment" name="environment" className="input">
            <option value="test">Test</option>
            <option value="live">Live</option>
          </select>
        </div>
        <div className="flex items-end">
          <button type="submit" disabled={pending} className="btn-primary w-full sm:w-auto">
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            {pending ? "Membuat..." : "Buat API key"}
          </button>
        </div>
      </div>
      {state?.error ? (
        <Alert variant="danger" className="mt-4">
          {state.error}
        </Alert>
      ) : null}
      {state?.secret ? <SecretBox secret={state.secret} /> : null}
      {state?.message && !state.secret ? (
        <Alert variant="success" className="mt-4">
          {state.message}
        </Alert>
      ) : null}
    </form>
  );
}

export function WebhookForm({
  configured,
  url,
  events,
  enabled,
  eventTypes,
}: {
  configured: boolean;
  url: string | null;
  events: string[];
  enabled: boolean;
  eventTypes: readonly string[];
}) {
  const [state, formAction, pending] = useActionState<SecretActionResult, FormData>(
    saveWebhookAction,
    null,
  );

  return (
    <form action={formAction}>
      <div className="space-y-4">
        <div>
          <label htmlFor="webhookUrl" className="label">
            Endpoint URL
          </label>
          <input
            id="webhookUrl"
            name="url"
            type="url"
            required
            defaultValue={url ?? ""}
            placeholder="https://domain-kamu.com/webhooks/nearpay"
            className="input font-mono text-xs"
          />
          <p className="mt-1 text-[11px] text-zinc-600">
            Wajib HTTPS. Localhost hanya diizinkan pada development.
          </p>
        </div>

        <fieldset>
          <legend className="label">Event yang dikirim</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {eventTypes.map((event) => (
              <label
                key={event}
                className="flex items-center gap-2 rounded-md border border-white/10 bg-[#0B0B0F] px-3 py-2 text-xs text-zinc-300"
              >
                <input
                  type="checkbox"
                  name="events"
                  value={event}
                  defaultChecked={events.includes(event) || !configured}
                  className="h-3.5 w-3.5 accent-[#6C3BFF]"
                />
                {event}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={enabled || !configured}
            className="h-4 w-4 accent-[#6C3BFF]"
          />
          Aktifkan pengiriman webhook
        </label>
      </div>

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
      {state?.secret ? <SecretBox secret={state.secret} /> : null}

      <button type="submit" disabled={pending} className="btn-primary mt-4">
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        )}
        {pending ? "Menyimpan..." : configured ? "Simpan perubahan" : "Aktifkan webhook"}
      </button>
    </form>
  );
}

export function RotateWebhookForm() {
  const [state, formAction, pending] = useActionState<SecretActionResult, FormData>(
    rotateWebhookSecretAction,
    null,
  );

  return (
    <form action={formAction}>
      {state?.error ? (
        <Alert variant="danger" className="mt-3">
          {state.error}
        </Alert>
      ) : null}
      {state?.message ? (
        <Alert variant={state.ok ? "success" : "warning"} className="mt-3">
          {state.message}
        </Alert>
      ) : null}
      {state?.secret ? <SecretBox secret={state.secret} /> : null}
      <button type="submit" disabled={pending} className="btn-secondary btn-sm mt-3">
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {pending ? "Merotasi..." : "Rotasi signing secret"}
      </button>
    </form>
  );
}
