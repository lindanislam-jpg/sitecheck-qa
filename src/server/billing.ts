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

export const PAYMENT_LINK = "https://buy.stripe.com/5kQ5kC9mBbqFfna2wJ3F600";
const DEFAULT_PLATFORM_OWNER = "lindanislam@gmail.com";

export function paymentLinkFor(email: string, companyId: string): string {
  const url = new URL(PAYMENT_LINK);
  url.searchParams.set("prefilled_email", email);
  url.searchParams.set("client_reference_id", companyId);
  return url.toString();
}

export function isPlatformOwner(email: string): boolean {
  const configured = (process.env.SLAM_OWNER_EMAIL ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const allowed = new Set([DEFAULT_PLATFORM_OWNER, ...configured]);
  return allowed.has(email.trim().toLowerCase());
}

export function accountLabel(sub: SubscriptionState): "Active" | "Pending" {
  return accessMode(sub) === "full" ? "Active" : "Pending";
}

export function companyIdFromStripeObject(object: Record<string, unknown>): string {
  const meta = object.metadata;
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    const id = (meta as { companyId?: unknown }).companyId;
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  if (typeof object.client_reference_id === "string" && object.client_reference_id.trim()) {
    return object.client_reference_id.trim();
  }
  return "";
}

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
