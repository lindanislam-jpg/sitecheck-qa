import { describe, expect, it } from "vitest";
import { accessMode, emptySubscription, reduceBilling } from "./billing";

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
  });
});
