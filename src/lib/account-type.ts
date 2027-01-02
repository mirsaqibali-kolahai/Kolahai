/** One email holds one account type; shown when an account is asked to act as the other type. */
export const TYPE_LOCKED = {
  business: "This email is registered as a business account. Please use Business sign in.",
  residential: "This email is already a residential customer account. Use Customer login, or register your business with a different email.",
} as const;
