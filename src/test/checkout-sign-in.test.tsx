import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CheckoutSignIn } from "@/components/checkout-sign-in";
const state = vi.hoisted(() => ({ auth: { user: null as { id: string; email: string } | null, role: null as "customer" | "admin" | null, isLoading: false }, profile: { customer_type: null as "residential" | null }, save: vi.fn(), send: vi.fn(), verify: vi.fn(), google: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => state.auth }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: state.google } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithOtp: state.send, verifyOtp: state.verify } } }));
vi.mock("@/lib/profile-queries", () => ({ myProfileQuery: (id: string) => ({ queryKey: ["profile", id], queryFn: async () => state.profile }) }));
vi.mock("@/lib/profile.functions", () => ({ saveCustomerProfile: state.save }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
function mount() {
  const ready = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CheckoutSignIn open onClose={vi.fn()} onReady={ready} name="Saqib Ali" phone="9622953994" address="Khunmoh, Srinagar" landmark="" /></QueryClientProvider>);
  return ready;
}
beforeEach(() => { state.auth = { user: null, role: null, isLoading: false }; state.profile = { customer_type: null }; vi.clearAllMocks(); state.send.mockResolvedValue({ error: null }); state.save.mockResolvedValue({ ok: true }); state.google.mockResolvedValue({ error: null, redirected: false }); });
afterEach(cleanup);
describe("checkout authentication", () => {
  it("verifies a code for the requested email without placing an order", async () => {
    state.verify.mockResolvedValue({ error: null });
    const ready = mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in email" }));
    fireEvent.change(await screen.findByLabelText("Email verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() => expect(state.verify).toHaveBeenCalledWith({ email: "customer@example.com", token: "123456", type: "email" }));
    expect(ready).not.toHaveBeenCalled();
  });
  it("keeps checkout open when the code is invalid or expired", async () => {
    state.verify.mockResolvedValue({ error: { status: 403 } });
    const ready = mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in email" }));
    fireEvent.change(await screen.findByLabelText("Email verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid or expired");
    expect(ready).not.toHaveBeenCalled();
  });
  it("requires a new email request when the recipient is changed", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in email" }));
    await screen.findByLabelText("Email verification code");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "other@example.com" } });
    expect(screen.queryByLabelText("Email verification code")).toBeNull();
    expect(state.verify).not.toHaveBeenCalled();
  });
  it("sends a secure sign-in email without placing an order", async () => {
    const ready = mount();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in email" }));
    await screen.findByRole("button", { name: "Sign-in email sent" });
    expect(state.send).toHaveBeenCalledWith({ email: "customer@example.com", options: { emailRedirectTo: `${window.location.origin}/order`, shouldCreateUser: true } });
    expect(ready).not.toHaveBeenCalled();
  });
  it("does not give staff accounts customer checkout", async () => {
    state.auth = { user: { id: "staff", email: "staff@example.com" }, role: "admin", isLoading: false };
    const ready = mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("staff account");
    expect(screen.queryByRole("button", { name: "Confirm and place order" })).toBeNull();
    expect(ready).not.toHaveBeenCalled();
  });
  it("requires first-time customer type and saves details only after confirmation", async () => {
    state.auth = { user: { id: "customer", email: "customer@example.com" }, role: "customer", isLoading: false };
    const ready = mount();
    const residential = await screen.findByRole("button", { name: /^Residential$/ });
    expect(screen.getByRole("button", { name: "Confirm and place order" })).toBeDisabled();
    fireEvent.click(residential);
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm and place order" }));
    await waitFor(() => expect(ready).toHaveBeenCalledWith({ name: "Saqib Ali", phone: "9622953994" }));
    expect(state.save).toHaveBeenCalledWith({ data: expect.objectContaining({ customerType: "residential", customerName: "Saqib Ali", phone: "9622953994", address: "Khunmoh, Srinagar" }) });
  });
  it("does not repeat onboarding for an existing customer", async () => {
    state.auth = { user: { id: "customer", email: "customer@example.com" }, role: "customer", isLoading: false };
    state.profile = { customer_type: "residential" };
    const ready = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm and place order" }));
    expect(ready).toHaveBeenCalledWith({ name: "Saqib Ali", phone: "9622953994" });
    expect(state.save).not.toHaveBeenCalled();
  });
});
