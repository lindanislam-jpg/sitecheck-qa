import { timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { typeById } from "../catalog";
import { sql } from "./db";
import {
  SESSION_COOKIE,
  allowWrite,
  checkPassword,
  clearSessionCookie,
  hashPassword,
  newToken,
  readCookie,
  sessionCookie,
  sha256,
  showDevLinks,
} from "./auth";
import {
  OFFER,
  accessMode,
  accountLabel,
  addDays,
  companyIdFromStripeObject,
  emptySubscription,
  isPlatformOwner,
  paymentLinkFor,
  reduceBilling,
  stripeMode,
  type SubscriptionState,
} from "./billing";

type Actor = { id: string; companyId: string; email: string; name: string; role: string };

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function originOf(request: Request): string {
  const origin = request.headers.get("origin");
  if (origin) return origin;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "localhost";
  const proto = request.headers.get("x-forwarded-proto") || "http";
  return `${proto}://${host}`;
}

const rateHits = new Map<string, { count: number; reset: number }>();

export function allowRate(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hit = rateHits.get(key);
  if (!hit || hit.reset <= now) {
    rateHits.set(key, { count: 1, reset: now + windowMs });
    if (rateHits.size > 2000) {
      for (const [name, row] of rateHits) if (row.reset <= now) rateHits.delete(name);
    }
    return true;
  }
  hit.count += 1;
  return hit.count <= limit;
}

function clientKey(request: Request): string {
  return (request.headers.get("x-forwarded-for")?.split(",")[0] ?? "local").trim().slice(0, 80) || "local";
}

function tooFast(request: Request, bucket: string, limit: number): Response | null {
  if (allowRate(`${bucket}:${clientKey(request)}`, limit, 60 * 60 * 1000)) return null;
  return json({ error: "Too many attempts. Wait a while and try again." }, 429);
}

async function readJson(request: Request, maxBytes = 32_000): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw Object.assign(new Error("That upload is too large."), { status: 413 });
  }
  const raw = await request.text();
  if (raw.length > maxBytes) throw Object.assign(new Error("That upload is too large."), { status: 413 });
  if (!raw) return {};
  const value = JSON.parse(raw) as unknown;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}

