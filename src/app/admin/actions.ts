"use server";

import QRCode from "qrcode";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  requireAdminAssured,
  requireAdminRoleOnly,
  getRequestMeta,
  markSessionTotpVerified,
} from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { config } from "@/server/config";
import {
  beginTotpEnrollment,
  confirmTotpEnrollment,
  getAdminSecurityState,
  verifyAdminAssurance,
} from "@/server/services/admin-security";
import {
  createLicensePlan,
  manuallyIssueLicense,
  revokeLicense,
  suspendLicense,
  updateLicensePlan,
  type PlanInput,
} from "@/server/services/admin";
import { getPlanById } from "@/server/services/licenses";
import {
  getSupportRoomForAdmin,
  sendSupportMessage,
} from "@/server/services/support";
import {
  reviewWithdrawal,
} from "@/server/services/wallet";
import {
  addTelegramGroup,
  countQueuedTelegramMessages,
  createBroadcast,
  processBroadcastMessages,
  setBotSetting,
  setTelegramGroupEnabled,
} from "@/server/services/telegram";
import type { ActionResult } from "@/lib/action-result";

export type SecurityActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
  secret?: string;
  uri?: string;
  qrDataUrl?: string;
  recoveryCodes?: string[];
} | null;

function planInputFrom(formData: FormData): PlanInput {
  const durationType = formData.get("durationType") === "lifetime" ? "lifetime" : "days";
  const priceRaw = String(formData.get("priceIdr") ?? "").replace(/[^\d]/g, "");
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    priceIdr: Number(priceRaw),
    durationType,
    durationDays:
      durationType === "days" ? Number(formData.get("durationDays") ?? 0) : null,
    featureFlags: {
      api: formData.get("feature_api") === "on",
      webhooks: formData.get("feature_webhooks") === "on",
      transactions: formData.get("feature_transactions") === "on",
      support: formData.get("feature_support") === "on",
    },
    isActive: formData.get("isActive") === "on",
    sortOrder: Number(formData.get("sortOrder") ?? 0),
  };
}

export async function createPlanAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const input = planInputFrom(formData);
  const result = await createLicensePlan(input);
  if (!result.ok) return { ok: false, error: result.error };
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "plan.create",
    targetType: "license_plan",
    targetId: result.planId,
    metadata: { name: input.name, priceIdr: input.priceIdr },
    ip,
  });
  revalidatePath("/admin/plans");
  revalidatePath("/price");
  return { ok: true, message: "Paket lisensi dibuat." };
}

export async function updatePlanAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const planId = String(formData.get("planId") ?? "");
  const existing = await getPlanById(planId);
  if (!existing) return { ok: false, error: "Paket tidak ditemukan." };
  const input = planInputFrom(formData);
  const result = await updateLicensePlan(planId, input);
  if (!result.ok) return { ok: false, error: result.error };
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "plan.update",
    targetType: "license_plan",
    targetId: planId,
    metadata: { name: input.name, priceIdr: input.priceIdr, isActive: input.isActive },
    ip,
  });
  revalidatePath("/admin/plans");
  revalidatePath("/price");
  return { ok: true, message: "Paket lisensi diperbarui." };
}

export async function licenseDecisionAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const licenseId = String(formData.get("licenseId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "");
  if (!licenseId) return { ok: false, error: "Lisensi tidak valid." };
  if (decision !== "suspend" && decision !== "revoke") {
    return { ok: false, error: "Aksi lisensi tidak valid." };
  }
  const { ip } = await getRequestMeta();
  const result =
    decision === "suspend"
      ? await suspendLicense({ adminId: admin.id, licenseId, reason, ip })
      : await revokeLicense({ adminId: admin.id, licenseId, reason, ip });
  revalidatePath("/admin/licenses");
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    message: decision === "suspend" ? "Lisensi ditangguhkan." : "Lisensi dicabut.",
  };
}

