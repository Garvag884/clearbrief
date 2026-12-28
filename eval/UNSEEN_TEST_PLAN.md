# Independent unseen-message check

The 20 labelled examples in `samples.json` were written and iterated on during development. They are useful regression fixtures, not an unbiased accuracy benchmark.

Before submission, ask someone who has not worked on ClearBrief to write and label 8–12 fresh client messages without showing them the current sample set or implementation rules first.

Include a mix of:
- short WhatsApp-style requests and incomplete sentences;
- conditional scope and undecided budgets;
- multiple phases, payment milestones and page-count ranges;
- design preferences attached to different page elements;
- Hindi and Hinglish, including Devanagari digits;
- corrections across more than one client reply;
- product categories that do not identify the client's business.

For each message, have the independent reviewer label Confirmed, Unclear and Missing per relevant category before running the app. Record false-Confirmed separately; do not tune against this holdout and then continue calling it unseen. Preserve the messages and labels as a dated, separate holdout set.
