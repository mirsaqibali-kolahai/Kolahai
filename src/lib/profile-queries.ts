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
