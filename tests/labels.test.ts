import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("eval label file", () => {
  const { universe, samples } = JSON.parse(readFileSync("eval/samples.json", "utf8"));
  it("has 10 samples and every category labelled exactly once", () => {
    expect(samples).toHaveLength(10);
    for (const s of samples) {
      const all = [...s.expected.confirmed, ...s.expected.unclear, ...s.expected.missing, ...(s.expected.notApplicable ?? [])];
      expect(new Set(all).size).toBe(all.length);
      expect(new Set(all)).toEqual(new Set(universe));
    }
  });
});
