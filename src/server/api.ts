import Stripe from "stripe";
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
  PLAN_PRICE,
  accessMode,
  addDays,
  canAddLocation,
  canAddUser,
  emptySubscription,
  reduceBilling,
  stripeMode,
  type PlanId,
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

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text) return {};
  const value = JSON.parse(text) as unknown;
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
    plan: PlanId;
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

function publicUser(actor: Actor, sub: SubscriptionState) {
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
  };
}

export async function handleApi(request: Request, path: string): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !allowWrite(request) && path !== "billing/webhook") {
    return json({ error: "This request was refused." }, 403);
  }
  try {
    if (path === "billing/webhook" && method === "POST") return webhook(request);
    if (path === "auth/signup" && method === "POST") return signup(request);
    if (path === "auth/login" && method === "POST") return login(request);
    if (path === "auth/logout" && method === "POST") return logout(request);
    if (path === "auth/forgot" && method === "POST") return forgot(request);
    if (path === "auth/reset" && method === "POST") return resetPassword(request);
    if (path === "auth/me" && method === "GET") return me(request);
    if (path === "invites/accept" && method === "POST") return acceptInvite(request);
    const actor = await actorFrom(request);
    if (!actor) return json({ error: "Sign in required." }, 401);
    const sub = await subscriptionOf(actor.companyId);
    if (path === "invites" && method === "POST") return createInvite(request, actor, sub);
    if (path === "invites" && method === "GET") return listInvites(actor);
    if (path === "locations" && method === "GET") return listLocations(actor);
    if (path === "locations" && method === "POST") return createLocation(request, actor, sub);
    if (path === "inspections" && method === "GET") return listInspections(actor);
    if (path === "inspections" && method === "POST") return saveInspection(request, actor, sub);
    if (path.startsWith("inspections/") && method === "PATCH") return saveInspection(request, actor, sub, path.split("/")[1]);
    if (path === "ncrs" && method === "POST") return closeOrCreateNcr(request, actor, sub);
    if (path === "photos" && method === "POST") return savePhoto(request, actor, sub);
    if (path.startsWith("photos/") && method === "GET") return readPhoto(actor, path.split("/")[1] ?? "");
    if (path === "sync" && method === "POST") return syncPush(request, actor, sub);
    if (path === "billing/checkout" && method === "POST") return checkout(request, actor, sub);
    if (path === "billing/portal" && method === "POST") return portal(request, actor, sub);
    if (path === "billing/status" && method === "GET") return json({ subscription: publicUser(actor, sub) });
    if (path === "billing/local-complete" && method === "POST") return localComplete(request, actor);
    if (path === "billing/cancel" && method === "POST") return cancelLocalPlan(actor, sub);
    if (path === "export" && method === "GET") return exportCompany(actor);
    if (path === "export/databook" && method === "GET") return databook(actor, sub);
    if (path === "account/delete" && method === "POST") return deleteCompany(request, actor);
    if (path === "audit" && method === "GET") return listAudit(actor);
    if (path === "settings" && method === "GET") return getSettings(actor);
    if (path === "settings" && method === "PATCH") return patchSettings(request, actor);
    return json({ error: "Not found." }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The request failed.";
    return json({ error: message }, 400);
  }
}

async function signup(request: Request): Promise<Response> {
  const body = await readJson(request);
  const companyName = text(body.companyName, 80);
  const name = text(body.name, 80);
  const email = text(body.email, 160).toLowerCase();
  const password = text(body.password, 200);
  const locationWord = text(body.locationWord, 40) || "Yard";
  if (companyName.length < 2 || name.length < 2 || !email.includes("@") || password.length < 10) {
    return json({ error: "Enter a company, your name, a valid email and a password of at least 10 characters." }, 400);
  }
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
  await sql(
    "insert into subscriptions (company_id, plan, status) values ($1,'none','none')",
    [companyId],
  );
  const actor: Actor = { id: userId, companyId, email, name, role: "owner" };
  await audit(actor, companyId, "created", "company", companyId, { name: companyName });
  const token = await issueSession(userId);
  return json(
    { user: publicUser(actor, emptySubscription()) },
    201,
    { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) },
  );
}

async function login(request: Request): Promise<Response> {
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const password = text(body.password, 200);
  const rows = await sql<{ id: string; company_id: string; email: string; name: string; role: string; password_hash: string }>(
    "select id, company_id, email, name, role, password_hash from users where email = $1",
    [email],
  );
  const row = rows[0];
  if (!row || !(await checkPassword(password, row.password_hash))) return json({ error: "Email or password is wrong." }, 401);
  const actor: Actor = { id: row.id, companyId: row.company_id, email: row.email, name: row.name, role: row.role };
  const token = await issueSession(row.id);
  return json({ user: publicUser(actor, await subscriptionOf(actor.companyId)) }, 200, { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) });
}

async function logout(request: Request): Promise<Response> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await sql("delete from sessions where token_hash = $1", [sha256(token)]);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}