export async function manualIssueLicenseAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const { ip } = await getRequestMeta();
  const result = await manuallyIssueLicense({
    adminId: admin.id,
    email: String(formData.get("email") ?? ""),
    planId: String(formData.get("planId") ?? ""),
    note: String(formData.get("note") ?? ""),
    ip,
  });
  revalidatePath("/admin/licenses");
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: "Lisensi manual berhasil diterbitkan." };
}

export async function withdrawalDecisionAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const withdrawalId = String(formData.get("withdrawalId") ?? "");
  const decision = formData.get("decision") === "reject" ? "reject" : "complete";
  const note = String(formData.get("note") ?? "");
  if (!withdrawalId) return { ok: false, error: "Penarikan tidak valid." };
  if (decision === "reject" && note.trim().length < 3) {
    return { ok: false, error: "Alasan penolakan wajib diisi minimal 3 karakter." };
  }

  const result = await reviewWithdrawal({
    adminUserId: admin.id,
    withdrawalId,
    decision,
    note,
  });
  revalidatePath("/admin/withdrawals");
  if (!result.ok) return { ok: false, error: result.error };

  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: `withdrawal.${decision}`,
    targetType: "withdrawal",
    targetId: withdrawalId,
    metadata: { note },
    ip,
  });
  return {
    ok: true,
    message:
      decision === "complete"
        ? "Penarikan ditandai selesai. Pastikan transfer manual sudah dilakukan."
        : "Penarikan ditolak dan saldo reservasi dikembalikan lewat ledger.",
  };
}

export async function adminSupportReplyAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const roomId = String(formData.get("roomId") ?? "");
  const room = await getSupportRoomForAdmin(roomId);
  if (!room) return { ok: false, error: "Room dukungan tidak ditemukan." };

  const result = await sendSupportMessage({
    userId: room.user_id,
    body: String(formData.get("message") ?? ""),
    sender: "admin",
    senderId: admin.id,
  });
  revalidatePath(`/admin/support/${roomId}`);
  revalidatePath("/admin/support");
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: "Balasan terkirim." };
}

export async function saveBotSettingsAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const welcome = String(formData.get("welcome") ?? "").trim();
  const help = String(formData.get("help") ?? "").trim();
  if (welcome.length < 5 || help.length < 5) {
    return { ok: false, error: "Teks bot minimal 5 karakter." };
  }
  await setBotSetting(admin.id, "welcome_text", welcome);
  await setBotSetting(admin.id, "help_text", help);
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "telegram.settings_update",
    targetType: "telegram_bot",
    targetId: null,
    ip,
  });
  revalidatePath("/admin/telegram");
  return { ok: true, message: "Teks bot diperbarui." };
}

export async function addTelegramGroupAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  const result = await addTelegramGroup({
    chatId: String(formData.get("chatId") ?? ""),
    title: String(formData.get("title") ?? ""),
    purpose: String(formData.get("purpose") ?? ""),
  });
  revalidatePath("/admin/telegram");
  if (!result.ok) return { ok: false, error: result.error ?? "Gagal menambah grup." };
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "telegram.group_add",
    targetType: "telegram_group",
    targetId: null,
    ip,
  });
  return { ok: true, message: "Grup Telegram ditambahkan." };
}

export async function toggleTelegramGroupAction(formData: FormData): Promise<void> {
  await requireAdminAssured();
  const groupId = String(formData.get("groupId") ?? "");
  const enabled = formData.get("enabled") === "1";
  if (groupId) await setTelegramGroupEnabled(groupId, enabled);
  revalidatePath("/admin/telegram");
  redirect("/admin/telegram#groups");
}

