import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Download, ExternalLink, FlaskConical } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageBanner } from "@/components/page-banner";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { EmptyState } from "@/components/empty-state";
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
      <section>
        <PageBanner
          icon={FlaskConical}
          eyebrow="Tested & trusted"
          title="Water quality & lab test report"
          text="Every Kolahai Blu jar is filled from water tested by an independent laboratory. This is our latest report."
        />
        {report ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-3xl bg-card p-4 shadow-card">
                <dt className="text-xs font-semibold text-muted-foreground">Report date</dt>
                <dd className="mt-1 font-semibold">{formatDeliveryDate(report.report_date)}</dd>
              </div>
              <div className="min-w-0 rounded-3xl bg-card p-4 shadow-card">
                <dt className="text-xs font-semibold text-muted-foreground">Laboratory</dt>
                <dd className="mt-1 font-semibold break-words">{report.laboratory_name}</dd>
              </div>
            </dl>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button asChild variant="sun" className="h-12 rounded-full">
                <a href={REPORT_URL} target="_blank" rel="noreferrer"><ExternalLink />View report</a>
              </Button>
              <Button asChild variant="outline" className="h-12 rounded-full">
                <a href={`${REPORT_URL}?download=1`} download><Download />Download PDF</a>
              </Button>
            </div>
            <iframe
              key={report.id}
              title="Latest water quality laboratory report"
              src={REPORT_URL}
              className="mt-4 hidden h-[70vh] w-full rounded-3xl border border-border bg-card shadow-card sm:block"
            />
          </>
        ) : (
          <div className="mt-4">
            <EmptyState icon={FlaskConical} title="Report coming soon" text="The latest laboratory report will be published here soon." />
          </div>
        )}
        <Button asChild variant="link" className="mt-6 px-0">
          <Link to="/">Back to home</Link>
        </Button>
      </section>
    </AppShell>
  );
}