async function forgot(request: Request): Promise<Response> {
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const rows = await sql<{ id: string }>("select id from users where email = $1", [email]);
  const user = rows[0];
  let devLink: string | undefined;
  if (user) {
    const token = newToken();
    await sql("update users set reset_token_hash = $1, reset_expires = $2 where id = $3", [sha256(token), addDays(new Date(), 1), user.id]);
    if (showDevLinks()) devLink = `${originOf(request)}/reset?token=${token}`;
  }
  return json({ ok: true, devLink });
}

async function resetPassword(request: Request): Promise<Response> {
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
  await sql("update users set password_hash = $1, reset_token_hash = null, reset_expires = null where id = $2", [await hashPassword(password), user.id]);
  return json({ ok: true });
}

async function me(request: Request): Promise<Response> {
  const actor = await actorFrom(request);
  if (!actor) return json({ user: null });
  const companies = await sql<{ name: string; location_word: string }>("select name, location_word from companies where id = $1", [actor.companyId]);
  return json({ user: publicUser(actor, await subscriptionOf(actor.companyId)), company: companies[0] ?? null });
}

async function createInvite(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can invite people." }, 403);
  if (accessMode(sub) !== "full") return json({ error: "Choose a plan before inviting people." }, 402);
  const body = await readJson(request);
  const email = text(body.email, 160).toLowerCase();
  const role = text(body.role, 20);
  if (!email.includes("@")) return json({ error: "Enter an email." }, 400);
  if (!["admin", "manager", "inspector", "client"].includes(role)) return json({ error: "Choose a role." }, 400);
  if (role === "client" && sub.plan !== "projects") return json({ error: "Client sign-off login is on the Projects plan." }, 402);
  const users = await sql<{ count: string }>("select count(*)::text as count from users where company_id = $1", [actor.companyId]);
  const pending = await sql<{ count: string }>("select count(*)::text as count from invites where company_id = $1 and accepted_at is null and expires_at > now()", [actor.companyId]);
  const count = Number(users[0]?.count ?? 0) + Number(pending[0]?.count ?? 0);
  if (!canAddUser(sub.plan, count)) return json({ error: "This plan allows up to 15 people." }, 402);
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
  return json({ error: "Choose a plan to change records.", code: "choose_plan" }, 402);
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
  const countRow = await sql<{ count: string }>("select count(*)::text as count from locations where company_id = $1", [actor.companyId]);
  if (!canAddLocation(sub.plan, Number(countRow[0]?.count ?? 0))) return json({ error: "This plan includes one site." }, 402);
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

async function saveInspection(request: Request, actor: Actor, sub: SubscriptionState, existingId?: string): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  if (actor.role === "client") return json({ error: "A client can sign off, not edit the checklist." }, 403);
  const body = await readJson(request);
  const typeId = text(body.typeId, 40);
  if (sub.plan === "pilot" && sub.pilotReportType && typeId !== sub.pilotReportType) {
    return json({ error: "The pilot includes one report type." }, 402);
  }
  const id = existingId || text(body.id, 80) || crypto.randomUUID();
  const current = await sql<{ id: string; status: string }>("select id, status from inspections where id = $1 and company_id = $2", [id, actor.companyId]);
  const responses = JSON.stringify(Array.isArray(body.responses) ? body.responses : []);
  const signature = text(body.inspectorSignature, 200000);
  const status = text(body.status, 20) || "draft";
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

async function savePhoto(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  const blocked = requireFull(sub);
  if (blocked) return blocked;
  const body = await readJson(request);
  const content = text(body.content, 1_800_000);
  const inspectionId = text(body.inspectionId, 80);
  const owned = await sql("select id from inspections where id = $1 and company_id = $2", [inspectionId, actor.companyId]);
  if (!owned[0] || content.length < 20) return json({ error: "The photo could not be stored." }, 400);
  const id = crypto.randomUUID();
  await sql(
    "insert into photos (id, company_id, inspection_id, name, content_type, content) values ($1,$2,$3,$4,$5,$6)",
    [id, actor.companyId, inspectionId, text(body.name, 80) || "photo.jpg", "image/jpeg", content],
  );
  return json({ id }, 201);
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
  const body = await readJson(request);
  const ops = Array.isArray(body.ops) ? body.ops : [];
  const ids: string[] = [];
  for (const op of ops) {
    if (!op || typeof op !== "object") continue;
    const record = op as Record<string, unknown>;
    if (record.kind === "inspection") {
      const saved = await saveInspection(new Request("http://local", { method: "POST", body: JSON.stringify(record.payload) }), actor, sub, text(record.id, 80));
      const parsed = await saved.json() as { id?: string };
      if (parsed.id) ids.push(parsed.id);
    }
  }
  return json({ synced: ids });
}

async function checkout(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can choose a plan." }, 403);
  const body = await readJson(request);
  const plan = text(body.plan, 20);
  if (plan !== "team" && plan !== "projects" && plan !== "pilot") return json({ error: "Choose Team, Projects or Pilot." }, 400);
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const mode = stripeMode(key);
  if (mode === "live") return json({ error: "Live payments are not enabled. The owner turns them on separately." }, 400);
  if (mode === "missing") {
    return json({ url: `/checkout?plan=${plan}&local=1`, local: true });
  }
  const stripe = new Stripe(key);
  const price = await ensurePrice(stripe, plan);
  let customer = sub.stripeCustomerId;
  if (!customer) {
    const created = await stripe.customers.create({ email: actor.email, name: actor.name, metadata: { companyId: actor.companyId } });
    customer = created.id;
    await saveSubscription(actor.companyId, { ...sub, stripeCustomerId: customer });
  }
  const origin = originOf(request);
  const session = await stripe.checkout.sessions.create({
    mode: plan === "pilot" ? "payment" : "subscription",
    customer,
    line_items: [{ price, quantity: 1 }],
    success_url: `${origin}/app?checkout=success`,
    cancel_url: `${origin}/choose-plan?canceled=1`,
    metadata: { companyId: actor.companyId, plan, reportType: "weld-visual" },
    subscription_data: plan === "pilot" ? undefined : { metadata: { companyId: actor.companyId, plan } },
  });
  return json({ url: session.url });
}

async function ensurePrice(stripe: Stripe, plan: "team" | "projects" | "pilot"): Promise<string> {
  const lookup = `test:${plan}`;
  const stored = await sql<{ stripe_price_id: string }>("select stripe_price_id from billing_prices where lookup_key = $1", [lookup]);
  if (stored[0]) return stored[0].stripe_price_id;
  const spec = PLAN_PRICE[plan];
  const price = await stripe.prices.create({
    currency: "eur",
    unit_amount: spec.amount,
    recurring: spec.recurring ? { interval: "month" } : undefined,
    lookup_key: lookup,
    product_data: { name: spec.name },
  });
  await sql("insert into billing_prices (lookup_key, stripe_price_id) values ($1,$2) on conflict (lookup_key) do nothing", [lookup, price.id]);
  return price.id;
}

async function portal(request: Request, actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role === "client") return json({ error: "A client cannot manage billing." }, 403);
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (stripeMode(key) !== "test" || !sub.stripeCustomerId) return json({ url: "/choose-plan?manage=local" });
  const stripe = new Stripe(key);
  const session = await stripe.billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: `${originOf(request)}/app`,
  });
  return json({ url: session.url });
}

