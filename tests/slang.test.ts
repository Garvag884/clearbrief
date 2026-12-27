import { describe, it, expect } from "vitest";
import { buildAnalysis } from "@/lib/analyze";
import type { CandidateT } from "@/lib/schema";

const cand = (category: CandidateT["category"], label: string, quote: string): CandidateT => ({
  category, label, quote, status: "confirmed", exact: false, negated: false, reason: "",
});
const statusOf = (text: string, c: CandidateT) => buildAnalysis(text, "website", [c], false).items.find((i) => i.category === c.category)!.status;

describe("casual / Gen Z wording", () => {
  const hedged: [string, CandidateT][] = [
    ["ig we need a website", cand("deliverable", "Website", "we need a website")],
    ["idk we want a website", cand("deliverable", "Website", "we want a website")],
    ["we prolly want online ordering", cand("online_ordering", "Ordering", "want online ordering")],
    ["lowkey want a blog page", cand("pages", "Blog", "want a blog page")],
    ["imo we need a shop page", cand("pages", "Shop", "we need a shop page")],
    ["need it kinda soon", cand("launch_date", "Soon", "need it kinda soon")],
    ["budget is 20k ish", cand("budget", "Budget", "budget is 20k ish")],
    ["design should be whatever, ukw", cand("design_style", "Design", "design should be whatever")],
    ["probs need online ordering too", cand("online_ordering", "Ordering", "need online ordering")],
    ["mayb a contact page", cand("pages", "Contact", "contact page")],
    ["make the design fire and aesthetic", cand("design_style", "Design", "design fire and aesthetic")],
    ["budget is roughly 40k ballpark", cand("budget", "Budget", "budget is roughly 40k")],
    ["launch date is up in the air", cand("launch_date", "Launch", "launch date is up in the air")],
  ];
  it.each(hedged)("hedged slang demotes to Unclear: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("unclear");
  });

  const plain: [string, CandidateT][] = [
    ["ngl I need a website", cand("deliverable", "Website", "I need a website")],
    ["tbh we run a bakery in Pune", cand("business_context", "Bakery", "we run a bakery in Pune")],
    ["icl we need a website", cand("deliverable", "Website", "we need a website")],
    ["fr we need a website", cand("deliverable", "Website", "we need a website")],
    ["no cap we need a website", cand("deliverable", "Website", "we need a website")],
    ["bet we need a website", cand("deliverable", "Website", "we need a website")],
    ["lmk when ready. We need a website", cand("deliverable", "Website", "We need a website")],
    ["we need a bigger website", cand("deliverable", "Website", "we need a bigger website")],
  ];
  it.each(plain)("fillers and look-alike words do not demote: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("confirmed");
  });
});

describe("Devanagari Hindi (हिन्दी) wording", () => {
  const hindiHedged: [string, CandidateT][] = [
    ["शायद ऑनलाइन ऑर्डरिंग भी चाहिए", cand("online_ordering", "Ordering", "ऑनलाइन ऑर्डरिंग भी चाहिए")],
    ["डिजाइन कुछ अच्छा और आधुनिक होना चाहिए", cand("design_style", "Design", "डिजाइन कुछ अच्छा और आधुनिक")],
    ["बजट लगभग 50000 है", cand("budget", "Budget", "बजट लगभग 50000")],
    ["बजट 50000 तक है", cand("budget", "Budget", "बजट 50000 तक")],
    ["वेबसाइट जल्दी चाहिए", cand("launch_date", "Launch", "जल्दी चाहिए")],
    ["ऑनलाइन पेमेंट पता नहीं चाहिए या नहीं", cand("payment", "Payment", "ऑनलाइन पेमेंट")],
  ];
  it.each(hindiHedged)("Hindi hedges demote to Unclear: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("unclear");
  });

  it("Hindi danda (।) separates clauses so hedge in next sentence does not leak", () => {
    const text = "मुझे एक वेबसाइट चाहिए। शायद बाद में ऑनलाइन ऑर्डरिंग भी हो।";
    expect(statusOf(text, cand("deliverable", "Website", "मुझे एक वेबसाइट चाहिए"))).toBe("confirmed");
  });

  it("does not treat 'कुछ नहीं' or 'सब कुछ' as vague", () => {
    expect(statusOf("सब कुछ साफ है वेबसाइट चाहिए", cand("deliverable", "Website", "वेबसाइट चाहिए"))).toBe("confirmed");
    expect(statusOf("कुछ नहीं वेबसाइट चाहिए", cand("deliverable", "Website", "वेबसाइट चाहिए"))).toBe("confirmed");
  });
});

describe("romanised Hindi (Hinglish) wording", () => {
  it("confirms clear romanised Hindi requests and ownership", () => {
    expect(statusOf("mujhe ye website banana hai", cand("deliverable", "Website", "mujhe ye website banana hai"))).toBe("confirmed");
    expect(statusOf("content hum bhejenge", cand("content_owner", "Content owner", "content hum bhejenge"))).toBe("confirmed");
    expect(statusOf("meri ek bakery ki dukaan hai", cand("business_context", "Business", "meri ek bakery ki dukaan hai"))).toBe("confirmed");
  });

  const hinglishHedged: [string, CandidateT][] = [
    ["design accha aur mast chahiye", cand("design_style", "Design", "design accha aur mast")],
    ["budget takriban 50000 hai", cand("budget", "Budget", "budget takriban 50000")],
    ["website jaldi chahiye", cand("launch_date", "Launch", "jaldi chahiye")],
    ["online ordering ho sakta hai", cand("online_ordering", "Ordering", "online ordering")],
    ["payment maloom nahi kaise lenge", cand("payment", "Payment", "payment")],
  ];
  it.each(hinglishHedged)("romanised Hindi hedges demote to Unclear: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("unclear");
  });
});
