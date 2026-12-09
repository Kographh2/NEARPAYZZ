"use server";

import { revalidatePath } from "next/cache";
import { requireUser, updateProfile, changePassword } from "@/server/auth";
import {
  createTelegramLinkChallenge,
  unlinkTelegram,
} from "@/server/services/telegram";
import type { ActionResult } from "@/lib/action-result";

export type TelegramChallengeResult = {
  ok: boolean;
  error?: string;
  message?: string;
  code?: string;
  deepLink?: string | null;
  expiresAt?: string;
} | null;

export async function updateProfileAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const displayName = String(formData.get("displayName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  if (displayName.length > 80) {
    return { ok: false, error: "Nama maksimal 80 karakter." };
  }
  if (phone && !/^[+()\d\s-]{6,24}$/.test(phone)) {
    return { ok: false, error: "Nomor telepon tidak valid." };
  }

  await updateProfile(user.id, { displayName, phone });
  revalidatePath("/dashboard/settings");
  return { ok: true, message: "Profil diperbarui." };
}

export async function changePasswordAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!currentPassword) {
    return { ok: false, error: "Kata sandi saat ini wajib diisi." };
  }
  if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return {
      ok: false,
      error: "Kata sandi baru minimal 8 karakter dan mengandung huruf serta angka.",
    };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, error: "Konfirmasi kata sandi baru tidak cocok." };
  }

  const result = await changePassword(user.id, user.sessionId, currentPassword, newPassword);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/dashboard/settings");
  return {
    ok: true,
    message: "Kata sandi diperbarui. Sesi lain telah dikeluarkan.",
  };
}

export async function createTelegramChallengeAction(
  _prev: TelegramChallengeResult,
  _formData: FormData,
): Promise<TelegramChallengeResult> {
  void _prev;
  void _formData;
  const user = await requireUser();
  const challenge = await createTelegramLinkChallenge(user.id);
  revalidatePath("/dashboard/settings");
  return {
    ok: true,
    code: challenge.code,
    deepLink: challenge.deepLink,
    expiresAt: challenge.expiresAt,
    message:
      "Kode tautan dibuat. Kirim kode ini ke bot Telegram NearPay dengan perintah /start KODE sebelum kedaluwarsa.",
  };
}

export async function unlinkTelegramAction(
  _prev: TelegramChallengeResult,
  _formData: FormData,
): Promise<TelegramChallengeResult> {
  void _prev;
  void _formData;
  const user = await requireUser();
  await unlinkTelegram(user.id);
  revalidatePath("/dashboard/settings");
  return { ok: true, message: "Akun Telegram diputuskan dari NearPay." };
}
