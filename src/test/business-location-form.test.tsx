import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BusinessRegistration } from "@/components/business-registration";
import type { PickedLocation } from "@/components/location-picker";
const state = vi.hoisted(() => ({ send: vi.fn(), check: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ role: null, isLoading: false }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => children, useNavigate: () => vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/profile.functions", () => ({ checkBusinessLocation: state.check }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: unknown }) => children }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithOtp: state.send } } }));
// Test the business form's confirmation contract, not Maps rendering or API responses.
vi.mock("@/components/location-picker", () => ({ LocationPicker: ({ onConfirm, onCancel }: { onConfirm: (point: PickedLocation) => void; onCancel?: () => void }) => <div><button type="button" onClick={() => onConfirm({ lat: 34.08, lng: 74.8, address: "Rajbagh, Srinagar", locality: "Rajbagh", city: "Srinagar", pinCode: "190008", formattedAddress: "Rajbagh, Srinagar", placeId: null, components: [] })}>Confirm test pin</button>{onCancel ? <button type="button" onClick={onCancel}>Keep confirmed location</button> : null}</div> }));
function mount() {
  render(<QueryClientProvider client={new QueryClient()}><BusinessRegistration /></QueryClientProvider>);
  for (const [label, value] of [["Business / organisation name", "Hotel Dal View"], ["Contact person's name", "Bilal"], ["Mobile number", "9622953994"], ["Email address", "shop@example.com"]]) {
    fireEvent.change(screen.getByLabelText(label!), { target: { value } });
  }
}
beforeEach(() => { vi.clearAllMocks(); state.send.mockResolvedValue({ error: null }); state.check.mockResolvedValue({ ok: true }); });
afterEach(cleanup);
describe("business location confirmation", () => {
  it("does not send a code without a confirmed pin", () => {
    mount();
    expect(screen.getByRole("button", { name: "Register and send code" })).toBeDisabled();
    expect(screen.queryByLabelText("Business address")).toBeNull();
    expect(state.send).not.toHaveBeenCalled();
  });
  it("sends the confirmed pin and readable address with the email-only registration", async () => {
    mount(); fireEvent.click(screen.getByRole("button", { name: "Confirm test pin" }));
    fireEvent.click(screen.getByRole("button", { name: "Register and send code" }));
    await waitFor(() => expect(state.send).toHaveBeenCalledWith(expect.objectContaining({ email: "shop@example.com", options: expect.objectContaining({ data: { kolahai_business_registration: expect.objectContaining({ address: "Rajbagh, Srinagar", location: expect.objectContaining({ lat: 34.08, lng: 74.8 }) }) } }) })));
    expect(state.check).toHaveBeenCalledWith({ data: { lat: 34.08, lng: 74.8 } });
  });
  it("blocks submission while changing a previously confirmed pin", () => {
    mount(); fireEvent.click(screen.getByRole("button", { name: "Confirm test pin" }));
    fireEvent.click(screen.getByRole("button", { name: "Change business location" }));
    expect(screen.getByRole("button", { name: "Register and send code" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Keep confirmed location" }));
    expect(screen.getByRole("button", { name: "Register and send code" })).toBeEnabled();
  });
  it("refuses code sending when the area is no longer active", async () => {
    state.check.mockResolvedValue({ ok: false, error: "We don't deliver to this business location right now." });
    mount(); fireEvent.click(screen.getByRole("button", { name: "Confirm test pin" }));
    fireEvent.click(screen.getByRole("button", { name: "Register and send code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("don't deliver");
    expect(state.send).not.toHaveBeenCalled();
  });
});