function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function actorFrom(request: Request): Promise<Actor | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const rows = await sql<{ id: string; company_id: string; email: string; name: string; role: string }>(
    `select u.id, u.company_id, u.email, u.name, u.role
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, companyId: row.company_id, email: row.email, name: row.name, role: row.role };
}

async function subscriptionOf(companyId: string): Promise<SubscriptionState> {
  const rows = await sql<{
    plan: "none" | "paid";
    status: string;
    period_end: string | null;
    pilot_report_type: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
  }>(
    "select plan, status, period_end, pilot_report_type, stripe_customer_id, stripe_subscription_id from subscriptions where company_id = $1",
    [companyId],
  );
  const row = rows[0];
  if (!row) return emptySubscription();
  return {
    plan: row.plan,
    status: row.status,
    periodEnd: row.period_end,
    pilotReportType: row.pilot_report_type,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
  };
}

async function saveSubscription(companyId: string, state: SubscriptionState): Promise<void> {
  await sql(
    `insert into subscriptions (company_id, stripe_customer_id, stripe_subscription_id, plan, status, period_end, pilot_report_type, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7, now())
     on conflict (company_id) do update set
       stripe_customer_id = excluded.stripe_customer_id,
       stripe_subscription_id = excluded.stripe_subscription_id,
       plan = excluded.plan,
       status = excluded.status,
       period_end = excluded.period_end,
       pilot_report_type = excluded.pilot_report_type,
       updated_at = now()`,
    [companyId, state.stripeCustomerId, state.stripeSubscriptionId, state.plan, state.status, state.periodEnd, state.pilotReportType],
  );
}

async function audit(actor: Actor | null, companyId: string, action: string, entityType: string, entityId: string, detail: unknown = {}): Promise<void> {
  await sql(
    "insert into audit_events (id, company_id, actor_id, actor_name, action, entity_type, entity_id, detail) values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
    [crypto.randomUUID(), companyId, actor?.id ?? null, actor?.name ?? "", action, entityType, entityId, JSON.stringify(detail)],
  );
}

async function issueSession(userId: string): Promise<string> {
  const token = newToken();
  const expires = addDays(new Date(), 30);
  await sql("insert into sessions (token_hash, user_id, expires_at) values ($1,$2,$3)", [sha256(token), userId, expires]);
  return token;
}

function ownerSecret(): string {
  const secret = process.env.SLAM_OWNER_PASSWORD?.trim() ?? "";
  return secret.length >= 10 ? secret : "";
}

function sameSecret(given: string, secret: string): boolean {
  const left = Buffer.from(sha256(given));
  const right = Buffer.from(sha256(secret));
  return left.length === right.length && timingSafeEqual(left, right);
}

async function ownerReady(actor: Actor): Promise<boolean> {
  if (!isPlatformOwner(actor.email)) return false;
  const secret = ownerSecret();
  if (!secret) return false;
  const rows = await sql<{ password_hash: string }>("select password_hash from users where id = $1", [actor.id]);
  return Boolean(rows[0] && await checkPassword(secret, rows[0].password_hash));
}

async function ensureOwner(email: string, secret: string): Promise<Actor> {
  const passwordHash = await hashPassword(secret);
  const existing = await sql<{ id: string; company_id: string; email: string; name: string; role: string }>(
    "select id, company_id, email, name, role from users where email = $1",
    [email],
  );
  if (existing[0]) {
    await sql("update users set password_hash = $1 where id = $2", [passwordHash, existing[0].id]);
    return { id: existing[0].id, companyId: existing[0].company_id, email: existing[0].email, name: existing[0].name, role: existing[0].role };
  }
  const companyId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  await sql("insert into companies (id, name, location_word) values ($1,'Slam Witness','Yard')", [companyId]);
  await sql(
    "insert into users (id, company_id, email, name, role, password_hash) values ($1,$2,$3,'Owner','owner',$4)",
    [userId, companyId, email, passwordHash],
  );
  await sql("insert into counters (company_id, next_report, next_ncr) values ($1,1,1)", [companyId]);
  await sql("insert into subscriptions (company_id, plan, status) values ($1,'paid','active')", [companyId]);
  return { id: userId, companyId, email, name: "Owner", role: "owner" };
}

function publicUser(actor: Actor, sub: SubscriptionState, platformOwner = false) {
  return {
    id: actor.id,
    email: actor.email,
    name: actor.name,
    role: actor.role,
    companyId: actor.companyId,
    access: accessMode(sub),
    plan: sub.plan,
    status: sub.status,
    periodEnd: sub.periodEnd,
    pilotReportType: sub.pilotReportType,
    platformOwner,
    paymentUrl: paymentLinkFor(actor.email, actor.companyId),
    account: accountLabel(sub),
  };
}

export async function handleApi(request: Request, path: string): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !allowWrite(request) && path !== "billing/webhook") {
    return json({ error: "This request was refused." }, 403);
  }
  try {
    if (path === "billing/webhook" && method === "POST") return await webhook(request);
    if (path === "auth/signup" && method === "POST") return await signup(request);
    if (path === "auth/login" && method === "POST") return await login(request);
    if (path === "auth/logout" && method === "POST") return await logout(request);
    if (path === "auth/forgot" && method === "POST") return await forgot(request);
    if (path === "auth/reset" && method === "POST") return await resetPassword(request);
    if (path === "auth/me" && method === "GET") return await me(request);
    if (path === "invites/accept" && method === "POST") return await acceptInvite(request);
    const actor = await actorFrom(request);
    if (!actor) return json({ error: "Sign in required." }, 401);
    const sub = await subscriptionOf(actor.companyId);
    if (path === "invites" && method === "POST") return await createInvite(request, actor, sub);
    if (path === "invites" && method === "GET") return await listInvites(actor);
    if (path === "locations" && method === "GET") return await listLocations(actor);
    if (path === "locations" && method === "POST") return await createLocation(request, actor, sub);
    if (path === "clients" && method === "GET") return await listClients(actor);
    if (path === "clients" && method === "POST") return await createClientRecord(request, actor, sub);
    if (path === "projects" && method === "GET") return await listProjects(actor);
    if (path === "projects" && method === "POST") return await createProjectRecord(request, actor, sub);
    if (path.startsWith("projects/") && method === "PATCH") return await updateProjectRecord(request, actor, sub, path.split("/")[1] ?? "");
    if (path === "inspections" && method === "GET") return await listInspections(actor);
    if (path === "inspections" && method === "POST") return await saveInspection(request, actor, sub);
    if (path.startsWith("inspections/") && method === "PATCH") return await saveInspection(request, actor, sub, path.split("/")[1]);
    if (path === "ncrs" && method === "POST") return await closeOrCreateNcr(request, actor, sub);
    if (path === "photos" && method === "GET") return await listPhotoMeta(actor, request);
    if (path === "photos" && method === "POST") return await savePhoto(request, actor, sub);
    if (path.startsWith("photos/") && method === "GET") return await readPhoto(actor, path.split("/")[1] ?? "");
    if (path.startsWith("photos/") && method === "PATCH") return await captionPhoto(request, actor, sub, path.split("/")[1] ?? "");
    if (path.startsWith("photos/") && method === "DELETE") return await deletePhoto(actor, sub, path.split("/")[1] ?? "");
    if (path === "sync" && method === "POST") return await syncPush(request, actor, sub);
    if (path === "billing/checkout" && method === "POST") return await checkout(request, actor, sub);
    if (path === "billing/deactivate" && method === "POST") return await deactivate(actor);
    if (path === "billing/status" && method === "GET") return json({ subscription: publicUser(actor, sub, await ownerReady(actor)) });
    if (path === "billing/confirm" && method === "POST") return await confirmCheckout(request, actor);
    if (path === "admin/companies" && method === "GET") return await listAdminCompanies(actor);
    if (path === "admin/companies" && method === "POST") return await setCompanyAccess(request, actor);
    if (path === "export" && method === "GET") return await exportCompany(actor);
    if (path === "export/databook" && method === "GET") return await databook(actor, sub);
    if (path === "account/delete" && method === "POST") return await deleteCompany(request, actor);
    if (path === "audit" && method === "GET") return await listAudit(actor);
    if (path === "settings" && method === "GET") return await getSettings(actor);
    if (path === "settings" && method === "PATCH") return await patchSettings(request, actor);
    return json({ error: "Not found." }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The request failed.";
    const status = error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 400;
    return json({ error: message }, status);
  }
}

async function signup(request: Request): Promise<Response> {
  const limited = tooFast(request, "signup", 30);
  if (limited) return limited;
  const body = await readJson(request);
  const companyName = text(body.companyName, 80);
  const name = text(body.name, 80);
  const email = text(body.email, 160).toLowerCase();
  const password = text(body.password, 200);
  const locationWord = text(body.locationWord, 40) || "Yard";
  if (companyName.length < 2 || name.length < 2 || !email.includes("@") || password.length < 10) {
    return json({ error: "Enter a company, your name, a valid email and a password of at least 10 characters." }, 400);
  }
  if (isPlatformOwner(email)) return json({ error: "That email cannot be used to create a company." }, 403);
  const existing = await sql("select id from users where email = $1", [email]);
  if (existing[0]) return json({ error: "That email already has an account." }, 409);
  const companyId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  await sql("insert into companies (id, name, location_word) values ($1,$2,$3)", [companyId, companyName, locationWord]);
  await sql(
    "insert into users (id, company_id, email, name, role, password_hash) values ($1,$2,$3,$4,'owner',$5)",
    [userId, companyId, email, name, passwordHash],
  );
  await sql("insert into counters (company_id, next_report, next_ncr) values ($1,1,1)", [companyId]);
  const pending: SubscriptionState = { ...emptySubscription(), status: "pending" };
  await sql(
    "insert into subscriptions (company_id, plan, status) values ($1,'none','pending')",
    [companyId],
  );
  const actor: Actor = { id: userId, companyId, email, name, role: "owner" };
  await audit(actor, companyId, "created", "company", companyId, { name: companyName });
  const token = await issueSession(userId);
  return json(
    { user: publicUser(actor, pending), paymentUrl: paymentLinkFor(email, companyId) },
    201,
    { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) },
  );
}

async function login(request: Request): Promise<Response> {
  const limited = tooFast(request, "login", 60);
  if (limited) return limited;
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const password = text(body.password, 200);
  if (isPlatformOwner(email)) {
    const secret = ownerSecret();
    if (!secret || !sameSecret(password, secret)) return json({ error: "Email or password is wrong." }, 401);
    const actor = await ensureOwner(email, secret);
    const token = await issueSession(actor.id);
    return json({ user: publicUser(actor, await subscriptionOf(actor.companyId), true) }, 200, { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) });
  }
  const rows = await sql<{ id: string; company_id: string; email: string; name: string; role: string; password_hash: string }>(
    "select id, company_id, email, name, role, password_hash from users where email = $1",
    [email],
  );
  const row = rows[0];
  if (!row || !(await checkPassword(password, row.password_hash))) return json({ error: "Email or password is wrong." }, 401);
  const actor: Actor = { id: row.id, companyId: row.company_id, email: row.email, name: row.name, role: row.role };
  const token = await issueSession(row.id);
  return json({ user: publicUser(actor, await subscriptionOf(actor.companyId), await ownerReady(actor)) }, 200, { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) });
}

async function logout(request: Request): Promise<Response> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await sql("delete from sessions where token_hash = $1", [sha256(token)]);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}

async function forgot(request: Request): Promise<Response> {
  const limited = tooFast(request, "forgot", 10);
  if (limited) return limited;
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const rows = await sql<{ id: string }>("select id from users where email = $1", [email]);
  const user = isPlatformOwner(email) ? undefined : rows[0];
  let devLink: string | undefined;
  if (user) {
    const token = newToken();
    await sql("update users set reset_token_hash = $1, reset_expires = $2 where id = $3", [sha256(token), addDays(new Date(), 1), user.id]);
    if (showDevLinks()) devLink = `${originOf(request)}/reset?token=${token}`;
  }
  return json({ ok: true, devLink });
}

async function resetPassword(request: Request): Promise<Response> {
  const limited = tooFast(request, "reset", 10);
  if (limited) return limited;
  const body = await readJson(request);
  const token = text(body.token, 200);
  const password = text(body.password, 200);
  if (password.length < 10) return json({ error: "Use at least 10 characters." }, 400);
  const rows = await sql<{ id: string }>(
    "select id from users where reset_token_hash = $1 and reset_expires > now()",
    [sha256(token)],
  );
  const user = rows[0];
  if (!user) return json({ error: "This reset link is no longer valid." }, 400);
  const owner = await sql<{ email: string }>("select email from users where id = $1", [user.id]);
  if (owner[0] && isPlatformOwner(owner[0].email)) return json({ error: "This reset link is no longer valid." }, 400);
  await sql("update users set password_hash = $1, reset_token_hash = null, reset_expires = null where id = $2", [await hashPassword(password), user.id]);
  return json({ ok: true });
}

async function me(request: Request): Promise<Response> {
  const actor = await actorFrom(request);
  if (!actor) return json({ user: null });
  const companies = await sql<{ name: string; location_word: string }>("select name, location_word from companies where id = $1", [actor.companyId]);
  return json({ user: publicUser(actor, await subscriptionOf(actor.companyId), await ownerReady(actor)), company: companies[0] ?? null });
}

async function createInvite(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can invite people." }, 403);
  if (accessMode(sub) !== "full") return json({ error: "Pay the €2,000 fee before inviting people." }, 402);
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const role = text(body.role, 20);
  if (!email.includes("@")) return json({ error: "Enter an email." }, 400);
  if (!["admin", "manager", "inspector", "client"].includes(role)) return json({ error: "Choose a role." }, 400);
  if (role === "client" && accessMode(sub) !== "full") return json({ error: "Pay the €2,000 fee before inviting a client." }, 402);
  const token = newToken();
  const id = crypto.randomUUID();
  await sql(
    "insert into invites (id, company_id, email, role, token_hash, expires_at) values ($1,$2,$3,$4,$5,$6)",
    [id, actor.companyId, email, role, sha256(token), addDays(new Date(), 14)],
  );
  await audit(actor, actor.companyId, "invited", "user", id, { email, role });
  return json({ ok: true, devLink: showDevLinks() ? `${originOf(request)}/join?token=${token}` : undefined });
}

async function listInvites(actor: Actor): Promise<Response> {
  const rows = await sql("select id, email, role, expires_at, accepted_at from invites where company_id = $1 order by expires_at desc", [actor.companyId]);
  return json({ invites: rows });
}

async function acceptInvite(request: Request): Promise<Response> {
  const limited = tooFast(request, "join", 20);
  if (limited) return limited;
  const body = await readJson(request);
  const token = text(body.token, 200);
  const name = text(body.name, 80);
  const password = text(body.password, 200);
  if (name.length < 2 || password.length < 10) return json({ error: "Enter your name and a password of at least 10 characters." }, 400);
  const rows = await sql<{ id: string; company_id: string; email: string; role: string }>(
    "select id, company_id, email, role from invites where token_hash = $1 and accepted_at is null and expires_at > now()",
    [sha256(token)],
  );
  const invite = rows[0];
  if (!invite) return json({ error: "This invite is no longer valid." }, 400);
  const existing = await sql("select id from users where email = $1", [invite.email]);
  if (existing[0]) return json({ error: "That email already has an account." }, 409);
  const userId = crypto.randomUUID();
  await sql(
    "insert into users (id, company_id, email, name, role, password_hash) values ($1,$2,$3,$4,$5,$6)",
    [userId, invite.company_id, invite.email, name, invite.role, await hashPassword(password)],
  );
  await sql("update invites set accepted_at = now() where id = $1", [invite.id]);
  const actor: Actor = { id: userId, companyId: invite.company_id, email: invite.email, name, role: invite.role };
  await audit(actor, invite.company_id, "joined", "user", userId, { role: invite.role });
  const tokenValue = await issueSession(userId);
  return json({ user: publicUser(actor, await subscriptionOf(actor.companyId)) }, 201, { "set-cookie": sessionCookie(tokenValue, 60 * 60 * 24 * 30) });
}

function requireFull(sub: SubscriptionState): Response | null {
  if (accessMode(sub) === "full") return null;
  return json({ error: "Pay the €2,000 fee to change records.", code: "pay" }, 402);
}

async function listLocations(actor: Actor): Promise<Response> {
  const rows = await sql(
    "select id, location_type, location_name, address, created_at from locations where company_id = $1 order by created_at desc",
    [actor.companyId],
  );
  return json({ locations: rows });
}

async function createLocation(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "This role cannot add locations." }, 403);
  const body = await readJson(request);
  const locationType = text(body.locationType, 40);
  const locationName = text(body.locationName, 120);
  const address = text(body.address, 160);
  if (locationType.length < 2 || locationName.length < 2) return json({ error: "Choose a location type and name." }, 400);
  const id = crypto.randomUUID();
  await sql(
    "insert into locations (id, company_id, location_type, location_name, address) values ($1,$2,$3,$4,$5)",
    [id, actor.companyId, locationType, locationName, address],
  );
  await audit(actor, actor.companyId, "created", "location", id, { locationType, locationName });
  return json({ id }, 201);
}

async function listInspections(actor: Actor): Promise<Response> {
  const rows = await sql(
    "select id, location_id, type_id, report_number, status, reference, area, inspection_date, updated_at from inspections where company_id = $1 order by updated_at desc",
    [actor.companyId],
  );
  return json({ inspections: rows });
}

function submitProblem(body: Record<string, unknown>, typeId: string, responses: unknown[], signature: string): string | null {
  const type = typeById(typeId);
  if (!type) return "Choose an inspection type.";
  if (text(body.reference, 80).length < 2) return "Enter the joint or hold-point reference.";
  if (text(body.area, 120).length < 2) return "Enter the area.";
  if ((text(body.inspectorName, 80) || "").length < 2) return "Enter the inspector.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(body.inspectionDate, 20))) return "Enter the inspection date.";
  for (const item of type.items) {
    const response = responses.find((entry) => entry && typeof entry === "object" && (entry as { itemId?: unknown }).itemId === item.id) as { verdict?: unknown; comment?: unknown } | undefined;
    const verdict = typeof response?.verdict === "string" ? response.verdict : "";
    if (verdict !== "pass" && verdict !== "fail" && verdict !== "na") return `${item.code} is not answered.`;
    const comment = typeof response?.comment === "string" ? response.comment.trim() : "";
    if (verdict === "fail" && comment.length < 3) return `${item.code} needs a description of what was found.`;
  }
  if (!signature.startsWith("data:image/")) return "Inspector signature is required.";
  return null;
}

async function saveInspection(request: Request, actor: Actor, sub: SubscriptionState, existingId?: string): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "A client can sign off, not edit the checklist." }, 403);
  const body = await readJson(request, 500_000);
  const typeId = text(body.typeId, 40);
  const responseList = Array.isArray(body.responses) ? body.responses : [];
  if (responseList.length > 80) return json({ error: "That inspection is too large." }, 413);
  const id = existingId || text(body.id, 80) || crypto.randomUUID();
  const current = await sql<{ id: string; status: string }>("select id, status from inspections where id = $1 and company_id = $2", [id, actor.companyId]);
  const responses = JSON.stringify(responseList);
  if (responses.length > 150_000) return json({ error: "That inspection is too large." }, 413);
  const signature = text(body.inspectorSignature, 200000);
  const status = text(body.status, 20) || "draft";
  if (status !== "draft" && status !== "submitted") return json({ error: "Save a draft or submit the inspection." }, 400);
  if (current[0] && current[0].status !== "draft") return json({ error: "A submitted inspection cannot be changed." }, 409);
  if (status === "submitted") {
    const problem = submitProblem(body, typeId || "weld-visual", responseList, signature);
    if (problem) return json({ error: problem }, 400);
  }
  if (!current[0]) {
    const seq = await sql<{ used: number }>("update counters set next_report = next_report + 1 where company_id = $1 returning next_report - 1 as used", [actor.companyId]);
    const year = new Date().getFullYear();
    const reportNumber = `INS-${year}-${String(seq[0]?.used ?? 1).padStart(4, "0")}`;
    await sql(
      `insert into inspections (id, company_id, location_id, type_id, report_number, status, reference, area, document_ref, inspector_name, inspection_date, responses, inspector_signature, created_by, signed_by, signed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16)`,
      [
        id,
        actor.companyId,
        text(body.locationId, 80) || null,
        typeId || "weld-visual",
        reportNumber,
        status,
        text(body.reference, 80),
        text(body.area, 120),
        text(body.documentRef, 120),
        text(body.inspectorName, 80) || actor.name,
        text(body.inspectionDate, 20),
        responses,
        signature || null,
        actor.id,
        status === "submitted" ? actor.id : null,
        status === "submitted" ? new Date().toISOString() : null,
      ],
    );
    await audit(actor, actor.companyId, status === "submitted" ? "signed" : "created", "inspection", id, { reportNumber });
    return json({ id, reportNumber }, 201);
  }
  await sql(
    `update inspections set status = $1, reference = $2, area = $3, document_ref = $4, inspector_name = $5, inspection_date = $6, responses = $7::jsonb,
      inspector_signature = coalesce($8, inspector_signature), signed_by = case when $1 = 'submitted' then $9 else signed_by end,
      signed_at = case when $1 = 'submitted' then now() else signed_at end, updated_at = now()
     where id = $10 and company_id = $11`,
    [
      status,
      text(body.reference, 80),
      text(body.area, 120),
      text(body.documentRef, 120),
      text(body.inspectorName, 80) || actor.name,
      text(body.inspectionDate, 20),
      responses,
      signature || null,
      actor.id,
      id,
      actor.companyId,
    ],
  );
  if (status === "submitted") await audit(actor, actor.companyId, "signed", "inspection", id, {});
  return json({ id });
}

async function closeOrCreateNcr(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "A client cannot close a non-conformance." }, 403);
  const body = await readJson(request);
  const id = text(body.id, 80);
  if (id && text(body.status, 20) === "Closed") {
    const note = text(body.closeNote, 1000);
    if (note.length < 3) return json({ error: "Enter how it was closed." }, 400);
    const rows = await sql("update ncrs set status = 'Closed', close_note = $1, closed_by = $2, closed_at = now() where id = $3 and company_id = $4 returning id", [note, actor.id, id, actor.companyId]);
    if (!rows[0]) return json({ error: "NCR not found." }, 404);
    await audit(actor, actor.companyId, "closed", "ncr", id, {});
    return json({ id });
  }
  const inspectionId = text(body.inspectionId, 80);
  const owned = await sql("select id from inspections where id = $1 and company_id = $2", [inspectionId, actor.companyId]);
  if (!owned[0]) return json({ error: "Inspection not found." }, 404);
  const seq = await sql<{ used: number }>("update counters set next_ncr = next_ncr + 1 where company_id = $1 returning next_ncr - 1 as used", [actor.companyId]);
  const number = `NCR-${String(seq[0]?.used ?? 1).padStart(4, "0")}`;
  const ncrId = crypto.randomUUID();
  await sql(
    `insert into ncrs (id, company_id, inspection_id, number, item_code, item_title, description, priority, severity, assignee_id, due_date, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      ncrId,
      actor.companyId,
      inspectionId,
      number,
      text(body.itemCode, 20),
      text(body.itemTitle, 120),
      text(body.description, 1000),
      text(body.priority, 20) || "Medium",
      text(body.severity, 20) || "Major",
      text(body.assigneeId, 80) || null,
      text(body.dueDate, 20) || null,
      actor.id,
    ],
  );
  await audit(actor, actor.companyId, "created", "ncr", ncrId, { number });
  return json({ id: ncrId, number }, 201);
}

