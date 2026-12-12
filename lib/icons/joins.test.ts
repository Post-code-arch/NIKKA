import { describe, expect, it } from "vitest";
import { ICON_SOURCES, sourceHash } from "@/components/icons";
import { JOINS } from "@/components/icons/joins.generated";

describe("icon joins (rounded inner angles)", () => {
  it("are generated from the current icon drawings (npm run icons:joins)", () => {
    const stale = Object.entries(ICON_SOURCES)
      .filter(([name, source]) => JOINS[name]?.from !== sourceHash(source))
      .map(([name]) => name);
    expect(stale).toEqual([]);
  });

  it("only cover icons that still exist", () => {
    expect(Object.keys(JOINS).filter((name) => !(name in ICON_SOURCES))).toEqual([]);
  });
});
