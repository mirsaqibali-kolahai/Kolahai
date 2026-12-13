import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/login-screen";

const title = "Customer login — Kolahai";
const description = "Sign in to book 20 litre water jars delivered in Srinagar.";

export const Route = createFileRoute("/auth")({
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
  component: () => <LoginScreen area="customer" />,
});