async function listClients(actor: Actor): Promise<Response> {
  const rows = await sql("select id, name from clients where company_id = $1 order by name", [actor.companyId]);
  return json({ clients: rows });
}

async function createClientRecord(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const body = await readJson(request);
  const name = text(body.name, 80);
  if (name.length < 2) return json({ error: "Enter the client name." }, 400);
  const id = crypto.randomUUID();
  await sql("insert into clients (id, company_id, name) values ($1,$2,$3)", [id, actor.companyId, name]);
  await audit(actor, actor.companyId, "created", "client", id, { name });
  return json({ id, name }, 201);
}

async function listProjects(actor: Actor): Promise<Response> {
  const rows = await sql(
    `select p.id, p.name, p.code, p.client_id, coalesce(c.name, '') as client, p.location_type, p.location_name, p.address, p.start_date, p.assignee_name, p.status, p.created_at
     from projects p left join clients c on c.id = p.client_id and c.company_id = p.company_id
     where p.company_id = $1 order by p.created_at desc`,
    [actor.companyId],
  );
  return json({ projects: rows });
}

async function createProjectRecord(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const body = await readJson(request);
  const name = text(body.name, 80);
  const clientId = text(body.clientId, 80);
  const locationType = text(body.locationType, 40);
  const locationName = text(body.locationName, 120);
  if (name.length < 2) return json({ error: "Enter the project name." }, 400);
  if (locationType.length < 2 || locationName.length < 2) return json({ error: "Choose a location type and name." }, 400);
  const owned = await sql("select id from clients where id = $1 and company_id = $2", [clientId, actor.companyId]);
  if (!owned[0]) return json({ error: "Choose a client." }, 400);
  const count = await sql<{ n: number }>("select count(*)::int as n from projects where company_id = $1", [actor.companyId]);
  const code = text(body.code, 40) || `PRJ-${new Date().getFullYear()}-${String((count[0]?.n ?? 0) + 1).padStart(3, "0")}`;
  const id = crypto.randomUUID();
  await sql(
    `insert into projects (id, company_id, client_id, name, code, location_type, location_name, address, start_date, assignee_name, status)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active')`,
    [id, actor.companyId, clientId, name, code, locationType, locationName, text(body.address, 160), text(body.startDate, 20), text(body.assigneeName, 80)],
  );
  await audit(actor, actor.companyId, "created", "project", id, { name });
  return json({ id, name, code }, 201);
}

