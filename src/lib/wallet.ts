import { z } from "zod";

/** Business wallet recharge limits per transaction (owner's rule, 2 Jan 2027): ₹100 to ₹50,000. The database enforces the same bounds. */
export const WALLET_MIN_TOPUP_PAISE = 10_000;
export const WALLET_MAX_TOPUP_PAISE = 5_000_000;

export const walletTopupSchema = z.object({
  amountPaise: z.number().int().min(WALLET_MIN_TOPUP_PAISE, "The smallest recharge is ₹100").max(WALLET_MAX_TOPUP_PAISE, "The largest recharge is ₹50,000"),
});

/** What the browser needs to open the Razorpay payment sheet for one wallet recharge. */
export interface WalletTopupCheckout { topupId: string; keyId: string; rzpOrderId: string; amount: number; currency: string; name: string; phone: string }

/** Result of crediting a confirmed recharge. A repeated confirmation reports alreadyProcessed and credits nothing. */
export interface WalletCredit { credited: boolean; alreadyProcessed: boolean; balancePaise: number }
