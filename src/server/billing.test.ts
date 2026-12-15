import { describe, expect, it } from "vitest";
import { accessMode, canAddLocation, canAddUser, emptySubscription, reduceBilling } from "./billing";

describe("billing", () => {
  it("stays read-only until a plan is active", () => {
    expect(accessMode(emptySubscription())).toBe("readonly");
  });

  it("activates a team subscription from checkout and suspends it when canceled", () => {
    const active = reduceBilling(emptySubscription(), {
      type: "checkout.session.completed",
      data: { object: { mode: "subscription", customer: "cus_1", subscription: "sub_1", metadata: { plan: "team" } } },
    });
    expect(active.plan).toBe("team");
    expect(accessMode(active)).toBe("full");
    expect(canAddLocation("team", 0)).toBe(true);
    expect(canAddLocation("team", 1)).toBe(false);
    expect(canAddUser("team", 14)).toBe(true);
    expect(canAddUser("team", 15)).toBe(false);
    const canceled = reduceBilling(active, {
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_1", status: "canceled" } },
    });
    expect(accessMode(canceled)).toBe("readonly");
  });

  it("gives a pilot 30 days and one report type", () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    const pilot = reduceBilling(emptySubscription(), {
      type: "checkout.session.completed",
      data: { object: { mode: "payment", customer: "cus_2", metadata: { plan: "pilot", reportType: "weld-visual" } } },
    }, now);
    expect(pilot.pilotReportType).toBe("weld-visual");
    expect(accessMode(pilot, now)).toBe("full");
    expect(accessMode(pilot, new Date("2027-02-01T00:00:00.000Z"))).toBe("readonly");
    expect(canAddLocation("projects", 4)).toBe(true);
  });
});