async function updateProjectRecord(request: Request, actor: Actor, sub: SubscriptionState, id: string): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const body = await readJson(request);
  const current = await sql<{ id: string }>("select id from projects where id = $1 and company_id = $2", [id, actor.companyId]);
  if (!current[0]) return json({ error: "That project was not found." }, 404);
  const status = text(body.status, 20);
  if (status === "archived" || status === "active") {
    await sql("update projects set status = $1 where id = $2 and company_id = $3", [status, id, actor.companyId]);
  }
  if (text(body.name, 80)) {
    const clientId = text(body.clientId, 80);
    if (clientId) {
      const owned = await sql("select id from clients where id = $1 and company_id = $2", [clientId, actor.companyId]);
      if (!owned[0]) return json({ error: "Choose a client." }, 400);
    }
    await sql(
      `update projects set name = $1, code = coalesce(nullif($2, ''), code), client_id = coalesce(nullif($3, ''), client_id),
        location_type = $4, location_name = $5, address = $6, start_date = $7, assignee_name = $8
       where id = $9 and company_id = $10`,
      [text(body.name, 80), text(body.code, 40), clientId, text(body.locationType, 40), text(body.locationName, 120), text(body.address, 160), text(body.startDate, 20), text(body.assigneeName, 80), id, actor.companyId],
    );
  }
  await audit(actor, actor.companyId, status === "archived" ? "archived" : "updated", "project", id, {});
  return json({ id });
}

