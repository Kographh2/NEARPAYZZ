"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getUserProject } from "@/server/services/projects";
import {
  cancelDeveloperTransaction,
  checkDeveloperTransaction,
  createDeveloperTransaction,
  simulateDeveloperTransactionPaid,
} from "@/server/services/transactions";
import { ServiceError } from "@/server/errors";
import type { ActionResult } from "@/lib/action-result";

function errorMessage(error: unknown): string {
  if (error instanceof ServiceError) return error.message;
  if (error instanceof Error) return error.message;
  return "Terjadi kesalahan. Coba lagi.";
}

function transactionIdFrom(formData: FormData): string {
  return typeof formData.get("transactionId") === "string"
    ? String(formData.get("transactionId"))
    : "";
}

export async function createTransactionAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();
  const project = await getUserProject(user.id);
  if (!project) {
    return { ok: false, error: "Buat project terlebih dahulu sebelum membuat QRIS." };
  }

  const rawAmount = String(formData.get("amount") ?? "").replace(/[^\d]/g, "");
  const amount = Number(rawAmount);
  if (!rawAmount || !Number.isFinite(amount) || amount < 1) {
    return { ok: false, error: "Nominal QRIS wajib diisi dengan angka bulat minimal Rp1." };
  }
  const externalId =
    String(formData.get("externalId") ?? "").trim() ||
    `WEB-${Date.now().toString(36).toUpperCase()}`;
  const description = String(formData.get("description") ?? "").trim() || null;

  let transactionId: string;
  try {
    const result = await createDeveloperTransaction({
      userId: user.id,
      project,
      externalId,
      amountIdr: amount,
      description,
    });
    transactionId = result.transaction.id;
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }

  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard");
  redirect(`/dashboard/transactions/${transactionId}`);
}

export async function checkTransactionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const transactionId = transactionIdFrom(formData);
  const project = await getUserProject(user.id);
  if (!transactionId || !project) redirect("/dashboard/transactions");

  try {
    await checkDeveloperTransaction(transactionId, project.id);
  } catch (error) {
    revalidatePath(`/dashboard/transactions/${transactionId}`);
    redirect(
      `/dashboard/transactions/${transactionId}?error=${encodeURIComponent(errorMessage(error))}`,
    );
  }
  revalidatePath(`/dashboard/transactions/${transactionId}`);
  redirect(`/dashboard/transactions/${transactionId}?checked=1`);
}

export async function simulateTransactionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const transactionId = transactionIdFrom(formData);
  if (!transactionId) redirect("/dashboard/transactions");
  const result = await simulateDeveloperTransactionPaid(user.id, transactionId);
  revalidatePath(`/dashboard/transactions/${transactionId}`);
  if (!result.ok) {
    redirect(
      `/dashboard/transactions/${transactionId}?error=${encodeURIComponent(result.error ?? "Simulasi gagal.")}`,
    );
  }
  redirect(`/dashboard/transactions/${transactionId}?checked=1&simulated=1`);
}

export async function cancelTransactionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const transactionId = transactionIdFrom(formData);
  if (!transactionId) redirect("/dashboard/transactions");
  try {
    await cancelDeveloperTransaction(user.id, transactionId);
  } catch (error) {
    redirect(
      `/dashboard/transactions/${transactionId}?error=${encodeURIComponent(errorMessage(error))}`,
    );
  }
  revalidatePath(`/dashboard/transactions/${transactionId}`);
  redirect(`/dashboard/transactions/${transactionId}?checked=1`);
}