async function localComplete(request: Request, actor: Actor): Promise<Response> {
  if (stripeMode(process.env.STRIPE_SECRET_KEY?.trim() ?? "") === "test") {
    return json({ error: "Use Stripe Checkout." }, 404);
  }
  const body = await readJson(request);
  const plan = text(body.plan, 20);
  const card = text(body.card, 24).replace(/\s/g, "");
  if (card !== "4242424242424242") return json({ error: "That test card was declined." }, 402);
  if (plan !== "team" && plan !== "projects" && plan !== "pilot") return json({ error: "Choose a plan." }, 400);
  const next = reduceBilling(await subscriptionOf(actor.companyId), {
    type: "checkout.session.completed",
    data: { object: { customer: "local", metadata: { plan, reportType: text(body.reportType, 40) || "weld-visual" } } },
  });
  await saveSubscription(actor.companyId, next);
  await audit(actor, actor.companyId, "subscribed", "subscription", actor.companyId, { plan, mode: "local" });
  return json({ ok: true, access: accessMode(next), plan: next.plan });
}

async function cancelLocalPlan(actor: Actor, sub: SubscriptionState): Promise<Response> {
  if (actor.role !== "owner" && actor.role !== "admin") return json({ error: "Only an owner or admin can cancel." }, 403);
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (stripeMode(key) === "test" && sub.stripeCustomerId) {
    const stripe = new Stripe(key);
    const session = await stripe.billingPortal.sessions.create({ customer: sub.stripeCustomerId, return_url: `${originOf(new Request("http://local"))}/app` });
    return json({ url: session.url });
  }
  const next = { ...sub, status: "canceled" };
  await saveSubscription(actor.companyId, next);
  await audit(actor, actor.companyId, "canceled", "subscription", actor.companyId, { plan: sub.plan });
  return json({ ok: true, access: accessMode(next) });
}

async function webhook(request: Request): Promise<Response> {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (stripeMode(key) !== "test" || !secret) return json({ error: "Stripe test webhook is not configured." }, 503);
  const stripe = new Stripe(key);
  const raw = await request.text();
  const event = stripe.webhooks.constructEvent(raw, request.headers.get("stripe-signature") ?? "", secret);
  const object = event.data.object as { metadata?: { companyId?: string }; customer?: string };
  const companyFromMeta = object.metadata?.companyId;
  let companyId = companyFromMeta ?? "";
  if (!companyId && typeof object.customer === "string") {
    const rows = await sql<{ company_id: string }>("select company_id from subscriptions where stripe_customer_id = $1", [object.customer]);
    companyId = rows[0]?.company_id ?? "";
  }
  if (!companyId) return json({ ok: true });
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
  if (sub.plan !== "projects" || accessMode(sub) !== "full") return json({ error: "Databook export is on the Projects plan." }, 402);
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
