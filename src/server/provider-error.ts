export const BINDERPAY_NOT_CONFIGURED = "BINDERPAY_NOT_CONFIGURED";

export class ProviderError extends Error {
  code: string;
  providerCode?: string;

  constructor(code: string, message: string, providerCode?: string) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.providerCode = providerCode;
  }
}