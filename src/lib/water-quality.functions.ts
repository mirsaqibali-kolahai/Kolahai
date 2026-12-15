import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uploadMetadataSchema = z.object({
  reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the report date"),
  laboratoryName: z.string().trim().min(2, "Enter the laboratory name").max(160),
  publish: z.boolean(),
});

type UploadInput = z.infer<typeof uploadMetadataSchema> & { file: File };
type UploadResult = { ok: true; warning: string | null } | { ok: false; error: string };

export const uploadWaterQualityReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data): UploadInput => {
    if (!(data instanceof FormData)) throw new Error("Invalid report upload");
    const file = data.get("file");
    if (!(file instanceof File)) throw new Error("Choose a PDF report");
    return {
      file,
      ...uploadMetadataSchema.parse({
        reportDate: data.get("reportDate"),
        laboratoryName: data.get("laboratoryName"),
        publish: data.get("publish") === "true",
      }),
    };
  })
  .handler(async ({ data, context }): Promise<UploadResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !isAdmin) return { ok: false, error: "Only the admin can upload reports." };
    if (data.file.type !== "application/pdf" || data.file.size === 0 || data.file.size > 10 * 1024 * 1024) {
      return { ok: false, error: "Choose a non-empty PDF no larger than 10 MB." };
    }
    const signature = new TextDecoder().decode(await data.file.slice(0, 5).arrayBuffer());
    if (signature !== "%PDF-") return { ok: false, error: "This file is not a valid PDF." };

    const reportId = crypto.randomUUID();
    const filePath = `${reportId}.pdf`;
    const originalFilename = data.file.name.split(/[\\/]/).pop()?.slice(0, 160) || "water-quality-report.pdf";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: uploadError } = await supabaseAdmin.storage
      .from("water-quality-reports")
      .upload(filePath, data.file, { contentType: "application/pdf", upsert: false });
    if (uploadError) {
      console.error("Water report storage upload failed", uploadError);
      return { ok: false, error: "The PDF couldn't be uploaded. Please try again." };
    }

    const { error: insertError } = await supabaseAdmin.from("water_quality_reports").insert({
      id: reportId,
      report_date: data.reportDate,
      laboratory_name: data.laboratoryName,
      file_path: filePath,
      original_filename: originalFilename,
      published: false,
      uploaded_by: context.userId,
    });
    if (insertError) {
      console.error("Water report row creation failed", insertError);
      await supabaseAdmin.storage.from("water-quality-reports").remove([filePath]);
      return { ok: false, error: "The report couldn't be saved. Please try again." };
    }

    if (data.publish) {
      const { data: published, error: publishError } = await context.supabase.rpc("publish_water_quality_report", { _id: reportId });
      if (publishError || !published) {
        return { ok: true, warning: "Report uploaded, but not published. Use Publish in the archive." };
      }
    }
    return { ok: true, warning: null };
  });

export const deleteWaterQualityReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !isAdmin) return { ok: false, error: "Only the admin can remove reports." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: report, error } = await supabaseAdmin
      .from("water_quality_reports")
      .delete()
      .eq("id", data.id)
      .select("file_path")
      .maybeSingle();
    if (error || !report) return { ok: false, error: "This report couldn't be removed. Refresh and try again." };
    const { error: fileError } = await supabaseAdmin.storage.from("water-quality-reports").remove([report.file_path]);
    if (fileError) console.error("Removing report file failed", fileError);
    return { ok: true };
  });
