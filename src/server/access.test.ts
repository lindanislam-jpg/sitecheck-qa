import { describe, expect, it } from "vitest";
import { allowRate, handleApi } from "./api";

function cookieFrom(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

async function call(path: string, body?: unknown, cookie = "", method?: string): Promise<Response> {
  const verb = method ?? (body ? "POST" : "GET");
  return handleApi(new Request(`http://local/api/${path}`, {
    method: verb,
    headers: { "content-type": "application/json", cookie },
    body: verb === "GET" || body === undefined ? undefined : JSON.stringify(body),
  }), path);
}

describe("company isolation", () => {
  it("keeps each company's locations private until the owner activates the account", async () => {
    const signup = await call("auth/signup", {
      companyName: "Harth Fabrication",
      name: "Aoife Kernan",
      email: "aoife@harth.example",
      password: "correct-horse",
      locationWord: "Factory",
    });
    expect(signup.status).toBe(201);
    const signupBody = await signup.json() as { user: { companyId: string; status: string }; paymentUrl: string };
    expect(signupBody.user.status).toBe("pending");
    const payment = new URL(signupBody.paymentUrl);
    expect(payment.searchParams.get("prefilled_email")).toBe("aoife@harth.example");
    expect(payment.searchParams.get("client_reference_id")).toBe(signupBody.user.companyId);
    const cookie = cookieFrom(signup);
    const other = await call("auth/signup", {
      companyName: "Other Works",
      name: "Sam Other",
      email: "sam@other.example",
      password: "correct-horse",
      locationWord: "Plant",
    });
    const otherCookie = cookieFrom(other);
    process.env.SLAM_OWNER_PASSWORD = "correct-horse";
    const ownerSignup = await call("auth/signup", {
      companyName: "Slam Witness",
      name: "Lindan",
      email: "lindanislam@gmail.com",
      password: "correct-horse",
      locationWord: "Yard",
    });
    expect(ownerSignup.status).toBe(403);
    const owner = await call("auth/login", { email: "lindanislam@gmail.com", password: "correct-horse" });
    expect(owner.status).toBe(200);
    const ownerCookie = cookieFrom(owner);

    const blocked = await call("locations", { locationType: "Factory", locationName: "Factory record - Durban Plant 2" }, cookie);
    expect(blocked.status).toBe(402);
    const refused = await call("admin/companies", undefined, cookie);
    expect(refused.status).toBe(403);

    const listed = await call("admin/companies", undefined, ownerCookie);
    expect(listed.status).toBe(200);
    const listedBody = await listed.json() as { companies: Array<{ id: string; email: string; account: string }> };
    expect(listedBody.companies.find((company) => company.email === "aoife@harth.example")?.account).toBe("Pending");

    const paid = await call("admin/companies", { companyId: signupBody.user.companyId, action: "activate" }, ownerCookie);
    expect(paid.status).toBe(200);

    const created = await call("locations", { locationType: "Factory", locationName: "Factory record - Durban Plant 2" }, cookie);
    expect(created.status).toBe(201);

    const mine = await call("locations", undefined, cookie);
    const mineBody = await mine.json() as { locations: unknown[] };
    expect(mineBody.locations).toHaveLength(1);

    const theirs = await call("locations", undefined, otherCookie);
    const theirBody = await theirs.json() as { locations: unknown[] };
    expect(theirBody.locations).toHaveLength(0);

    const second = await call("locations", { locationType: "Workshop", locationName: "Workshop record - Bay 2" }, cookie);
    expect(second.status).toBe(201);

    const invite = await call("invites", { email: "inspector@harth.example", role: "inspector" }, cookie);
    expect(invite.status).toBe(200);
    const inviteBody = await invite.json() as { devLink?: string };
    const token = new URL(inviteBody.devLink || "http://local/join").searchParams.get("token");
    const joined = await call("invites/accept", { token, name: "Malik Okonkwo", password: "correct-horse" });
    expect(joined.status).toBe(201);

    const client = await call("clients", { name: "Cinderwell Mining" }, cookie);
    expect(client.status).toBe(201);
    const clientBody = await client.json() as { id: string };
    const project = await call("projects", {
      name: "North spool frame",
      clientId: clientBody.id,
      locationType: "Factory",
      locationName: "Factory record - Durban Plant 2",
    }, cookie);
    expect(project.status).toBe(201);
    const projectBody = await project.json() as { id: string };
    const shot = await call("photos", { projectId: projectBody.id, content: "a".repeat(40), name: "photo.jpg" }, cookie);
    expect(shot.status).toBe(201);
    const shotBody = await shot.json() as { id: string };
    const caption = await call(`photos/${shotBody.id}`, { caption: "Undercut" }, cookie, "PATCH");
    expect(caption.status).toBe(200);
    const hidden = await call("projects", undefined, otherCookie);
    const hiddenBody = await hidden.json() as { projects: unknown[] };
    expect(hiddenBody.projects).toHaveLength(0);

    const flooded = await call("sync", { ops: Array.from({ length: 21 }, () => ({ kind: "inspection", payload: {} })) }, cookie);
    expect(flooded.status).toBe(413);
    const photo = await call("photos", { inspectionId: "none", content: "x".repeat(1_800_001) }, cookie);
    expect(photo.status).toBe(413);

    const inspectionId = crypto.randomUUID();
    const incomplete = await call("inspections", {
      id: inspectionId,
      typeId: "weld-visual",
      status: "submitted",
      reference: "WJ-1",
      area: "Bay 1",
      inspectorName: "Aoife Kernan",
      inspectionDate: "2026-12-15",
      inspectorSignature: "data:image/png;base64,abc",
      responses: [],
    }, cookie);
    expect(incomplete.status).toBe(400);
    const responses = ["wvi-01", "wvi-02", "wvi-03", "wvi-04", "wvi-05", "wvi-06", "wvi-07", "wvi-08", "wvi-09", "wvi-10"].map((itemId) => ({
      itemId,
      verdict: "pass",
      comment: "",
    }));
    const submitted = await call("inspections", {
      id: inspectionId,
      typeId: "weld-visual",
      status: "submitted",
      reference: "WJ-1",
      area: "Bay 1",
      inspectorName: "Aoife Kernan",
      inspectionDate: "2026-12-15",
      inspectorSignature: "data:image/png;base64,abc",
      responses,
    }, cookie);
    expect(submitted.status).toBe(201);
    const rewrite = await call(`inspections/${inspectionId}`, {
      status: "draft",
      reference: "CHANGED",
      area: "Bay 9",
      inspectorName: "Aoife Kernan",
      inspectionDate: "2026-12-15",
      responses,
    }, cookie, "PATCH");
    expect(rewrite.status).toBe(409);

    const canceled = await call("admin/companies", { companyId: signupBody.user.companyId, action: "deactivate" }, ownerCookie);
    expect(canceled.status).toBe(200);
    const after = await call("locations", { locationType: "Site", locationName: "Site record" }, cookie);
    expect(after.status).toBe(402);
    const captionBlocked = await call(`photos/${shotBody.id}`, { caption: "Later" }, cookie, "PATCH");
    expect(captionBlocked.status).toBe(402);
    const deleteBlocked = await call(`photos/${shotBody.id}`, undefined, cookie, "DELETE");
    expect(deleteBlocked.status).toBe(402);
  });

  it("slows repeated attempts from the same caller", () => {
    const key = `test:${crypto.randomUUID()}`;
    for (let i = 0; i < 3; i += 1) expect(allowRate(key, 3, 60_000)).toBe(true);
    expect(allowRate(key, 3, 60_000)).toBe(false);
  });
});
