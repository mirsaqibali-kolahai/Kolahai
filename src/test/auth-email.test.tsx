import { createElement } from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { SignupEmail } from "@/lib/email-templates/signup";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";

describe("email authentication codes", () => {
  it("includes the real signup token and secure fallback link", async () => {
    const html = await render(createElement(SignupEmail, { siteName: "Kolahai Blu", siteUrl: "https://kolahai.com", recipient: "customer@example.test", confirmationUrl: "https://kolahai.com/order", token: "654321" }));
    expect(html).toContain("654321");
    expect(html).toContain('href="https://kolahai.com/order"');
  });
  it("includes the real returning-customer token", async () => {
    const html = await render(createElement(MagicLinkEmail, { siteName: "Kolahai Blu", confirmationUrl: "https://kolahai.com/order", token: "876543" }));
    expect(html).toContain("876543");
  });
  it("keeps secure-link sign-in available when a token is missing", async () => {
    const html = await render(createElement(MagicLinkEmail, { siteName: "Kolahai Blu", confirmationUrl: "https://kolahai.com/order" }));
    expect(html).toContain('href="https://kolahai.com/order"');
    expect(html).not.toContain("Enter this one-time code");
  });
});