async function savePhoto(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const limited = tooFast(request, `photo:${actor.companyId}`, 200);
  if (limited) return limited;
  const body = await readJson(request, 1_800_000);
  const content = text(body.content, 1_800_000);
  if (typeof body.content === "string" && body.content.length > 1_800_000) return json({ error: "That photo is too large." }, 413);
  const inspectionId = text(body.inspectionId, 80);
  const projectId = text(body.projectId, 80);
  const itemId = text(body.itemId, 40) || (projectId ? "project" : "");
  if (content.length < 20) return json({ error: "The photo could not be stored." }, 400);
  if (projectId) {
    const owned = await sql("select id from projects where id = $1 and company_id = $2", [projectId, actor.companyId]);
    if (!owned[0]) return json({ error: "That project was not found." }, 404);
    const count = await sql<{ n: number }>("select count(*)::int as n from photos where company_id = $1 and project_id = $2", [actor.companyId, projectId]);
    if ((count[0]?.n ?? 0) >= 24) return json({ error: "Twenty-four photos on a project is the limit." }, 400);
  } else if (inspectionId) {
    const owned = await sql("select id from inspections where id = $1 and company_id = $2", [inspectionId, actor.companyId]);
    if (!owned[0]) return json({ error: "The photo could not be stored." }, 400);
  } else {
    return json({ error: "The photo could not be stored." }, 400);
  }
  const id = crypto.randomUUID();
  const takenAt = text(body.takenAt, 40) || new Date().toISOString();
  await sql(
    `insert into photos (id, company_id, inspection_id, project_id, item_id, name, content_type, content, caption, taken_at)
     values ($1,$2,$3,$4,$5,$6,'image/jpeg',$7,$8,$9)`,
    [id, actor.companyId, inspectionId || null, projectId || null, itemId, text(body.name, 80) || "photo.jpg", content, text(body.caption, 200), takenAt],
  );
  return json({ id, takenAt }, 201);
}

