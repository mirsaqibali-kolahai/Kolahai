import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Download, ExternalLink, FlaskConical } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { latestWaterQualityReportQuery } from "@/lib/public-content-queries";

const title = "Water quality & lab test report — Kolahai Blu";
const description = "View and download the latest laboratory water test report for Kolahai Blu 20 litre jars.";
const REPORT_URL = "/api/public/water-quality-report";

export const Route = createFileRoute("/water-quality")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => {
    void context.queryClient.ensureQueryData(latestWaterQualityReportQuery);
  },
  component: WaterQualityPage,
  errorComponent: (props) => <AppShell><RouteError {...props} /></AppShell>,
  notFoundComponent: () => <AppShell><RouteNotFound /></AppShell>,
});

function WaterQualityPage() {
  const { data: report } = useSuspenseQuery(latestWaterQualityReportQuery);
  return (
    <AppShell>
      <section className="pt-4">
        <span className="bg-lake shadow-float flex size-14 items-center justify-center rounded-2xl text-primary-foreground">
          <FlaskConical className="size-7" />
        </span>
        <h1 className="mt-4 text-3xl font-bold">Water quality &amp; lab test report</h1>
        <p className="mt-2 text-muted-foreground">
          Every Kolahai Blu jar is filled from water tested by an independent laboratory. This is our latest report.
        </p>
        {report ? (
          <>
            <dl className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-card p-4">
                <dt className="text-xs text-muted-foreground">Report date</dt>
                <dd className="mt-1 font-semibold">{formatDeliveryDate(report.report_date)}</dd>
              </div>
              <div className="min-w-0 rounded-xl border border-border bg-card p-4">
                <dt className="text-xs text-muted-foreground">Laboratory</dt>
                <dd className="mt-1 font-semibold break-words">{report.laboratory_name}</dd>
              </div>
            </dl>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button asChild className="h-12">
                <a href={REPORT_URL} target="_blank" rel="noreferrer"><ExternalLink />View report</a>
              </Button>
              <Button asChild variant="outline" className="h-12">
                <a href={`${REPORT_URL}?download=1`} download><Download />Download PDF</a>
              </Button>
            </div>
            <iframe
              key={report.id}
              title="Latest water quality laboratory report"
              src={REPORT_URL}
              className="mt-4 hidden h-[70vh] w-full rounded-xl border border-border sm:block"
            />
          </>
        ) : (
          <p className="mt-6 rounded-xl bg-secondary p-4 text-secondary-foreground">
            The latest laboratory report will be published here soon.
          </p>
        )}
        <Button asChild variant="link" className="mt-6 px-0">
          <Link to="/">Back to home</Link>
        </Button>
      </section>
    </AppShell>
  );
}
