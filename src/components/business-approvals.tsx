import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Check, MailWarning, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { businessApprovalsQuery, emailNeedsRetry, type BusinessRegistration } from "@/lib/business-approval-queries";
import { decideBusinessAccount, retryBusinessApprovalEmail } from "@/lib/business-approvals.functions";

const STATUS_LABEL = { pending_approval: "Waiting for your decision", approved: "Approved", rejected: "Rejected" } as const;
const STATUS_STYLE = { pending_approval: "bg-accent text-accent-foreground", approved: "bg-success-soft text-foreground", rejected: "bg-destructive/10 text-destructive" } as const;

function longDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

export function BusinessApprovals() {
  const { data: registrations } = useSuspenseQuery(businessApprovalsQuery);
  const client = useQueryClient();
  const decide = useServerFn(decideBusinessAccount);
  const retry = useServerFn(retryBusinessApprovalEmail);
  const [rejecting, setRejecting] = useState<BusinessRegistration | null>(null);
  const [reason, setReason] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["business-approvals"] });
  const decision = useMutation({
    mutationFn: async (input: { userId: string; decision: "approved" | "rejected"; reason: string }) => {
      const result = await decide({ data: input });
      if (!result.ok) throw new Error(result.error);
      return { ...result, decision: input.decision };
    },
    onSuccess: async (result) => {
      setRejecting(null); setReason("");
      await refresh();
      const saved = result.decision === "approved" ? "Business account approved." : "Business registration rejected.";
      if (result.emailSent) toast.success(`${saved} The customer has been emailed.`);
      else toast.warning(`${saved} The email to the customer was not sent: ${result.emailError || "please retry."}`);
    },
    onError: async (e) => { await refresh(); toast.error(e.message); },
  });
  const resend = useMutation({
    mutationFn: async (notificationId: string) => {
      const result = await retry({ data: { notificationId } });
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: async (result) => {
      await refresh();
      if (result.sent) toast.success("Email sent to the customer.");
      else toast.warning(`The email was still not sent: ${result.error || "please try again later."}`);
    },
    onError: (e) => toast.error(e.message),
  });
  const busy = decision.isPending || resend.isPending;
  const waiting = registrations.filter((r) => r.status === "pending_approval");
  const decided = registrations.filter((r) => r.status !== "pending_approval");

  const card = (r: BusinessRegistration) => (
    <li key={r.userId} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="break-words text-lg font-semibold">{r.businessName || "Business name not given"}</p>
          <p className="text-sm text-muted-foreground">Customer ID {r.customerNumber}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div><dt className="inline text-muted-foreground">Contact person: </dt><dd className="inline font-medium">{r.contactName || "—"}</dd></div>
        <div><dt className="inline text-muted-foreground">Phone: </dt><dd className="inline">{r.phone ? <a className="font-medium text-primary" href={`tel:+91${r.phone}`}>{r.phone}</a> : "—"}</dd></div>
        <div className="min-w-0"><dt className="inline text-muted-foreground">Email: </dt><dd className="inline break-all font-medium">{r.email || "—"}</dd></div>
        <div><dt className="inline text-muted-foreground">GST number: </dt><dd className="inline font-medium">{r.gstNumber || "Not given"}</dd></div>
        <div><dt className="inline text-muted-foreground">Jars per month: </dt><dd className="inline font-medium">{r.monthlyConsumption ?? "Not given"}</dd></div>
        <div className="sm:col-span-2"><dt className="inline text-muted-foreground">Address: </dt><dd className="inline">{r.address || "—"}</dd></div>
      </dl>
      {r.decidedAt ? <p className="mt-3 text-sm text-muted-foreground">{r.status === "approved" ? "Approved" : "Rejected"} on {longDate(r.decidedAt)}{r.status === "rejected" && r.reason ? ` · Reason: ${r.reason}` : ""}</p> : null}
      {r.notice ? <p className={`mt-2 flex items-start gap-2 text-sm ${emailNeedsRetry(r) ? "text-destructive" : "text-muted-foreground"}`}>
        {emailNeedsRetry(r) ? <MailWarning className="mt-0.5 size-4 shrink-0" /> : null}
        <span>{r.notice.status === "sent" ? "Decision email sent to the customer." : `Decision email not sent${r.notice.attempts ? ` (${r.notice.attempts} ${r.notice.attempts === 1 ? "try" : "tries"})` : ""}${r.notice.error ? `: ${r.notice.error}` : "."}`}</span>
      </p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {r.status !== "approved" ? <Button size="sm" disabled={busy} onClick={() => decision.mutate({ userId: r.userId, decision: "approved", reason: "" })}><Check />{r.status === "rejected" ? "Approve instead" : "Accept"}</Button> : null}
        {r.status !== "rejected" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => { setReason(""); setRejecting(r); }}><X />{r.status === "approved" ? "Withdraw approval" : "Reject"}</Button> : null}
        {r.notice && emailNeedsRetry(r) ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (r.notice) resend.mutate(r.notice.id); }}><RotateCcw />Retry email</Button> : null}
      </div>
    </li>
  );

  return <div className="space-y-6">
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Building2 className="text-primary" />Business Account Approvals</h2>
      <p className="mt-2 text-sm text-muted-foreground">Every business registration waits here for your decision. Until you accept it, a business cannot see business prices, use a wallet or place orders. Home customers are not affected.</p>
    </section>
    <section>
      <h3 className="text-lg font-semibold">Waiting for your decision ({waiting.length})</h3>
      {waiting.length ? <ul className="mt-3 space-y-3">{waiting.map(card)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No business registrations are waiting.</p>}
    </section>
    <section>
      <h3 className="text-lg font-semibold">Decided ({decided.length})</h3>
      {decided.length ? <ul className="mt-3 space-y-3">{decided.map(card)}</ul> : <p className="mt-2 text-sm text-muted-foreground">You have not decided any business registration yet.</p>}
    </section>
    <AlertDialog open={rejecting !== null} onOpenChange={(value) => { if (!value && !decision.isPending) setRejecting(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{rejecting?.status === "approved" ? "Withdraw approval for" : "Reject"} {rejecting?.businessName || "this business"}?</AlertDialogTitle>
          <AlertDialogDescription>The business will not be able to see business prices, use a wallet or place orders. You can approve it later.</AlertDialogDescription>
        </AlertDialogHeader>
        <div><Label htmlFor="reject-reason">Reason (optional)</Label><Input id="reject-reason" className="mt-1.5 h-11" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: documents incomplete" /><p className="mt-1 text-xs text-muted-foreground">The reason is saved with your decision and included in the email to the customer.</p></div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={decision.isPending}>Go back</AlertDialogCancel>
          <Button variant="destructive" disabled={decision.isPending} onClick={() => { if (rejecting) decision.mutate({ userId: rejecting.userId, decision: "rejected", reason: reason.trim() }); }}>{decision.isPending ? "Saving…" : "Reject registration"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
