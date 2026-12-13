import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/delivery-routes")({
  server: { handlers: { POST: async ({ request }) => {
    const failure = await authenticateCronRequest(request);
    if (failure) return failure;
    const parsed = z.object({ kind: z.literal("daily") }).strict().safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid job" }, { status: 400 });
    try {
      const { generateDailyRoutes } = await import("@/lib/delivery-generation.server");
      await generateDailyRoutes();
      return Response.json({ success: true });
    } catch (error) {
      console.error("Daily delivery preparation failed", error instanceof Error ? error.message : "Unknown error");
      return Response.json({ success: false }, { status: 500 });
    }
  } } },
});