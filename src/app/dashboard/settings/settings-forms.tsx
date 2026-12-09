"use client";

import { useActionState } from "react";
import { Link2, Loader2, Send, Unlink } from "lucide-react";
import { Alert } from "@/components/alert";
import { CopyButton } from "@/components/copy-button";
import {
  createTelegramChallengeAction,
  unlinkTelegramAction,
  type TelegramChallengeResult,
} from "./actions";

export function TelegramLinkPanel({
  linked,
  username,
  linkedAt,
}: {
  linked: boolean;
  username: string | null;
  linkedAt: string | null;
}) {
  const [linkState, linkAction, linkPending] = useActionState<
    TelegramChallengeResult,
    FormData
  >(createTelegramChallengeAction, null);
  const [unlinkState, unlinkFormAction, unlinkPending] = useActionState<
    TelegramChallengeResult,
    FormData
  >(unlinkTelegramAction, null);

  return (
    <div className="space-y-4">
      {linked ? (
        <div className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-200">
            <Link2 className="h-4 w-4" aria-hidden="true" />
            Telegram terhubung
          </p>
          <p className="mt-1 text-xs text-emerald-100/70">
            {username ? `@${username}` : "Akun Telegram"} · sejak{" "}
            {linkedAt ? new Date(linkedAt).toLocaleString("id-ID") : "-"}
          </p>
        </div>
      ) : (
        <p className="text-sm text-zinc-400">
          Hubungkan Telegram untuk menerima notifikasi lisensi dan melihat saldo,
          transaksi, serta penggunaan API lewat bot NearPay.
        </p>
      )}

      {linkState?.error ? <Alert variant="danger">{linkState.error}</Alert> : null}
      {unlinkState?.error ? <Alert variant="danger">{unlinkState.error}</Alert> : null}
      {unlinkState?.message ? (
        <Alert variant="success">{unlinkState.message}</Alert>
      ) : null}

      {!linked ? (
        <form action={linkAction}>
          <button type="submit" disabled={linkPending} className="btn-primary">
            {linkPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            {linkPending ? "Membuat kode..." : "Buat kode tautan"}
          </button>
        </form>
      ) : (
        <form action={unlinkFormAction}>
          <button type="submit" disabled={unlinkPending} className="btn-danger">
            {unlinkPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Unlink className="h-4 w-4" aria-hidden="true" />
            )}
            {unlinkPending ? "Memutuskan..." : "Putuskan Telegram"}
          </button>
        </form>
      )}

      {linkState?.code ? (
        <div className="rounded-md border border-[#6C3BFF]/25 bg-[#6C3BFF]/[0.07] p-4">
          <p className="text-xs font-medium text-[#D8B4FE]">
            Kirim perintah ini ke bot Telegram NearPay:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded border border-white/10 bg-[#0B0B0F] px-3 py-2 font-mono text-sm text-white">
              /start {linkState.code}
            </code>
            <CopyButton value={`/start ${linkState.code}`} />
          </div>
          {linkState.deepLink ? (
            <a
              href={linkState.deepLink}
              target="_blank"
              rel="noreferrer noopener"
              className="link mt-3 inline-block text-xs"
            >
              Buka bot Telegram
            </a>
          ) : null}
          <p className="mt-2 text-[11px] text-zinc-500">
            Kode berlaku sampai{" "}
            {linkState.expiresAt
              ? new Date(linkState.expiresAt).toLocaleTimeString("id-ID")
              : "-"}{" "}
            dan hanya dapat dipakai sekali.
          </p>
        </div>
      ) : null}

      {linkState?.message && !linkState.code ? (
        <Alert variant="info">{linkState.message}</Alert>
      ) : null}
    </div>
  );
}
