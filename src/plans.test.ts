import { describe, expect, it } from "vitest";
import { OFFER } from "./plans";

describe("plans", () => {
  it("offers one once-off price", () => {
    expect(OFFER.title).toBe("Slam Witness – €2,000 once-off, full access for your company");
    expect(OFFER.price).toBe("€2,000 once-off");
  });
});
