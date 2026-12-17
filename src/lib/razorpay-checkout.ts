import type { CheckoutDetails } from "./payments";

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: { error?: { description?: string } }) => void): void;
}
interface RazorpayOptions {
  key: string; order_id: string; amount: number; currency: string; name: string; description: string;
  prefill: { name: string; contact: string };
  theme: { color: string };
  handler: () => void;
  modal: { ondismiss: () => void };
}
declare global {
  interface Window { Razorpay?: new (options: RazorpayOptions) => RazorpayInstance }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new Error("The payment screen could not load.")); };
    document.head.appendChild(script);
  });
}

/** Opens the Razorpay payment sheet and resolves when it closes, paid or not; the server decides which. */
export async function openCheckout(checkout: CheckoutDetails, onFailed: (message: string) => void): Promise<void> {
  await loadCheckout();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("The payment screen could not load.");
  await new Promise<void>((resolve) => {
    const sheet = new Razorpay({
      key: checkout.keyId, order_id: checkout.rzpOrderId, amount: checkout.amount, currency: checkout.currency,
      name: "Kolahai Blu", description: `Order ${checkout.orderNumber}`,
      prefill: { name: checkout.name, contact: `+91${checkout.phone}` },
      theme: { color: "#087ECA" },
      handler: () => resolve(),
      modal: { ondismiss: () => resolve() },
    });
    sheet.on("payment.failed", (response) => onFailed(response.error?.description ?? "The payment did not go through."));
    sheet.open();
  });
}
