import { describe, expect, it } from "vitest";
import { locationLabel, locationWord, recordTitle } from "./location";

describe("location labels", () => {
  it("uses the company word for the record title", () => {
    expect(recordTitle(locationWord({ locationWord: "Factory" }))).toBe("Factory record");
    expect(recordTitle(locationWord({ locationWord: "  " }))).toBe("Yard record");
  });

  it("uses a location's own type and name", () => {
    expect(locationLabel({ locationType: "Factory", locationName: "Factory record - Durban Plant 2" })).toBe(
      "Factory record - Durban Plant 2",
    );
    expect(locationLabel({ locationType: "Workshop", locationName: "" })).toBe("Workshop record");
  });
});
