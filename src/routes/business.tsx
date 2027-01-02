import { createFileRoute } from "@tanstack/react-router";
import { BusinessRegistration } from "@/components/business-registration";

const title = "Register your business — Kolahai Blu";
const description = "Register your organisation for Kolahai Blu business delivery and admin approval.";
export const Route = createFileRoute("/business")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: BusinessRegistration,
});