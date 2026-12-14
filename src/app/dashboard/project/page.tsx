import Link from "next/link";
import {
  Boxes,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  Webhook,
} from "lucide-react";
import { requireUser } from "@/server/auth";
import { config, getBinderPayConfig } from "@/server/config";
import { getLicenseState } from "@/server/services/licenses";
import {
  getApiUsage,
  getUserProject,
  listApiKeys,
} from "@/server/services/projects";
import {
  listRecentDeliveries,
  WEBHOOK_EVENT_TYPES,
  webhookEndpointPublicInfo,
} from "@/server/services/webhooks";
import { Alert } from "@/components/alert";
import { PageHeader } from "@/components/page-header";
import { ActionForm } from "@/components/action-form";
import { LicenseGate } from "@/components/license-gate";
import { BinderPayBadge } from "@/components/payment-provider";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { SubmitButton } from "@/components/submit-button";
import {
  ApiKeyCreateForm,
  RotateWebhookForm,
  WebhookForm,
} from "./project-forms";
import {
  createProjectAction,
  deleteWebhookAction,
  renameProjectAction,
  revokeApiKeyAction,
} from "./actions";
import { formatDateTime, formatIDR, PLATFORM_FEE_IDR } from "@/shared";

export const metadata = { title: "Project & API" };

