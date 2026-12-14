import QRCode from "qrcode";
import { config } from "@/server/config";
import { isAllowedQrDisplayUrl } from "@/server/providers/binderpay";

// A QRIS payload is normally a few hundred characters. The limit keeps an
// unexpected provider payload from producing an oversized QR image or an
// expensive encode on every page render.
export const MAX_QR_CONTENT_LENGTH = 2048;

/**
 * Render the provider's QR payload (`qrContent`) into a local PNG data URL.
 * This is only a fallback for when BinderPay does not return a usable `qrUrl`.
 * The payload is used exactly as returned by the provider, never rebuilt from
 * guessed transaction fields.
 */
export async function qrContentToDataUrl(
  content: string | null,
): Promise<string | null> {
  if (!content) return null;
  const payload = content.trim();
  if (payload.length < 8 || payload.length > MAX_QR_CONTENT_LENGTH) return null;

  try {
    return await QRCode.toDataURL(payload, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 512,
      color: { dark: "#0B0B0F", light: "#FFFFFF" },
    });
  } catch {
    return null;
  }
}

/**
 * Resolve the image that should be displayed for a pending payment.
 *
 * Order of preference:
 * 1. The provider's HTTPS image URL after host validation.
 * 2. The provider's QR payload rendered locally as a PNG.
 * 3. No image (the page renders an actionable state).
 */
export async function resolveQrImageSrc(input: {
  qrUrl: string | null;
  qrContent: string | null;
  status: string;
}): Promise<string | null> {
  if (input.status !== "pending") return null;
  if (isAllowedQrDisplayUrl(input.qrUrl)) return input.qrUrl;
  if (config.binderpay.mode !== "live") return null;
  return qrContentToDataUrl(input.qrContent);
}
