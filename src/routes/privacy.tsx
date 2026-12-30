import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageBanner } from "@/components/page-banner";
import { RouteError, RouteNotFound } from "@/components/route-states";

const title = "Privacy policy — Kolahai Blu";
const description = "How Kolahai Blu uses account, order, visit and advertising measurement data.";

export const Route = createFileRoute("/privacy")({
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
  component: PrivacyPage,
  errorComponent: (props) => <AppShell><RouteError {...props} /></AppShell>,
  notFoundComponent: () => <AppShell><RouteNotFound /></AppShell>,
});

function PrivacyPage() {
  return (
    <AppShell>
      <section className="pb-72">
        <PageBanner icon={ShieldCheck} eyebrow="Your information" title="Privacy policy" text="What Kolahai Blu records, why it is used, and the choices you have." />
        <div className="mt-5 grid gap-4 text-sm leading-6">
          <section className="rounded-3xl bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-bold">Orders and your account</h2>
            <p className="mt-2">We use your sign-in, contact and delivery details to create your account, fulfil orders, take payment, arrange refunds and support deliveries. Your saved address and order history stay in Kolahai's backend. We do not send your name, email address, phone number, delivery address, Customer ID or order number to Meta through website measurement.</p>
          </section>
          <section className="rounded-3xl bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-bold">Visit measurement</h2>
            <p className="mt-2">Lovable provides our visit analytics. Page visits are counted before an optional analytics choice; accepting analytics also allows click measurement. The hosting service sets a strictly necessary cookie that is not controlled by optional cookie settings.</p>
          </section>
          <section className="rounded-3xl bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-bold">Advertising measurement and Meta</h2>
            <p className="mt-2">Where advertising measurement is permitted, Meta receives PageView events for the homepage and public water-quality page, InitiateCheckout when a valid order review opens, and Purchase after Razorpay verifies an online payment. Purchase events contain the paid amount in Indian rupees and a stable event reference used to prevent duplicates.</p>
            <p className="mt-2">Meta may receive the page address, permitted campaign tags, browser information and Meta cookie identifiers. Links containing unapproved query parameters or fragments are excluded. Account, staff and sign-in page views are not measured. These events help us measure and improve advertising; Meta ad clicks and impressions may still be counted by Meta even when you decline our advertising cookies.</p>
          </section>
          <section className="rounded-3xl bg-card p-5 shadow-card">
            <h2 className="font-display text-lg font-bold">Your choices</h2>
            <p className="mt-2">Visitors in the European Union and EEA, the United Kingdom, Switzerland and Canada, and visitors whose country we cannot determine, are asked before analytics click measurement or advertising measurement starts. Elsewhere, including India, this measurement is on unless you switch it off.</p>
            <p className="mt-2">Use the <strong>Cookie settings</strong> link at the bottom of any page to accept, decline or withdraw analytics and advertising measurement separately. A withdrawal applies to new events straight away; it does not remove information already received by a provider. A browser Global Privacy Control signal keeps optional tracking off. Saved choices expire and can be changed at any time.</p>
            <p className="mt-2">Meta's own terms and privacy controls also apply to information it receives. You can ask Kolahai support about the business records held for your orders.</p>
          </section>
        </div>
      </section>
    </AppShell>
  );
}
