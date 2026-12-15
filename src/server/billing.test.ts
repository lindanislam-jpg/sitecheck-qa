import { describe, expect, it } from "vitest";
import { accessMode, accountLabel, companyIdFromStripeObject, emptySubscription, paymentLinkFor, reduceBilling } from "./billing";

describe("billing", () => {
  it("stays closed until the one-off payment is confirmed", () => {
    expect(accessMode(emptySubscription())).toBe("readonly");
  });

  it("activates the company permanently when checkout is paid", () => {
    const active = reduceBilling(emptySubscription(), {
      type: "checkout.session.completed",
      data: { object: { payment_status: "paid", status: "complete", customer: "cus_1", metadata: { companyId: "co" } } },
    });
    expect(active.plan).toBe("paid");
    expect(active.periodEnd).toBeNull();
    expect(accessMode(active)).toBe("full");
    const ignored = reduceBilling(active, {
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_1", status: "canceled" } },
    });
    expect(accessMode(ignored)).toBe("full");
    expect(accountLabel(active)).toBe("Active");
    expect(accountLabel({ ...emptySubscription(), status: "pending" })).toBe("Pending");
  });

  it("builds the live payment link for the company", () => {
    const url = new URL(paymentLinkFor("aoife@harth.example", "company-1"));
    expect(url.origin + url.pathname).toBe("https://buy.stripe.com/5kQ5kC9mBbqFfna2wJ3F600");
    expect(url.searchParams.get("prefilled_email")).toBe("aoife@harth.example");
    expect(url.searchParams.get("client_reference_id")).toBe("company-1");
    expect(companyIdFromStripeObject({ client_reference_id: "company-1" })).toBe("company-1");
    expect(companyIdFromStripeObject({ metadata: { companyId: "from-meta" }, client_reference_id: "other" })).toBe("from-meta");
  });
});
