/** Plain wording for a failed request to email a sign-in code. */
export function codeSendError(error: { status?: number | undefined; code?: string | undefined; message?: string | undefined }, allowNew: boolean): string {
  const code = error.code ?? "";
  const message = error.message ?? "";
  if (error.status === 429 || code.includes("rate_limit")) return "Too many codes were requested. Please wait a few minutes and try again.";
  if (!allowNew && (code === "otp_disabled" || code === "signup_disabled" || code === "user_not_found" || /signups? not allowed/i.test(message))) return "No account was found for this email. Register first, or check the address.";
  if (code === "email_address_invalid" || code === "validation_failed" || /invalid/i.test(message)) return "This email address was not accepted. Check it or use a different address.";
  return message ? `We couldn't send the code: ${message}` : "We couldn't send the code. Please try again.";
}
export const CODE_PATTERN = /^\d{6,8}$/;
