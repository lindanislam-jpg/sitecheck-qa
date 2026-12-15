import { describe, expect, it } from "vitest";
import { CALL_URL, PLANS, SETUP_NOTE } from "./plans";

describe("plans", () => {
  it("uses the published prices, scope, and booking link", () => {
    expect(PLANS.map((plan) => `${plan.name}: ${plan.price}. ${plan.detail}`)).toEqual([
      "Pilot: €1,500 one-off. One report type set up on your forms, 30 days' use.",
      "Team: €450/month. One site, up to 15 users, your checklists and PDFs, NCR register.",
      "Projects: €950/month. Multiple sites, unlimited forms, client sign-off login, databook/turnover pack export.",
      "Enterprise: custom quote. Company single sign-on, links to your systems, dedicated setup.",
    ]);
    expect(SETUP_NOTE).toBe("Full setup on your own forms: €4,500 one-off.");
    expect(CALL_URL).toBe("https://calendly.com/lindanislam/free-20-minute-call");
  });
});
