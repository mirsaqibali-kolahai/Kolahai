import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

const title = "Driver login — Kolahai";
const description = "Sign in to see the Kolahai deliveries assigned to you.";

export const Route = createFileRoute("/driver-login")({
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
  component: () => <LoginScreen area="driver" />,
});
