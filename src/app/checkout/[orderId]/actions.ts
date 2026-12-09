"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import {
  cancelLicenseOrder,
  checkLicenseOrderPayment,
  simulateLicenseOrderPaid,
} from "@/server/services/licenses";

function orderIdFrom(formData: FormData): string {
  return typeof formData.get("orderId") === "string" ? String(formData.get("orderId")) : "";
}

export async function checkPaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const orderId = orderIdFrom(formData);
  if (!orderId) redirect("/price?error=Order+tidak+valid.");

  const result = await checkLicenseOrderPayment(user.id, orderId);
  revalidatePath(`/checkout/${orderId}`);
  revalidatePath("/dashboard");
  if (!result.ok) {
    redirect(`/checkout/${orderId}?error=${encodeURIComponent(result.error)}`);
  }
  redirect(`/checkout/${orderId}?checked=${result.status}`);
}

export async function simulatePaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const orderId = orderIdFrom(formData);
  if (!orderId) redirect("/price?error=Order+tidak+valid.");

  const result = await simulateLicenseOrderPaid(user.id, orderId);
  revalidatePath(`/checkout/${orderId}`);
  revalidatePath("/dashboard");
  if (!result.ok) {
    redirect(`/checkout/${orderId}?error=${encodeURIComponent(result.error ?? "Simulasi gagal.")}`);
  }
  redirect(`/checkout/${orderId}?checked=paid&simulated=1`);
}

export async function cancelOrderAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const orderId = orderIdFrom(formData);
  if (!orderId) redirect("/price");

  const result = await cancelLicenseOrder(user.id, orderId);
  revalidatePath(`/checkout/${orderId}`);
  if (!result.ok) {
    redirect(`/checkout/${orderId}?error=${encodeURIComponent(result.error ?? "Gagal membatalkan.")}`);
  }
  redirect(`/checkout/${orderId}?checked=cancelled`);
}
