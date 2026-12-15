import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, Save, Trash2, Upload } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { deliverySettingsQuery } from "@/lib/delivery-queries";
import { JAR_PRICE_PAISE, MAX_NEW_JAR_PRICE_PAISE, formatRupees } from "@/lib/pricing";
import { waterQualityReportsQuery } from "@/lib/profile-queries";
import { deleteWaterQualityReport, uploadWaterQualityReport } from "@/lib/water-quality.functions";

export function BusinessSettings() {
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const queryClient = useQueryClient();
  const [fssai, setFssai] = useState(settings.fssai_license_number);
  const [phone, setPhone] = useState(settings.customer_support_phone);
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("save_business_settings", { _fssai: fssai, _phone: phone });
      if (error) throw new Error("Couldn't save the business details.");
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["delivery-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["public-business-settings"] }),
      ]);
      toast.success("Business details saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section>
      <h2 className="text-lg font-semibold">Homepage business details</h2>
      <p className="mt-1 text-sm text-muted-foreground">Shown to every visitor on the homepage.</p>
      <form className="mt-4 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <div>
          <Label htmlFor="fssai-number">FSSAI license number</Label>
          <Input id="fssai-number" maxLength={50} inputMode="numeric" value={fssai} onChange={(e) => setFssai(e.target.value)} className="mt-1.5 h-11" />
        </div>
        <div>
          <Label htmlFor="support-phone">Customer support number</Label>
          <Input id="support-phone" type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5 h-11" />
        </div>
        <Button type="submit" disabled={save.isPending}><Save />Save business details</Button>
      </form>
    </section>
  );
}

