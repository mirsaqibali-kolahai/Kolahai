import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmailLogin } from "@/components/email-login";
import { codeSendError } from "@/lib/auth-errors";
const state = vi.hoisted(() => ({ send: vi.fn(), verify: vi.fn(), password: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithOtp: state.send, verifyOtp: state.verify, signInWithPassword: state.password } } }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => children }));
function mount(area: "customer" | "admin", allowRegistration = true) {
  render(<QueryClientProvider client={new QueryClient()}><EmailLogin area={area} allowRegistration={allowRegistration} /></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); state.send.mockResolvedValue({ error: null }); state.verify.mockResolvedValue({ error: null }); });
afterEach(cleanup);
describe("customer sign-in by email code", () => {
  it("asks customers for an email only and signs in with the emailed code", async () => {
    mount("customer");
    expect(screen.queryByLabelText("Password")).toBeNull();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in code" }));
    fireEvent.change(await screen.findByLabelText("Email verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() => expect(state.verify).toHaveBeenCalledWith({ email: "customer@example.com", token: "123456", type: "email" }));
    expect(state.send).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ shouldCreateUser: true }) }));
    expect(state.password).not.toHaveBeenCalled();
  });
  it("does not create accounts from the business sign-in form", async () => {
    mount("customer", false);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "shop@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in code" }));
    await waitFor(() => expect(state.send).toHaveBeenCalledWith(expect.objectContaining({ options: expect.objectContaining({ shouldCreateUser: false }) })));
  });
  it("shows why a code could not be sent", async () => {
    state.send.mockResolvedValue({ error: { status: 500, message: "Error sending magic link email" } });
    mount("customer");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "customer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send sign-in code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Error sending magic link email");
    expect(codeSendError({ status: 429 }, true)).toMatch(/wait a few minutes/);
    expect(codeSendError({ code: "otp_disabled" }, false)).toMatch(/No account was found/);
  });
  it("keeps password sign-in for staff", () => {
    mount("admin");
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });
});