async function listPhotoMeta(actor: Actor, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const projectId = text(url.searchParams.get("projectId"), 80);
  const inspectionId = text(url.searchParams.get("inspectionId"), 80);
  if (!projectId && !inspectionId) return json({ photos: [] });
  const rows = await sql(
    `select id, name, caption, item_id, taken_at from photos
     where company_id = $1 and (($2 <> '' and project_id = $2) or ($3 <> '' and inspection_id = $3))
     order by taken_at`,
    [actor.companyId, projectId, inspectionId],
  );
  return json({ photos: rows });
}

async function captionPhoto(request: Request, actor: Actor, sub: SubscriptionState, id: string): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "This role cannot change photos." }, 403);
  const body = await readJson(request);
  const rows = await sql("update photos set caption = $1 where id = $2 and company_id = $3 returning id", [text(body.caption, 200), id, actor.companyId]);
  if (!rows[0]) return json({ error: "Not found." }, 404);
  return json({ id });
}

async function deletePhoto(actor: Actor, sub: SubscriptionState, id: string): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "This role cannot change photos." }, 403);
  const rows = await sql("delete from photos where id = $1 and company_id = $2 returning id", [id, actor.companyId]);
  if (!rows[0]) return json({ error: "Not found." }, 404);
  return json({ id });
}

