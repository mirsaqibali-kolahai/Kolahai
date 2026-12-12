import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { primaryRole } from "@/lib/roles";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];

export interface AuthState {
  user: { id: string; email: string } | null;
  roles: AppRole[];
}

export const authQueryOptions = queryOptions({
  queryKey: ["auth"],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<AuthState> => {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return { user: null, roles: [] };
    // Grants the owner role to the first account and the driver role to approved emails.
    await supabase.rpc("claim_roles");
    const { data: rows } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    return {
      user: { id: user.id, email: user.email ?? "" },
      roles: (rows ?? []).map((r) => r.role),
    };
  },
});

export function useAuth() {
  const { data, isPending } = useQuery(authQueryOptions);
  const roles = data?.roles ?? [];
  return {
    user: data?.user ?? null,
    isLoading: isPending,
    /** Null while signed out; otherwise the one area of the app this account uses. */
    role: data?.user ? primaryRole(roles) : null,
  };
}
