import { describe, expect, it } from "vitest";
import {
  MAX_QR_CONTENT_LENGTH,
  qrContentToDataUrl,
} from "@/server/qris-display";

const QRIS_PAYLOAD =
  "00020101021226670016COM.NOBUBANK.WWW01189360050300000999990215ID10200000000000303UMI51440014ID.CO.QRIS.WWW0215ID10200000000000303UMI5204541153033605802ID5910NearPay6007Jakarta61051234062070703A0163041A2B";

describe("QRIS display fallback", () => {
  it("renders the exact provider payload as a PNG data URL", async () => {
    const src = await qrContentToDataUrl(QRIS_PAYLOAD);

    expect(src).toMatch(/^data:image\/png;base64,/);
    expect(src).not.toContain(QRIS_PAYLOAD);
  });

  it("returns null for empty, short, and oversized payloads", async () => {
    expect(await qrContentToDataUrl(null)).toBeNull();
    expect(await qrContentToDataUrl("")).toBeNull();
    expect(await qrContentToDataUrl("short")).toBeNull();
    expect(
      await qrContentToDataUrl("A".repeat(MAX_QR_CONTENT_LENGTH + 1)),
    ).toBeNull();
  });
});