export async function broadcastAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdminAssured();
  if (!config.telegram.botToken) {
    return {
      ok: false,
      error:
        "TELEGRAM_BOT_TOKEN belum diisi. Broadcast tidak dibuat karena tidak ada pengirim yang aktif.",
    };
  }
  const message = String(formData.get("message") ?? "");
  const result = await createBroadcast(admin.id, message);
  if (!result.ok) {
    revalidatePath("/admin/telegram");
    return { ok: false, error: result.error };
  }

  // Kirim batch pertama langsung agar status broadcast tidak tertahan di
  // "Dalam antrean" sampai cron berikutnya berjalan.
  const delivery = await processBroadcastMessages(result.broadcastId, 25);
  let remaining = delivery.queued;
  if (remaining > 0) {
    after(async () => {
      try {
        for (let attempt = 0; attempt < 20 && remaining > 0; attempt += 1) {
          const processed = await processBroadcastMessages(result.broadcastId, 100);
          remaining = processed.queued;
          if (remaining === 0) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } catch (error) {
        console.error("[telegram] background broadcast processing failed", error);
      }
    });
  }
  const remainingTotal = await countQueuedTelegramMessages();

  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "telegram.broadcast",
    targetType: "telegram_broadcast",
    targetId: result.broadcastId,
    metadata: {
      recipients: result.recipients,
      sent: delivery.sent,
      failed: delivery.failed,
      broadcastRemaining: remaining,
      remaining: remainingTotal,
    },
    ip,
  });
  revalidatePath("/admin/telegram");
  const parts = [
    `Broadcast diproses untuk ${result.recipients} penerima: ${delivery.sent} terkirim`,
  ];
  if (delivery.failed > 0) parts.push(`${delivery.failed} gagal`);
  if (remaining > 0) parts.push(`${remaining} pesan lain diproses di latar belakang`);
  return {
    ok: true,
    message: `${parts.join(", ")}.`,
  };
}

export async function beginTotpEnrollmentAction(
  _prev: SecurityActionResult,
  _formData: FormData,
): Promise<SecurityActionResult> {
  void _prev;
  void _formData;
  const admin = await requireAdminRoleOnly();
  const state = await getAdminSecurityState(admin.id);
  if (state.enrolled) {
    return { ok: false, error: "TOTP sudah aktif. Verifikasi untuk melanjutkan." };
  }
  const result = await beginTotpEnrollment(admin.id, admin.email);
  if (!result.ok) return { ok: false, error: result.error };
  const qrDataUrl = await QRCode.toDataURL(result.uri, { margin: 1, width: 240 });
  return {
    ok: true,
    secret: result.secret,
    uri: result.uri,
    qrDataUrl,
    message: "Scan QR dengan aplikasi authenticator, lalu masukkan kode 6 digit.",
  };
}

export async function confirmTotpEnrollmentAction(
  _prev: SecurityActionResult,
  formData: FormData,
): Promise<SecurityActionResult> {
  const admin = await requireAdminRoleOnly();
  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "Kode TOTP harus 6 digit." };
  }
  const result = await confirmTotpEnrollment(admin.id, code);
  if (!result.ok) return { ok: false, error: result.error };

  await markSessionTotpVerified(admin.sessionId);
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "admin.totp_enabled",
    targetType: "admin_totp",
    targetId: admin.id,
    ip,
  });
  revalidatePath("/admin/security");
  return {
    ok: true,
    recoveryCodes: result.recoveryCodes,
    message:
      "TOTP aktif. Simpan recovery codes sekarang — kode tidak ditampilkan lagi.",
  };
}

export async function verifyTotpAction(
  _prev: SecurityActionResult,
  formData: FormData,
): Promise<SecurityActionResult> {
  const admin = await requireAdminRoleOnly();
  const code = String(formData.get("code") ?? "").trim();
  if (!code) return { ok: false, error: "Masukkan kode TOTP atau recovery code." };

  const result = await verifyAdminAssurance({
    adminUserId: admin.id,
    sessionId: admin.sessionId,
    code,
  });
  if (!result.ok) {
    return { ok: false, error: result.error };
  }
  const { ip } = await getRequestMeta();
  await recordAudit({
    actorId: admin.id,
    action: "admin.assurance_verified",
    targetType: "session",
    targetId: admin.sessionId,
    metadata: { method: result.method },
    ip,
  });
  redirect("/admin");
}