export default async function ProjectPage() {
  const user = await requireUser();
  const project = await getUserProject(user.id);
  const license = await getLicenseState(user.id);
  const payment = getBinderPayConfig();

  if (!project) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Developer"
          title="Project & API"
          description="Buat project pertama untuk menerima API key dan mengakses endpoint QRIS."
        />
        {license.locked ? (
          <LicenseGate license={license} />
        ) : (
          <section className="card mx-auto max-w-xl p-6">
            <span className="flex h-11 w-11 items-center justify-center rounded-md border border-[#6C3BFF]/30 bg-[#6C3BFF]/10 text-[#C4B5FD]">
              <Boxes className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-white">Buat project</h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">
              Satu akun hanya dapat memiliki satu project aktif. Project ini menjadi
              pemilik transaksi, API key, dan endpoint webhook.
            </p>
            <ActionForm
              action={createProjectAction}
              submitLabel="Buat project"
              pendingLabel="Membuat project..."
              buttonClassName="btn-primary"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              className="mt-5"
            >
              <label htmlFor="name" className="label">
                Nama project
              </label>
              <input
                id="name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                placeholder="Kasir Kopi Senja"
                className="input"
              />
            </ActionForm>
          </section>
        )}
      </div>
    );
  }

  const keys = await listApiKeys(project.id);
  const endpoint = await webhookEndpointPublicInfo(project.id);
  const deliveries = await listRecentDeliveries(project.id, 8);
  const activeKeys = keys.filter((key) => !key.revoked_at);
  const usage: Array<{
    key: (typeof activeKeys)[number];
    usage: Awaited<ReturnType<typeof getApiUsage>>;
  }> = [];
  for (const key of activeKeys) {
    usage.push({ key, usage: await getApiUsage(key.id) });
  }
  const webhookDisabled = license.locked;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Developer"
        title="Project & API"
        description="Kelola identitas project, API key, dan endpoint webhook NearPay."
        action={
          <Link href="/docs#transactions" className="btn-secondary">
            Dokumentasi API
          </Link>
        }
      />

      {license.locked ? <LicenseGate license={license} /> : null}

      <section className="card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Boxes className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Identitas project</h2>
            </div>
            <p className="mt-2 text-xl font-bold text-white">{project.name}</p>
            <p className="mt-0.5 font-mono text-xs text-zinc-500">
              {project.slug} · dibuat {formatDateTime(project.created_at)}
            </p>
          </div>
          <div className="flex gap-2">
            <StatusBadge status={project.status} />
            <StatusBadge status={project.environment} label={`Env ${project.environment}`} />
          </div>
        </div>
        <div className="mt-5 border-t border-white/[0.07] pt-5">
          <ActionForm
            action={renameProjectAction}
            submitLabel="Simpan nama"
            pendingLabel="Menyimpan..."
            buttonClassName="btn-secondary"
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="w-full max-w-sm">
              <label htmlFor="projectName" className="label">
                Ubah nama project
              </label>
              <input
                id="projectName"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                defaultValue={project.name}
                className="input"
              />
            </div>
          </ActionForm>
        </div>
      </section>

      <section className="card p-5" id="binderpay">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                Pembayaran QRIS · BinderPay
              </h2>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-500">
              NearPay memakai BinderPay untuk membuat dan memverifikasi QRIS.
              Status pembayaran dibaca dari callback atau query provider, bukan
              dari browser.
            </p>
          </div>
          <BinderPayBadge />
        </div>

        {payment.reasons.length > 0 ? (
          <Alert variant="danger" title="Konfigurasi belum lengkap" className="mt-4">
            <ul className="list-disc space-y-1 pl-4">
              {payment.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {payment.warnings.length > 0 ? (
          <Alert variant="warning" title="Perhatian konfigurasi" className="mt-4">
            <ul className="list-disc space-y-1 pl-4">
              {payment.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Alert>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Mode
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              {payment.mode === "live"
                ? "LIVE"
                : payment.mode === "simulator"
                  ? "SIMULATOR"
                  : "NONAKTIF"}
            </p>
          </div>
          <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Environment
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              {payment.baseUrl === "https://api.binderpay.id"
                ? "Production"
                : payment.baseUrl === "https://api-sandbox.binderpay.id"
                  ? "Sandbox"
                  : "Custom"}
            </p>
          </div>
          <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Channel
            </p>
            <p className="mt-1 text-sm font-semibold text-white">
              {payment.channelId || "-"}
            </p>
          </div>
        </div>

        <details className="mt-4 rounded-md border border-white/[0.07] bg-white/[0.02]">
          <summary className="cursor-pointer select-none px-4 py-3 text-xs font-medium text-zinc-300">
            Detail teknis & kunci
          </summary>
          <dl className="grid gap-3 border-t border-white/[0.07] p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-zinc-500">Base URL</dt>
              <dd className="mt-1 truncate font-mono text-xs text-zinc-300">
                {payment.baseUrl || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Partner ID</dt>
              <dd className="mt-1 font-mono text-xs text-zinc-300">
                {payment.partnerId || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Private key request</dt>
              <dd className="mt-1 text-xs text-zinc-300">
                {payment.privateKey.valid
                  ? `Valid ${payment.privateKey.bits ?? "?"}-bit (${payment.privateKey.source})`
                  : `Tidak valid${
                      payment.privateKey.error ? `: ${payment.privateKey.error}` : ""
                    }`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Public key callback</dt>
              <dd className="mt-1 text-xs text-zinc-300">
                {payment.publicKey.valid
                  ? `Valid ${payment.publicKey.bits ?? "?"}-bit (${payment.publicKey.source})`
                  : `Tidak valid${
                      payment.publicKey.error ? `: ${payment.publicKey.error}` : ""
                    }`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Siap live</dt>
              <dd className="mt-1 font-medium text-white">
                {payment.readyForLive ? "Ya" : "Tidak"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-zinc-500">
                Request key fingerprint (SHA-256)
              </dt>
              <dd className="mt-1 break-all font-mono text-[11px] leading-5 text-zinc-300">
                {payment.requestKeyFingerprint ?? "-"}
              </dd>
              <p className="mt-1 text-[11px] text-zinc-500">
                Public key dari private key ini harus terdaftar di dashboard
                BinderPay untuk partner yang sama. Jika BinderPay menolak dengan
                4014700/4015100, samakan fingerprint ini dengan kunci yang
                terdaftar.
              </p>
            </div>
          </dl>
        </details>

        {payment.simulator ? (
          <p className="mt-4 text-xs text-zinc-500">
            Mode simulator membuat QR lokal dan tidak menghubungi BinderPay.
          </p>
        ) : null}
      </section>

      <section className="card" id="api-keys">
        <div className="border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">API key</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Secret key hanya ditampilkan sekali. Simpan di secret manager server, bukan
            di browser atau repository.
          </p>
        </div>

        {license.locked ? (
          <p className="px-5 py-5 text-sm text-zinc-500">
            Aktifkan lisensi untuk mengelola API key.
          </p>
        ) : (
          <div className="p-5">
            <ApiKeyCreateForm />
          </div>
        )}

        {keys.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState
              icon={KeyRound}
              title="Belum ada API key"
              description="Buat key test untuk mencoba endpoint sandbox, lalu key live untuk produksi."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Key</th>
                  <th>Usage hari ini</th>
                  <th>Terakhir dipakai</th>
                  <th>Status</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => {
                  const keyUsage = usage.find((item) => item.key.id === key.id)?.usage;
                  return (
                    <tr key={key.id}>
                      <td>
                        <p className="text-sm text-zinc-200">{key.name}</p>
                        <p className="text-[11px] uppercase tracking-wide text-zinc-600">
                          {key.environment}
                        </p>
                      </td>
                      <td className="font-mono text-xs text-zinc-400">
                        {key.prefix}••••••••
                      </td>
                      <td className="tabular-nums text-zinc-300">
                        {keyUsage ? keyUsage.today : "-"}
                      </td>
                      <td className="whitespace-nowrap text-xs text-zinc-500">
                        {formatDateTime(key.last_used_at)}
                      </td>
                      <td>
                        <StatusBadge
                          status={key.revoked_at ? "revoked" : "active"}
                          label={key.revoked_at ? "Dicabut" : "Aktif"}
                        />
                      </td>
                      <td className="text-right">
                        {key.revoked_at ? null : (
                          <form action={revokeApiKeyAction}>
                            <input type="hidden" name="keyId" value={key.id} />
                            <SubmitButton
                              className="btn-ghost btn-sm text-red-300 hover:text-red-200"
                              pendingText="Mencabut..."
                            >
                              Cabut
                            </SubmitButton>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="border-t border-white/[0.07] px-5 py-4">
          <p className="text-xs text-zinc-500">
            Header API: <code className="text-zinc-300">Authorization: Bearer &lt;api_key&gt;</code>
            . Biaya platform Rp{PLATFORM_FEE_IDR} per transaksi berhasil.
          </p>
        </div>
      </section>

      <section className="card" id="webhook">
        <div className="border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Webhook developer</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Event dikirim POST JSON dengan signature <code>X-NearPay-Signature</code>.
            Verifikasi memakai raw body dan signing secret.
          </p>
        </div>

        <div className="space-y-5 p-5">
          {webhookDisabled ? (
            <Alert variant="warning" title="Webhook terkunci">
              Lisensi aktif diperlukan untuk mengubah konfigurasi webhook. Endpoint yang
              sudah ada tetap dapat menerima event selama project aktif.
            </Alert>
          ) : (
            <>
              <WebhookForm
                configured={endpoint.configured}
                url={endpoint.url}
                events={endpoint.events}
                enabled={endpoint.enabled}
                eventTypes={[...WEBHOOK_EVENT_TYPES]}
              />
              {endpoint.configured ? (
                <div className="flex flex-col gap-3 border-t border-white/[0.07] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <RotateWebhookForm />
                  <form action={deleteWebhookAction}>
                    <SubmitButton
                      className="btn-ghost btn-sm text-red-300 hover:text-red-200"
                      pendingText="Menghapus..."
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Hapus endpoint
                    </SubmitButton>
                  </form>
                </div>
              ) : null}
            </>
          )}
        </div>

        {endpoint.configured ? (
          <div className="border-t border-white/[0.07] px-5 py-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>
                Status:{" "}
                <span className={endpoint.enabled ? "text-emerald-300" : "text-amber-300"}>
                  {endpoint.enabled ? "aktif" : "nonaktif"}
                </span>
              </span>
              <span>·</span>
              <span>Diperbarui {formatDateTime(endpoint.updatedAt)}</span>
              <span>·</span>
              <span>Callback provider (API domain): {config.apiUrl}/v1.0/qr/qr-mpm-notify</span>
            </div>

            {deliveries.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Status</th>
                      <th>HTTP</th>
                      <th>Percobaan</th>
                      <th>Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((delivery) => (
                      <tr key={delivery.id}>
                        <td className="font-mono text-xs">{delivery.event_type}</td>
                        <td>
                          <StatusBadge status={delivery.status} />
                        </td>
                        <td className="tabular-nums">{delivery.response_code ?? "-"}</td>
                        <td className="tabular-nums">{delivery.attempt}</td>
                        <td className="whitespace-nowrap text-xs text-zinc-500">
                          {formatDateTime(delivery.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-3 text-xs text-zinc-600">
                Belum ada percobaan pengiriman webhook.
              </p>
            )}
          </div>
        ) : null}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <p className="eyebrow">Ringkasan</p>
          <p className="mt-2 text-sm text-zinc-300">
            {activeKeys.length} API key aktif · {usage.reduce((total, item) => total + item.usage.today, 0)}{" "}
            request hari ini
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Fee platform: {formatIDR(PLATFORM_FEE_IDR)} per transaksi berhasil.
          </p>
        </div>
        <div className="card p-5">
          <p className="eyebrow">Panduan cepat</p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            POST <code className="text-zinc-300">/v1/qris/create</code> dengan body{" "}
            <code className="text-zinc-300">{`{ externalId, amount, description }`}</code>{" "}
            dan header{" "}
            <code className="text-zinc-300">Idempotency-Key</code>.{" "}
            <Link href="/docs#transactions" className="link">
              Baca dokumentasi
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
