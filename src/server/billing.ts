export type PlanId = "none" | "paid";

export interface SubscriptionState {
  plan: PlanId;
  status: string;
  periodEnd: string | null;
  pilotReportType: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export const OFFER = {
  name: "Slam Witness",
  amount: 200000,
  currency: "eur",
  lookup: "witness",
};

export function emptySubscription(): SubscriptionState {
  return {
    plan: "none",
    status: "none",
    periodEnd: null,
    pilotReportType: null,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
  };
}

export function accessMode(sub: SubscriptionState): "full" | "readonly" {
  if (sub.plan === "paid" && sub.status === "active") return "full";
  return "readonly";
}

export function addDays(iso: Date, days: number): string {
  return new Date(iso.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

interface StripeEvent {
  type: string;
  data: { object: Record<string, unknown> };
}

export function reduceBilling(current: SubscriptionState, event: StripeEvent): SubscriptionState {
  const object = event.data.object;
  if (event.type !== "checkout.session.completed") return current;
  const paid = object.payment_status === "paid" || object.status === "complete" || object.payment_status === undefined;
  if (!paid) return current;
  const customer = typeof object.customer === "string" ? object.customer : current.stripeCustomerId;
  return {
    ...current,
    plan: "paid",
    status: "active",
    periodEnd: null,
    pilotReportType: null,
    stripeCustomerId: customer,
    stripeSubscriptionId: null,
  };
}

export function stripeMode(secretKey: string): "test" | "live" | "missing" {
  if (!secretKey) return "missing";
  if (secretKey.startsWith("sk_test_")) return "test";
  if (secretKey.startsWith("sk_live_")) return "live";
  return "missing";
}
