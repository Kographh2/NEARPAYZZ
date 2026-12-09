export type ActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
} | null;

export type SecretActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
  secret?: string | null;
} | null;

export type ServerAction = (
  state: ActionResult,
  formData: FormData,
) => Promise<ActionResult>;