async function readPhoto(actor: Actor, id: string): Promise<Response> {
  const rows = await sql<{ content: string; content_type: string }>(
    "select content, content_type from photos where id = $1 and company_id = $2",
    [id, actor.companyId],
  );
  const row = rows[0];
  if (!row) return json({ error: "Not found." }, 404);
  return json({ content: row.content, contentType: row.content_type });
}

async function syncPush(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const limited = tooFast(request, `sync:${actor.companyId}`, 100);
  if (limited) return limited;
  const body = await readJson(request, 1_500_000);
  const ops = Array.isArray(body.ops) ? body.ops : [];
  if (ops.length > 20) return json({ error: "Sync fewer records at a time." }, 413);
  const ids: string[] = [];
  for (const op of ops) {
    if (!op || typeof op !== "object") continue;
    const record = op as Record<string, unknown>;
    if (record.kind === "photo") {
      const saved = await savePhoto(new Request("http://local", { method: "POST", body: JSON.stringify(record.payload) }), actor, sub);
      const parsed = await saved.json() as { id?: string };
      if (parsed.id) ids.push(parsed.id);
    }
    if (record.kind === "inspection") {
      const saved = await saveInspection(new Request("http://local", { method: "POST", body: JSON.stringify(record.payload) }), actor, sub, text(record.id, 80));
      const parsed = await saved.json() as { id?: string };
      if (parsed.id) ids.push(parsed.id);
    }
  }
  return json({ synced: ids });
}

async function checkout(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can pay." }, 403);
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const mode = stripeMode(key);
  if (mode === "missing" || !webhookSecret) {
    return json({ url: paymentLinkFor(actor.email, actor.companyId), mode: "link" });
  }
  const stripe = new Stripe(key);
  const price = await ensurePrice(stripe, mode);
  let customer = sub.stripeCustomerId && !sub.stripeCustomerId.startsWith("local") ? sub.stripeCustomerId : null;
  if (!customer) {
    const created = await stripe.customers.create({ email: actor.email, name: actor.name, metadata: { companyId: actor.companyId } });
    customer = created.id;
    await saveSubscription(actor.companyId, { ...sub, stripeCustomerId: customer });
  }
  const origin = originOf(request);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer,
    line_items: [{ price, quantity: 1 }],
    automatic_tax: { enabled: false },
    success_url: `${origin}/app?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/signup?canceled=1`,
    metadata: { companyId: actor.companyId, plan: "paid" },
    payment_intent_data: { receipt_email: actor.email },
    invoice_creation: { enabled: true },
    client_reference_id: actor.companyId,
  });
  return json({ url: session.url });
}

async function ensurePrice(stripe: Stripe, mode: "test" | "live"): Promise<string> {
  const lookup = `${mode}:${OFFER.lookup}`;
  const stored = await sql<{ stripe_price_id: string }>("select stripe_price_id from billing_prices where lookup_key = $1", [lookup]);
  if (stored[0]) return stored[0].stripe_price_id;
  const listed = await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 1 });
  const found = listed.data[0];
  if (found) {
    await sql("insert into billing_prices (lookup_key, stripe_price_id) values ($1,$2) on conflict (lookup_key) do update set stripe_price_id = excluded.stripe_price_id", [lookup, found.id]);
    return found.id;
  }
  const price = await stripe.prices.create({
    currency: OFFER.currency,
    unit_amount: OFFER.amount,
    lookup_key: lookup,
    product_data: { name: OFFER.name },
  });
  await sql("insert into billing_prices (lookup_key, stripe_price_id) values ($1,$2) on conflict (lookup_key) do nothing", [lookup, price.id]);
  return price.id;
}

async function confirmCheckout(request: Request, actor: Actor): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const mode = stripeMode(key);
  if (mode !== "test" && mode !== "live") return json({ error: "Stripe is not configured." }, 404);
  const body = await readJson(request);
  const sessionId = text(body.sessionId, 200);
  if (!sessionId.startsWith("cs_")) return json({ error: "Missing checkout session." }, 400);
  const stripe = new Stripe(key);
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.metadata?.companyId !== actor.companyId) return json({ error: "This payment is for another company." }, 403);
  if (session.payment_status !== "paid" && session.status !== "complete") return json({ error: "Payment is not complete yet." }, 402);
  const next = reduceBilling(await subscriptionOf(actor.companyId), {
    type: "checkout.session.completed",
    data: { object: session as unknown as Record<string, unknown> },
  });
  await saveSubscription(actor.companyId, next);
  await audit(actor, actor.companyId, "subscribed", "subscription", actor.companyId, { plan: next.plan, source: "checkout" });
  return json({ ok: true, access: accessMode(next), plan: next.plan });
}

async function deactivate(actor: Actor): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can deactivate the company." }, 403);
  const current = await subscriptionOf(actor.companyId);
  const next = { ...current, status: "inactive" };
  await saveSubscription(actor.companyId, next);
  await audit(actor, actor.companyId, "deactivated", "subscription", actor.companyId, {});
  return json({ ok: true, access: accessMode(next) });
}

async function listAdminCompanies(actor: Actor): Promise<Response> {
  if (!(await ownerReady(actor))) return json({ error: "This screen is for the Slam Witness owner." }, 403);
  const rows = await sql<{
    id: string;
    name: string;
    created_at: string;
    email: string;
    plan: "none" | "paid";
    status: string;
  }>(
    `select c.id, c.name, c.created_at, u.email, s.plan, s.status
     from companies c
     join users u on u.company_id = c.id and u.role = 'owner'
     left join subscriptions s on s.company_id = c.id
     order by c.created_at desc`,
  );
  return json({
    companies: rows.map((row) => {
      const sub: SubscriptionState = { ...emptySubscription(), plan: row.plan || "none", status: row.status || "pending" };
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
        account: accountLabel(sub),
      };
    }),
  });
}

