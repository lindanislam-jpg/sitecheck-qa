export type PlanId = "none" | "team" | "projects" | "pilot";

export interface SubscriptionState {
  plan: PlanId;
  status: string;
  periodEnd: string | null;
  pilotReportType: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export const PLAN_PRICE: Record<Exclude<PlanId, "none">, { name: string; amount: number; recurring: boolean }> = {
  team: { name: "Slam Witness Team", amount: 45000, recurring: true },
  projects: { name: "Slam Witness Projects", amount: 95000, recurring: true },
  pilot: { name: "Slam Witness Pilot", amount: 150000, recurring: false },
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

export function accessMode(sub: SubscriptionState, now = new Date()): "full" | "readonly" {
  if (sub.status !== "active") return "readonly";
  if (sub.plan === "team" || sub.plan === "projects") return "full";
  if (sub.plan === "pilot") {
    if (!sub.periodEnd || new Date(sub.periodEnd).getTime() <= now.getTime()) return "readonly";
    return "full";
  }
  return "readonly";
}

export function canAddLocation(plan: PlanId, count: number): boolean {
  if (plan === "projects") return true;
  if (plan === "team" || plan === "pilot") return count < 1;
  return false;
}

export function canAddUser(plan: PlanId, count: number): boolean {
  if (plan === "projects") return true;
  if (plan === "team" || plan === "pilot") return count < 15;
  return false;
}

export function addDays(iso: Date, days: number): string {
  return new Date(iso.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

interface StripeEvent {
  type: string;
  data: { object: Record<string, unknown> };
}

export function reduceBilling(current: SubscriptionState, event: StripeEvent, now = new Date()): SubscriptionState {
  const object = event.data.object;
  if (event.type === "checkout.session.completed") {
    const plan = String(object.metadata && (object.metadata as { plan?: string }).plan || "");
    const reportType = String(object.metadata && (object.metadata as { reportType?: string }).reportType || "weld-visual");
    const customer = typeof object.customer === "string" ? object.customer : current.stripeCustomerId;
    const subscription = typeof object.subscription === "string" ? object.subscription : current.stripeSubscriptionId;
    if (plan === "pilot") {
      return {
        ...current,
        plan: "pilot",
        status: "active",
        periodEnd: addDays(now, 30),
        pilotReportType: reportType,
        stripeCustomerId: customer,
        stripeSubscriptionId: null,
      };
    }
    if (plan === "team" || plan === "projects") {
      return {
        ...current,
        plan,
        status: "active",
        periodEnd: addDays(now, 32),
        pilotReportType: null,
        stripeCustomerId: customer,
        stripeSubscriptionId: subscription,
      };
    }
  }
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const status = String(object.status || "");
    const mapped = status === "active" ? "active" : status === "past_due" || status === "unpaid" ? "past_due" : "canceled";
    const end = typeof object.current_period_end === "number"
      ? new Date(object.current_period_end * 1000).toISOString()
      : current.periodEnd;
    return {
      ...current,
      status: event.type === "customer.subscription.deleted" ? "canceled" : mapped,
      periodEnd: end,
      stripeSubscriptionId: typeof object.id === "string" ? object.id : current.stripeSubscriptionId,
    };
  }
  return current;
}

export function stripeMode(secretKey: string): "test" | "live" | "missing" {
  if (!secretKey) return "missing";
  if (secretKey.startsWith("sk_test_")) return "test";
  if (secretKey.startsWith("sk_live_")) return "live";
  return "missing";
}
