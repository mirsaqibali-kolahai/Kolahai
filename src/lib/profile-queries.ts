import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const myProfileQuery = (userId: string) =>
  queryOptions({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("user_id", userId).single();
      if (error) throw error;
      return data;
    },
  });

/** Permanent Customer IDs (KC-000001) for the given accounts, keyed by account; the admin can read everyone's. */
export const customerNumbersQuery = (userIds: readonly string[]) => {
  const ids = [...new Set(userIds)].sort();
  return queryOptions({
    queryKey: ["customer-numbers", ids],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const numbers: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from("profiles").select("user_id,customer_number").in("user_id", ids.slice(i, i + 200));
        if (error) throw error;
        for (const p of data) numbers[p.user_id] = p.customer_number;
      }
      return numbers;
    },
  });
};

export const waterQualityReportsQuery = queryOptions({
  queryKey: ["water-quality-reports", "admin"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("water_quality_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data;
  },
});
