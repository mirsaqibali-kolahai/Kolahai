import { queryOptions, useQuery } from "@tanstack/react-query";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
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
  staleTime: 0,
  queryFn: async (): Promise<AuthState> => {
    const { data, error } = await supabase.auth.getUser();
    // A dropped connection is not a sign-out: the saved session is still valid, so retry instead.
    if (error && isAuthRetryableFetchError(error)) throw error;
    if (error) return { user: null, roles: [] };
    const user = data.user;
    if (!user) return { user: null, roles: [] };
    // Claims only admin-approved driver roles; existing admin grants remain unchanged.
    const { error: claimError } = await supabase.rpc("claim_roles");
    if (claimError) throw claimError;
    const { data: rows, error: rolesError } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (rolesError) throw rolesError;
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
