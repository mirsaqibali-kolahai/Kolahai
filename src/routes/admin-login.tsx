import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

const title = "Admin login — Kolahai";
const description = "Sign in to manage Kolahai orders, drivers and customers.";

export const Route = createFileRoute("/admin-login")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <LoginScreen area="admin" />,
});
