import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAccountDoor } from "@/hooks/use-account-door";
import { doorMismatch, markDoor, takeDoor, type AccountDoor } from "@/lib/account-door";

type Auth = { user: { id: string; email: string } | null; role: "customer" | "admin" | null; isLoading: boolean };
const state = vi.hoisted(() => ({ auth: { user: null, role: null, isLoading: false } as Auth, type: null as string | null, readFails: false, signOut: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => state.auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { signOut: state.signOut },
  from: () => ({ select: () => ({ eq: () => ({ single: async () => state.readFails ? { data: null, error: { message: "offline" } } : { data: { customer_type: state.type }, error: null } }) }) }),
} }));

function Door({ door }: { door: AccountDoor }) {
  const { ready, refusal } = useAccountDoor(door);
  return <div><span data-testid="ready">{String(ready)}</span><span data-testid="refusal">{refusal}</span></div>;
}
const client = new QueryClient();
const view = (door: AccountDoor) => <QueryClientProvider client={client}><Door door={door} /></QueryClientProvider>;
/** Opens the screen signed out, then signs in on it, as a customer entering a code does. */
function signInThrough(door: AccountDoor, type: string | null) {
  state.type = type;
  const page = render(view(door));
  state.auth = { user: { id: "u1", email: "a@example.com" }, role: "customer", isLoading: false };
  page.rerender(view(door));
}
beforeEach(() => { vi.clearAllMocks(); state.auth = { user: null, role: null, isLoading: false }; state.type = null; state.readFails = false; state.signOut.mockResolvedValue({ error: null }); window.localStorage.clear(); });
afterEach(cleanup);

describe("one email, one account type", () => {
  it("decides by the saved account type, whichever screen was used", () => {
    expect(doorMismatch("residential", "business")).toMatch(/business account/);
    expect(doorMismatch("business", "residential")).toMatch(/residential customer account/);
    expect(doorMismatch("residential", "residential")).toBeNull();
    expect(doorMismatch("business", "business")).toBeNull();
    expect(doorMismatch("residential", null)).toBeNull();
  });
  it("signs a business email out of Customer login", async () => {
    signInThrough("residential", "business");
    await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("refusal")).toHaveTextContent("Business sign in");
    expect(screen.getByTestId("ready")).toHaveTextContent("false");
  });
  it("signs a residential email out of Business sign in and registration", async () => {
    signInThrough("business", "residential");
    await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("refusal")).toHaveTextContent("different email");
    expect(screen.getByTestId("ready")).toHaveTextContent("false");
  });
  it("lets each account type in through its own screen", async () => {
    signInThrough("business", "business");
    await waitFor(() => expect(screen.getByTestId("ready")).toHaveTextContent("true"));
    cleanup(); state.auth = { user: null, role: null, isLoading: false };
    signInThrough("residential", "residential");
    await waitFor(() => expect(screen.getByTestId("ready")).toHaveTextContent("true"));
    expect(state.signOut).not.toHaveBeenCalled();
  });
  it("does not let anyone in when the account type cannot be read", async () => {
    state.readFails = true;
    signInThrough("residential", "residential");
    await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("ready")).toHaveTextContent("false");
  });
  it("checks a Google sign-in that returns to Customer login", async () => {
    markDoor("residential");
    state.type = "business";
    state.auth = { user: { id: "u1", email: "a@example.com" }, role: "customer", isLoading: false };
    render(view("residential"));
    await waitFor(() => expect(state.signOut).toHaveBeenCalledTimes(1));
  });
  it("forgets a sign-in started at the other screen or too long ago", () => {
    markDoor("residential");
    expect(takeDoor("business")).toBe(false);
    expect(takeDoor("residential")).toBe(false);
    window.localStorage.setItem("kolahai-sign-in-door", JSON.stringify({ door: "residential", at: Date.now() - 31 * 60 * 1000 }));
    expect(takeDoor("residential")).toBe(false);
  });
  it("leaves an account that was already signed in alone", async () => {
    state.type = "business";
    state.auth = { user: { id: "u1", email: "a@example.com" }, role: "customer", isLoading: false };
    render(view("residential"));
    await waitFor(() => expect(screen.getByTestId("ready")).toHaveTextContent("true"));
    expect(state.signOut).not.toHaveBeenCalled();
  });
});
