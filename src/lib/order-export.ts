import type { Tables } from "@/integrations/supabase/types";
import { ORDER_KIND_LABEL, describeJars, emptiesExpected, orderKind, refillCount } from "./order-jars";

type ExportOrder = Pick<Tables<"orders">, "order_number" | "customer_name" | "phone" | "address" | "locality" | "pin_code" | "landmark" | "quantity" | "new_jar_quantity" | "new_jar_unit_price_paise" | "total_paise" | "status" | "delivery_date" | "payment_status">;

export const EXPORT_HEADERS = [
  "Order Number", "Customer ID", "Customer Name", "Customer Contact Number", "Complete Delivery Address", "Locality / Area", "PIN Code",
  "Residential or Business Customer", "Order Type", "Products Ordered", "Quantity", "Water Refills", "New Jars", "Empty Jars to Collect", "New Jar Charges", "Total Order Amount", "Payment Status", "Order Status",
  "Delivery Date", "Special Delivery Instructions",
] as const;
export const EXPORT_COLUMN_WIDTHS = [14, 14, 26, 20, 48, 18, 10, 20, 20, 34, 10, 14, 10, 20, 16, 16, 18, 14, 20, 30];

const STATUS_LABEL: Record<string, string> = { placed: "Scheduled", out_for_delivery: "On the way", delivered: "Delivered", cancelled: "Cancelled" };
const TYPE_LABEL: Record<string, string> = { residential: "Residential", business: "Business" };

function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** e.g. Kolahai_Orders_16_December_2026.xlsx */
export function exportFileName(date: string | null): string {
  return `Kolahai_Orders_${date ? longDate(date).replaceAll(" ", "_") : "Without_Delivery_Date"}.xlsx`;
}

/** Orders to deliver first, cancelled ones at the bottom; order numbers keep their order within each group. */
export function exportOrder<T extends { status: string }>(orders: readonly T[]): T[] {
  return [...orders.filter((o) => o.status !== "cancelled"), ...orders.filter((o) => o.status === "cancelled")];
}

/** One spreadsheet row per order, from the address saved on the order itself. Delivery instructions are not collected, so that cell stays blank. */
export function exportRow(order: ExportOrder, customerType: string | null, customerNumber = ""): (string | number)[] {
  return [
    order.order_number,
    customerNumber,
    order.customer_name,
    order.phone,
    order.landmark ? `${order.address}, near ${order.landmark}` : order.address,
    order.locality,
    order.pin_code,
    TYPE_LABEL[customerType ?? ""] ?? "",
    ORDER_KIND_LABEL[orderKind(order)],
    describeJars(order),
    order.quantity,
    refillCount(order),
    order.new_jar_quantity,
    emptiesExpected(order),
    (order.new_jar_quantity * order.new_jar_unit_price_paise) / 100,
    order.total_paise / 100,
    order.payment_status === "paid" ? "Paid online" : order.payment_status === "refund_due" ? "Refund due" : order.payment_status === "refunded" ? "Refunded" : order.status === "delivered" ? "Paid to driver" : "Pay on delivery",
    STATUS_LABEL[order.status] ?? order.status,
    order.delivery_date ? longDate(order.delivery_date) : "",
    "",
  ];
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
