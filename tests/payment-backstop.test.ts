import { expect, test } from "vitest";
import { buildAnalysis } from "../src/lib/analyze";
import { withRules } from "../src/lib/rules";

test("a hedged payment mention dropped by the model stays visible as Unclear", async () => {
  const text = "No online ordering for our restaurant website, just the menu. Maybe UPI checkout later.";
  const candidates = await withRules(async () => [])(text, "website");
  const payment = buildAnalysis(text, "website", candidates).items.filter((i) => i.category === "payment");
  expect(payment.map((i) => i.status)).toEqual(["unclear"]);
});
