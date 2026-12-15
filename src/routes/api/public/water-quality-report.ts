import { createFileRoute } from "@tanstack/react-router";

// Public by design: serves only the single report the admin has published.
export const Route = createFileRoute("/api/public/water-quality-report")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: report, error } = await supabaseAdmin
          .from("water_quality_reports")
          .select("file_path,report_date")
          .eq("published", true)
          .maybeSingle();
        if (error) return new Response("Report unavailable", { status: 500 });
        if (!report) return new Response("No report published", { status: 404 });
        const { data: file, error: fileError } = await supabaseAdmin.storage
          .from("water-quality-reports")
          .download(report.file_path);
        if (fileError || !file) return new Response("Report unavailable", { status: 500 });
        const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
        return new Response(await file.arrayBuffer(), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `${disposition}; filename="kolahai-blu-water-report-${report.report_date}.pdf"`,
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
