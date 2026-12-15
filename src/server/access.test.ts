import { describe, expect, it } from "vitest";
import { handleApi } from "./api";

function cookieFrom(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

async function call(path: string, body?: unknown, cookie = ""): Promise<Response> {
  return handleApi(new Request(`http://local/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", cookie },
    body: body ? JSON.stringify(body) : undefined,
  }), path);
}

describe("company isolation", () => {
  it("keeps each company's locations private and suspends access when a plan is canceled", async () => {
    const signup = await call("auth/signup", {
      companyName: "Harth Fabrication",
      name: "Aoife Kernan",
      email: "aoife@harth.example",
      password: "correct-horse",
      locationWord: "Factory",
    });
    expect(signup.status).toBe(201);
    const cookie = cookieFrom(signup);
    const other = await call("auth/signup", {
      companyName: "Other Works",
      name: "Sam Other",
      email: "sam@other.example",
      password: "correct-horse",
      locationWord: "Plant",
    });
    const otherCookie = cookieFrom(other);

    const blocked = await call("locations", { locationType: "Factory", locationName: "Factory record - Durban Plant 2" }, cookie);
    expect(blocked.status).toBe(402);

    const paid = await call("billing/local-complete", { plan: "team", card: "4242424242424242" }, cookie);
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
    expect(second.status).toBe(402);

    const invite = await call("invites", { email: "inspector@harth.example", role: "inspector" }, cookie);
    expect(invite.status).toBe(200);
    const inviteBody = await invite.json() as { devLink?: string };
    const token = new URL(inviteBody.devLink || "http://local/join").searchParams.get("token");
    const joined = await call("invites/accept", { token, name: "Malik Okonkwo", password: "correct-horse" });
    expect(joined.status).toBe(201);

    const canceled = await call("billing/cancel", {}, cookie);
    expect(canceled.status).toBe(200);
    const after = await call("locations", { locationType: "Site", locationName: "Site record" }, cookie);
    expect(after.status).toBe(402);
  });
});
