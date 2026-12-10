# Learning web app (brainstorm notes, paused)

Status: **brainstorm paused on 2026-12-10, not designed or approved yet.** Resume from
"Open questions" below. Nothing here has been built.

**Outdated premise:** these notes assume the LingoNest server, which 0.9.0 removed (the
extension now calls Groq directly). Saved words and a phone app would need their own
storage and hosting: decide that first when resuming.

## Why

Study English conveniently **on the phone**, using material from real work on the computer:
the words looked up and the grammar mistakes made while writing with the extension.

## Decided so far

- **Saving words is explicit.** Only words the user saves with a **Save** button (on the
  dictionary card in the extension) go into the vocabulary notebook. Looking a word up saves
  nothing.
- **Mobile web app**, served by the LingoNest server and reached through the existing
  Cloudflare Tunnel (e.g. `https://lingonest.<domain>/app`).
- **Learning methods:** spaced repetition + active recall as the backbone for vocabulary;
  words learned in the context sentence where they were met; writing your own sentence with
  the word (generation). The Feynman technique was discussed and **dropped**.
- **No self-grading** (no Again / Hard / Good / Easy buttons). Cards are graded by the app:
  - the card shows the context sentence with a blank plus a Vietnamese hint, and the user
    **types the English word**;
  - small typos are tolerated (e.g. "deprecaed" counts as close);
  - scheduling adapts automatically: right on the first try → longer interval; wrong, or a
    hint used (first letter) → the word comes back sooner.
- **Grammar practice ("make it correct")**: "find and fix the error" exercises. The AI writes a
  *new* sentence containing the same kind of mistake the user made before (e.g. *discuss
  about*); the user types the corrected sentence; the AI grades it and explains briefly. Fresh
  sentences each time, so the rule is learned rather than the answer. Each mistake type has
  its own review schedule.
- **Mistakes report**: kept, as a separate page (most frequent mistake types, each with
  examples from the user's own sentences). Not an exercise inside the session.

### Proposed session (~8–10 minutes)

```
1. Vocabulary: due cards → type the word in the blank → auto-graded → full card (IPA, 🔊, examples)
2. Grammar: 3–5 "find and fix the error" sentences → type the fix → AI grades and explains
3. Write one sentence with a word just reviewed → AI corrects it
4. Summary: cards reviewed, streak, how many are due tomorrow
```

## Open questions (resume here)

1. **Grammar source**: only the user's own mistakes, or also a general grammar path (e.g.
   B1–B2 topics: articles, present perfect, conditionals, prepositions) prioritising the
   user's mistakes? Own-mistakes-only has nothing to practise on day one and never covers
   topics the user hasn't written yet.
2. **Card direction**: assumed *writing* (recall the English word from context + Vietnamese
   hint) because the user mostly uses the writing features. Not confirmed; *reading*
   (recognise the meaning) was the alternative.
3. **How mistakes are captured**: every grammar correction saved automatically, or opt-in?
   (Privacy change: today the server deliberately stores no text.)
4. **Login on the phone**: API token typed once, Cloudflare Access email login, or other.
5. Reminders / notifications, offline use, number of items per session.

## Technical implications (for the later design)

- Data must move to the server: a database (SQLite in a Docker volume) for saved words, review
  state, mistakes and grammar exercise history. Browser-only history cannot reach the phone.
- The server will start **storing user text** (saved words with context, corrected sentences).
- Mistake classification: reuse the `/v1/explain` idea to tag each correction with a mistake
  type (articles, tense, prepositions, word choice, …).
- Extension: add a **Save** button to the dictionary card (popup and in-page panel) that sends
  the word, its context sentence and the lookup data to the server.
- Reuse: dictionary data (IPA, in-context meaning, bilingual examples), browser
  text-to-speech, `/v1/correct` for "write a sentence", the eval harness to check new prompts.

## Other pending items (not part of this feature)

- Popup opens with a short delay: waiting for the user's details (how long, Inspect popup →
  Console errors, comparison with another extension's popup).