async function setCompanyAccess(request: Request, actor: Actor): Promise<Response> {
  if (!(await ownerReady(actor))) return json({ error: "This screen is for the Slam Witness owner." }, 403);
  const body = await readJson(request);
  const companyId = text(body.companyId, 80);
  const action = text(body.action, 20);
  if (action !== "activate" && action !== "deactivate") return json({ error: "Choose activate or deactivate." }, 400);
  const companies = await sql("select id from companies where id = $1", [companyId]);
  if (!companies[0]) return json({ error: "That company was not found." }, 404);
  const current = await subscriptionOf(companyId);
  const next: SubscriptionState = action === "activate"
    ? { ...current, plan: "paid", status: "active", periodEnd: null }
    : { ...current, status: "inactive" };
  await saveSubscription(companyId, next);
  await audit(actor, companyId, action === "activate" ? "activated" : "deactivated", "subscription", companyId, { by: actor.email });
  return json({ ok: true, account: accountLabel(next) });
}

async function webhook(request: Request): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if ((stripeMode(key) !== "test" && stripeMode(key) !== "live") || !secret) return json({ error: "Stripe webhook is not configured." }, 503);
  const stripe = new Stripe(key);
  const raw = await request.text();
  if (raw.length > 1_000_000) return json({ error: "That upload is too large." }, 413);
  const event = stripe.webhooks.constructEvent(raw, request.headers.get("stripe-signature") ?? "", secret);
  const object = event.data.object as { metadata?: { companyId?: string }; customer?: string; client_reference_id?: string };
  let companyId = companyIdFromStripeObject(object as unknown as Record<string, unknown>);
  if (!companyId && typeof object.customer === "string") {
    const rows = await sql<{ company_id: string }>("select company_id from subscriptions where stripe_customer_id = $1", [object.customer]);
    companyId = rows[0]?.company_id ?? "";
  }
  if (!companyId) return json({ ok: true });
  const exists = await sql("select id from companies where id = $1", [companyId]);
  if (!exists[0]) return json({ ok: true });
  const next = reduceBilling(await subscriptionOf(companyId), event as unknown as { type: string; data: { object: Record<string, unknown> } });
  await saveSubscription(companyId, next);
  await audit(null, companyId, "billing", "subscription", companyId, { type: event.type, plan: next.plan, status: next.status });
  return json({ ok: true });
}

async function exportCompany(actor: Actor): Promise<Response> {
  if (actor.role !== "owner") return json({ error: "Only the owner can export the company." }, 403);
  const [company, users, locations, inspections, ncrs, events] = await Promise.all([
    sql("select id, name, location_word, address, inspector_name, created_at from companies where id = $1", [actor.companyId]),
    sql("select id, email, name, role, created_at from users where company_id = $1", [actor.companyId]),
    sql("select * from locations where company_id = $1", [actor.companyId]),
    sql("select id, type_id, report_number, status, reference, area, inspection_date, responses, created_at, signed_at from inspections where company_id = $1", [actor.companyId]),
    sql("select * from ncrs where company_id = $1", [actor.companyId]),
    sql("select actor_name, action, entity_type, entity_id, at, detail from audit_events where company_id = $1 order by at", [actor.companyId]),
  ]);
  return json({ company: company[0], users, locations, inspections, ncrs, audit: events });
}

async function databook(actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (accessMode(sub) !== "full") return json({ error: "Pay the €2,000 fee before exporting the databook." }, 402);
  const inspections = await sql("select report_number, status, type_id, reference, area, inspection_date from inspections where company_id = $1", [actor.companyId]);
  const ncrs = await sql("select number, status, priority, severity, description, due_date, close_note from ncrs where company_id = $1", [actor.companyId]);
  return json({ databook: { inspections, ncrs } });
}

async function deleteCompany(request: Request, actor: Actor): Promise<Response> {
  if (actor.role !== "owner") return json({ error: "Only the owner can delete the company." }, 403);
  const body = await readJson(request);
  const companies = await sql<{ name: string }>("select name from companies where id = $1", [actor.companyId]);
  if (text(body.confirm, 80) !== companies[0]?.name) return json({ error: "Type the company name to confirm." }, 400);
  await sql("delete from companies where id = $1", [actor.companyId]);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}

async function listAudit(actor: Actor): Promise<Response> {
  const rows = await sql(
    "select actor_name, action, entity_type, entity_id, at, detail from audit_events where company_id = $1 order by at desc limit 50",
    [actor.companyId],
  );
  return json({ events: rows });
}

async function getSettings(actor: Actor): Promise<Response> {
  const rows = await sql("select name, location_word, address, inspector_name from companies where id = $1", [actor.companyId]);
  return json({ settings: rows[0] ?? null });
}

async function patchSettings(request: Request, actor: Actor): Promise<Response> {
  if (actor.role === "inspector" || actor.role === "client") return json({ error: "This role cannot change company settings." }, 403);
  const body = await readJson(request);
  await sql(
    "update companies set name = coalesce(nullif($1,''), name), location_word = coalesce(nullif($2,''), location_word), address = $3, inspector_name = $4 where id = $5",
    [text(body.name, 80), text(body.locationWord, 40), text(body.address, 160), text(body.inspectorName, 80), actor.companyId],
  );
  return json({ ok: true });
}