/** The admin's selling price for a new empty jar; leaving it empty stops offering new jars. */
export function NewJarPriceSettings() {
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const queryClient = useQueryClient();
  const [rupees, setRupees] = useState(settings.new_jar_price_paise ? String(settings.new_jar_price_paise / 100) : "");
  const save = useMutation({
    mutationFn: async () => {
      const text = rupees.trim();
      const paise = text === "" ? null : Math.round(Number(text) * 100);
      if (paise !== null && (!Number.isFinite(paise) || paise <= 0 || paise > MAX_NEW_JAR_PRICE_PAISE)) throw new Error("Enter a price between ₹1 and ₹10,000, or leave it empty.");
      // The database accepts no price (new jars not offered) although the generated type marks it required.
      const { error } = await supabase.rpc("save_new_jar_price", { _price_paise: paise ?? (null as unknown as number) });
      if (error) throw new Error("Couldn't save the new jar price.");
      return paise;
    },
    onSuccess: async (paise) => {
      await queryClient.invalidateQueries({ queryKey: ["delivery-settings"] });
      toast.success(paise ? `New jar price saved: ${formatRupees(paise)}.` : "New jars are no longer offered to customers.");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <section>
      <h2 className="text-lg font-semibold">New jar price</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Charged for each new 20 L jar, on top of the {formatRupees(JAR_PRICE_PAISE)} water. Applies to new orders only; earlier orders keep the price they were placed at. Leave it empty to stop offering new jars.
      </p>
      <form className="mt-4 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <div>
          <Label htmlFor="new-jar-price">Selling price of one new jar (₹)</Label>
          <Input id="new-jar-price" inputMode="decimal" maxLength={8} placeholder="Not offered" value={rupees} onChange={(e) => setRupees(e.target.value.replace(/[^0-9.]/g, ""))} className="mt-1.5 h-11" />
        </div>
        <Button type="submit" disabled={save.isPending}><Save />Save new jar price</Button>
      </form>
    </section>
  );
}

export function ReportManager() {
  const { data: reports } = useSuspenseQuery(waterQualityReportsQuery);
  const queryClient = useQueryClient();
  const upload = useServerFn(uploadWaterQualityReport);
  const [date, setDate] = useState("");
  const [lab, setLab] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [publish, setPublish] = useState(true);
  const [formKey, setFormKey] = useState(0);
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["water-quality-reports"] }),
    queryClient.invalidateQueries({ queryKey: ["public-water-quality-report"] }),
  ]);
  const send = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a PDF report.");
      const form = new FormData();
      form.set("file", file);
      form.set("reportDate", date);
      form.set("laboratoryName", lab);
      form.set("publish", String(publish));
      const result = await upload({ data: form });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: async (result) => {
      setDate(""); setLab(""); setFile(null); setFormKey((k) => k + 1);
      await refresh();
      if (result.warning) toast.warning(result.warning);
      else toast.success(publish ? "Report uploaded and published." : "Report saved to the archive.");
    },
    onError: (e) => toast.error(e.message),
  });
  const publishOne = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("publish_water_quality_report", { _id: id });
      if (error || !data) throw new Error("Couldn't publish this report.");
    },
    onSuccess: async () => { await refresh(); toast.success("This report is now shown to customers."); },
    onError: (e) => toast.error(e.message),
  });
  const removeReport = useServerFn(deleteWaterQualityReport);
  const removeOne = useMutation({
    mutationFn: async (id: string) => {
      const result = await removeReport({ data: { id } });
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: async () => { await refresh(); toast.success("Report removed."); },
    onError: (e) => toast.error(e.message),
  });
  function view(path: string) {
    // Open the tab during the click; the private link arrives a moment later.
    const tab = window.open("", "_blank");
    void supabase.storage.from("water-quality-reports").createSignedUrl(path, 60).then(({ data, error }) => {
      if (error || !data) { tab?.close(); toast.error("Couldn't open this report."); return; }
      if (tab) tab.location.href = data.signedUrl;
    });
  }
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold">Upload a lab test report</h2>
        <p className="mt-1 text-sm text-muted-foreground">PDF only, up to 10 MB. Publishing replaces the report customers see; older reports stay in the archive.</p>
        <form key={formKey} className="mt-4 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); send.mutate(); }}>
          <div><Label htmlFor="report-date">Report date</Label><Input id="report-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="mt-1.5 h-11" /></div>
          <div><Label htmlFor="report-lab">Laboratory name</Label><Input id="report-lab" required minLength={2} maxLength={160} value={lab} onChange={(e) => setLab(e.target.value)} className="mt-1.5 h-11" /></div>
          <div><Label htmlFor="report-file">Report PDF</Label><Input id="report-file" type="file" accept="application/pdf" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1.5 h-11" /></div>
          <div className="flex items-center gap-2"><Switch id="report-publish" checked={publish} onCheckedChange={setPublish} /><Label htmlFor="report-publish">Publish to customers now</Label></div>
          <Button type="submit" disabled={send.isPending}><Upload />{send.isPending ? "Uploading…" : "Upload report"}</Button>
        </form>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Report archive</h2>
        {reports.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No reports uploaded yet.</p> : (
          <ul className="mt-3 space-y-3">
            {reports.map((r) => (
              <li key={r.id} className="rounded-lg border border-border bg-card p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{r.laboratory_name}</p>
                    <p className="text-sm text-muted-foreground">{formatDeliveryDate(r.report_date)}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.original_filename}</p>
                  </div>
                  <span className={r.published ? "rounded-full bg-success px-2.5 py-0.5 text-xs font-semibold text-primary-foreground" : "rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"}>
                    {r.published ? "Published" : "Archived"}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => view(r.file_path)}><Eye />View PDF</Button>
                  {!r.published ? <Button type="button" size="sm" disabled={publishOne.isPending} onClick={() => publishOne.mutate(r.id)}>Publish this report</Button> : null}
                  <AlertDialog>
                    <AlertDialogTrigger asChild><Button type="button" size="sm" variant="ghost" disabled={removeOne.isPending}><Trash2 />Remove</Button></AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader><AlertDialogTitle>Remove this report?</AlertDialogTitle><AlertDialogDescription>{r.published ? "Customers will stop seeing a report until you publish another one. " : ""}The PDF is deleted permanently.</AlertDialogDescription></AlertDialogHeader>
                      <AlertDialogFooter><AlertDialogCancel>Keep report</AlertDialogCancel><AlertDialogAction onClick={() => removeOne.mutate(r.id)}>Remove report</AlertDialogAction></AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
