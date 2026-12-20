# AI and library disclosures
- **Runtime AI:** Google Gemini API free tier via Google AI Studio (model from `GEMINI_MODEL`, default `gemini-3.5-flash-lite`) via REST `generateContent`. It only proposes candidate requirements with quotes; code verifies and classifies. Pasted text is sent to Google for processing and is not stored or logged by this app (note: on the Gemini API free tier, Google may use prompts/responses to improve products, so users are advised not to paste confidential data).
- **Development assistance:** Claude (Anthropic) and Gemini (Google) assisted with code and documents. All output reviewed by the participant.
- **Libraries:** Next.js, React, TypeScript, Tailwind CSS, Zod, Vitest, tsx (all open source, see package.json).
- **No external datasets, no copied third-party code.** Sample texts in `eval/samples.json` are written by the participant.
- **Demo mode** uses canned extraction for one built-in sample and is labelled as such in the UI.
