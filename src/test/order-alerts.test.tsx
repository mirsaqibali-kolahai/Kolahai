import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ callback: undefined as undefined | ((row: Record<string, unknown>) => void), chime: vi.fn(), enable: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("@/components/cycle-dashboard", () => ({ useOrdersLive: (callback: typeof state.callback) => { state.callback = callback; } }));
vi.mock("@/lib/order-chime", () => ({ playOrderChime: state.chime, enableOrderChime: state.enable }));
vi.mock("sonner", () => ({ toast: { success: state.toast, error: vi.fn() } }));
import { OrderAlerts } from "@/components/order-alerts";
const row = { id: "notice-1", order_number: "KB-TEST", quantity: 3, total_paise: 29700 };
beforeEach(() => { vi.clearAllMocks(); });
describe("new order dashboard alerts", () => {
  it("shows bookings before sound is enabled, and ignores duplicate inserts", () => {
    render(<OrderAlerts />);
    act(() => { state.callback?.(row); state.callback?.(row); });
    expect(screen.getByRole("status")).toHaveTextContent("KB-TEST");
    expect(state.toast).toHaveBeenCalledTimes(1);
    expect(state.chime).not.toHaveBeenCalled();
  });
  it("chimes only after explicit enabling and stays silent after muting", async () => {
    render(<OrderAlerts />);
    fireEvent.click(screen.getByRole("button", { name: "Enable chime" }));
    await screen.findByRole("button", { name: "Mute chime" });
    state.chime.mockClear();
    act(() => state.callback?.(row));
    expect(state.chime).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Mute chime" }));
    act(() => state.callback?.({ ...row, id: "notice-2" }));
    expect(state.chime).toHaveBeenCalledTimes(1);
  });
  it("ignores invalid events and allows dismissing the banner", () => {
    render(<OrderAlerts />);
    act(() => state.callback?.({ id: "invalid" }));
    expect(state.toast).not.toHaveBeenCalled();
    act(() => state.callback?.(row));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss alert" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
