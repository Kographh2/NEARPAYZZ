"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getLicenseState } from "@/server/services/licenses";
import {
  createApiKey,
  createProject,
  getUserProject,
  renameProject,
  revokeApiKey,
} from "@/server/services/projects";
import {
  deleteWebhookEndpoint,
  rotateWebhookSecret,
  saveWebhookEndpoint,
} from "@/server/services/webhooks";
import type { ActionResult, SecretActionResult } from "@/lib/action-result";

async function requireActiveLicense(userId: string): Promise<string | null> {
  const state = await getLicenseState(userId);
  if (state.locked) {
    return "Lisensi aktif diperlukan. Aktifkan lisensi terlebih dahulu.";
  }
  return null;
}

export async function createProjectAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const licenseError = await requireActiveLicense(user.id);
  if (licenseError) return { ok: false, error: licenseError };

  const name = String(formData.get("name") ?? "");
  const result = await createProject(user.id, name);
  if (!result.ok) return { ok: false, error: result.error };

  revalidatePath("/dashboard/project");
  revalidatePath("/dashboard");
  redirect("/dashboard/project");
}

export async function renameProjectAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const result = await renameProject(user.id, String(formData.get("name") ?? ""));
  revalidatePath("/dashboard/project");
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, message: "Nama project diperbarui." };
}

export async function createApiKeyAction(
  _prev: SecretActionResult,
  formData: FormData,
): Promise<SecretActionResult> {
  const user = await requireUser();
  const licenseError = await requireActiveLicense(user.id);
  if (licenseError) return { ok: false, error: licenseError };

  const project = await getUserProject(user.id);
  if (!project) return { ok: false, error: "Project tidak ditemukan." };

  const environment = formData.get("environment") === "live" ? "live" : "test";
  const result = await createApiKey({
    userId: user.id,
    projectId: project.id,
    name: String(formData.get("name") ?? ""),
    environment,
  });
  revalidatePath("/dashboard/project");
  if (!result.ok) return { ok: false, error: result.error };

  return {
    ok: true,
    secret: result.fullKey,
    message:
      "API key dibuat. Salin sekarang — secret tidak akan ditampilkan lagi setelah halaman ditutup.",
  };
}

export async function revokeApiKeyAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const keyId = String(formData.get("keyId") ?? "");
  if (keyId) await revokeApiKey(user.id, keyId);
  revalidatePath("/dashboard/project");
  redirect("/dashboard/project#api-keys");
}

export async function saveWebhookAction(
  _prev: SecretActionResult,
  formData: FormData,
): Promise<SecretActionResult> {
  const user = await requireUser();
  const licenseError = await requireActiveLicense(user.id);
  if (licenseError) return { ok: false, error: licenseError };

  const project = await getUserProject(user.id);
  if (!project) return { ok: false, error: "Project tidak ditemukan." };

  const result = await saveWebhookEndpoint({
    projectId: project.id,
    url: String(formData.get("url") ?? "").trim(),
    subscribedEvents: formData.getAll("events").map(String),
    enabled: formData.get("enabled") === "on",
  });
  revalidatePath("/dashboard/project");
  if (!result.ok) return { ok: false, error: result.error };

  return {
    ok: true,
    secret: result.secret,
    message: result.secret
      ? "Endpoint webhook dibuat. Simpan signing secret berikut untuk verifikasi signature."
      : "Pengaturan webhook disimpan. Signing secret tidak berubah.",
  };
}

export async function rotateWebhookSecretAction(
  _prev: SecretActionResult,
  _formData: FormData,
): Promise<SecretActionResult> {
  void _prev;
  void _formData;
  const user = await requireUser();
  const licenseError = await requireActiveLicense(user.id);
  if (licenseError) return { ok: false, error: licenseError };

  const project = await getUserProject(user.id);
  if (!project) return { ok: false, error: "Project tidak ditemukan." };

  const secret = await rotateWebhookSecret(project.id);
  revalidatePath("/dashboard/project");
  if (!secret) return { ok: false, error: "Endpoint webhook belum dikonfigurasi." };

  return {
    ok: true,
    secret,
    message: "Signing secret dirotasi. Secret lama langsung tidak berlaku.",
  };
}

export async function deleteWebhookAction(): Promise<void> {
  const user = await requireUser();
  const project = await getUserProject(user.id);
  if (project) {
    await deleteWebhookEndpoint(project.id);
    revalidatePath("/dashboard/project");
  }
  redirect("/dashboard/project#webhook");
}
