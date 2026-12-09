"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  authenticateUser,
  createPasswordResetToken,
  createSessionForUser,
  destroyCurrentSession,
  getCurrentUser,
  getRequestMeta,
  registerUser,
  resetPasswordWithToken,
} from "@/server/auth";
import { checkRateLimit } from "@/server/rate-limit";
import { config } from "@/server/config";
import type { ActionResult } from "@/lib/action-result";

const emailSchema = z
  .string()
  .trim()
  .min(1, "Email wajib diisi.")
  .email("Format email tidak valid.")
  .max(254);
const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(200, "Kata sandi terlalu panjang.")
  .regex(/[A-Za-z]/, "Kata sandi harus memuat huruf.")
  .regex(/\d/, "Kata sandi harus memuat angka.");

function safeNext(next: FormDataEntryValue | null): string {
  const value = typeof next === "string" ? next : "";
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) {
    return value;
  }
  return "/dashboard";
}

export async function loginAction(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = z
    .object({
      email: emailSchema,
      password: z.string().min(1, "Kata sandi wajib diisi.").max(200),
    })
    .safeParse({
      email: formData.get("email"),
      password: formData.get("password"),
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Input tidak valid." };
  }

  const { ip, userAgent } = await getRequestMeta();
  const limit = checkRateLimit(
    `login:${ip}:${parsed.data.email.toLowerCase()}`,
    10,
    5 * 60 * 1000,
  );
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit.",
    };
  }

  const auth = await authenticateUser(parsed.data.email, parsed.data.password);
  if (!auth.ok) {
    return { ok: false, error: "Email atau kata sandi tidak sesuai." };
  }

  await createSessionForUser(auth.userId, { ip, userAgent });
  redirect(safeNext(formData.get("next")));
}

export async function registerAction(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = z
    .object({
      displayName: z
        .string()
        .trim()
        .min(2, "Nama minimal 2 karakter.")
        .max(80, "Nama maksimal 80 karakter."),
      email: emailSchema,
      password: passwordSchema,
      confirmPassword: z.string(),
    })
    .safeParse({
      displayName: formData.get("displayName"),
      email: formData.get("email"),
      password: formData.get("password"),
      confirmPassword: formData.get("confirmPassword"),
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Input tidak valid." };
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return { ok: false, error: "Konfirmasi kata sandi tidak sama." };
  }

  const { ip, userAgent } = await getRequestMeta();
  const limit = checkRateLimit(`register:${ip}`, 5, 10 * 60 * 1000);
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Terlalu banyak pendaftaran dari alamat ini. Coba lagi nanti.",
    };
  }

  const result = await registerUser({
    email: parsed.data.email,
    password: parsed.data.password,
    displayName: parsed.data.displayName,
  });
  if (!result.ok) return { ok: false, error: result.error };

  await createSessionForUser(result.userId, { ip, userAgent });
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroyCurrentSession();
  redirect("/login");
}

export async function forgotPasswordAction(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Email tidak valid." };
  }
  const { ip } = await getRequestMeta();
  const limit = checkRateLimit(`forgot:${ip}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) {
    return { ok: false, error: "Terlalu banyak permintaan. Coba lagi nanti." };
  }

  const token = await createPasswordResetToken(parsed.data);
  const baseMessage =
    "Jika email terdaftar, instruksi reset akan dikirim. Periksa kotak masuk dan folder spam.";
  if (!config.isProd && token) {
    return {
      ok: true,
      message: `${baseMessage} Mode development — tautan reset: ${config.appUrl}/reset-password?token=${token}`,
    };
  }
  return { ok: true, message: baseMessage };
}

export async function resetPasswordAction(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = z
    .object({
      token: z.string().min(10, "Token reset tidak valid."),
      password: passwordSchema,
      confirmPassword: z.string(),
    })
    .safeParse({
      token: formData.get("token"),
      password: formData.get("password"),
      confirmPassword: formData.get("confirmPassword"),
    });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Input tidak valid." };
  }
  if (parsed.data.password !== parsed.data.confirmPassword) {
    return { ok: false, error: "Konfirmasi kata sandi tidak sama." };
  }

  const result = await resetPasswordWithToken(parsed.data.token, parsed.data.password);
  if (!result.ok) {
    return { ok: false, error: result.error ?? "Gagal mereset kata sandi." };
  }
  redirect("/login?reset=1");
}

export async function redirectIfAuthenticated(): Promise<void> {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
}
