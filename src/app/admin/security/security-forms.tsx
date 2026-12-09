"use client";

import { useActionState } from "react";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/alert";
import { CopyButton } from "@/components/copy-button";
import {
  beginTotpEnrollmentAction,
  confirmTotpEnrollmentAction,
  verifyTotpAction,
  type SecurityActionResult,
} from "../actions";

export function TotpEnrollmentPanel({ enrolled }: { enrolled: boolean }) {
  const [beginState, beginAction, beginPending] = useActionState<
    SecurityActionResult,
    FormData
  >(beginTotpEnrollmentAction, null);
  const [confirmState, confirmAction, confirmPending] = useActionState<
    SecurityActionResult,
    FormData
  >(confirmTotpEnrollmentAction, null);
  const [verifyState, verifyAction, verifyPending] = useActionState<
    SecurityActionResult,
    FormData
  >(verifyTotpAction, null);

  if (enrolled) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-zinc-400">
          Masukkan kode 6 digit dari aplikasi authenticator, atau recovery code sekali
          pakai, untuk membuka area Super Admin selama 15 menit.
        </p>
        <form action={verifyAction} className="space-y-3">
          <div>
            <label htmlFor="verifyCode" className="label">
              Kode TOTP / recovery code
            </label>
            <input
              id="verifyCode"
              name="code"
              type="text"
              autoComplete="one-time-code"
              required
              placeholder="123456"
              className="input max-w-xs font-mono tracking-widest"
            />
          </div>
          {verifyState?.error ? <Alert variant="danger">{verifyState.error}</Alert> : null}
          <button type="submit" disabled={verifyPending} className="btn-primary">
            {verifyPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            {verifyPending ? "Memverifikasi..." : "Verifikasi & buka admin"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!beginState?.secret ? (
        <>
          <p className="text-sm text-zinc-400">
            Area Super Admin mewajibkan TOTP. Aktifkan authenticator (Google
            Authenticator, Aegis, 1Password, dan sejenisnya) sebelum mengelola
            pembayaran, lisensi, dan penarikan.
          </p>
          <form action={beginAction}>
            <button type="submit" disabled={beginPending} className="btn-primary">
              {beginPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              {beginPending ? "Menyiapkan..." : "Mulai enrollment TOTP"}
            </button>
          </form>
          {beginState?.error ? <Alert variant="danger">{beginState.error}</Alert> : null}
        </>
      ) : (
        <div className="grid gap-5 md:grid-cols-[240px_1fr]">
          <div className="rounded-md border border-white/10 bg-white p-3">
            <img
              src={beginState.qrDataUrl}
              alt="QR TOTP enrollment"
              width={216}
              height={216}
              className="h-54 w-54"
            />
          </div>
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-zinc-400">Secret manual</p>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded border border-white/10 bg-[#0B0B0F] px-3 py-2 font-mono text-xs text-white">
                  {beginState.secret}
                </code>
                <CopyButton value={beginState.secret ?? ""} label="" />
              </div>
            </div>
            <form action={confirmAction} className="space-y-3">
              <div>
                <label htmlFor="enrollCode" className="label">
                  Kode 6 digit dari authenticator
                </label>
                <input
                  id="enrollCode"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="\d{6}"
                  maxLength={6}
                  placeholder="123456"
                  className="input max-w-xs font-mono tracking-widest"
                />
              </div>
              {confirmState?.error ? (
                <Alert variant="danger">{confirmState.error}</Alert>
              ) : null}
              <button type="submit" disabled={confirmPending} className="btn-primary">
                {confirmPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                )}
                {confirmPending ? "Mengaktifkan..." : "Aktifkan TOTP"}
              </button>
            </form>
          </div>
        </div>
      )}

      {confirmState?.recoveryCodes ? (
        <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.06] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">
            Recovery codes — simpan offline, tampil sekali
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {confirmState.recoveryCodes.map((code) => (
              <code
                key={code}
                className="rounded border border-white/10 bg-[#0B0B0F] px-2 py-1.5 text-center font-mono text-xs text-white"
              >
                {code}
              </code>
            ))}
          </div>
          <div className="mt-3">
            <CopyButton value={confirmState.recoveryCodes.join("\n")} label="Salin semua" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
