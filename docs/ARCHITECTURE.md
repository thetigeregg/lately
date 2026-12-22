# Lately: architecture

What the app does is in [`SPEC.md`](../SPEC.md). This covers how it's built. Like the spec, it can change.

Baseline: PokePaper (`poke-tcg`), the closest sister app because it's local-first.

## Overview

| Part      | Choice                                                                           | Status                     |
| --------- | -------------------------------------------------------------------------------- | -------------------------- |
| App       | Angular 22, Ionic 9, Capacitor 9, Node version in `.nvmrc`                       | Scaffolded                 |
| Platform  | iPhone only, iOS 26 or later (Foundation Models and on-device dictation need it) | Scaffolded                 |
| Storage   | SQLite on the phone; IndexedDB (Dexie) in the browser for development            | Scaffolded                 |
| AI        | Apple Foundation Models through `@capacitor/local-llm`                           | Tested; not in capture yet |
| Dictation | On-device; plugin or our own Swift, to be decided with capture                   | Not started                |
| Contacts  | Community plugin or our own Swift; test on Capacitor 9 first                     | Not started                |
| Nudges    | Local notifications scheduled on the phone; no Firebase                          | Not started                |
| Backup    | Encrypted snapshots to one small container on the NAS                            | Not started                |
| Releases  | GitHub releases and TestFlight, as in the sister apps                            | Not started                |

There is no deployed web version and, for now, no over-the-air updates.

## Storage

- The phone holds the only live copy of the data.
- Everything goes through `StorageEngine`, and both engines pass one contract suite.
- If SQLite can't be opened, startup stops with a message. The sister apps fall back to a second database and recover through sync, which Lately doesn't have.
- The database is excluded from iCloud device backups (`iosExcludeFromBackup`).
- It relies on iOS file protection; it isn't separately encrypted.

## Backup (planned)

- After changes, the phone encrypts a complete, versioned snapshot and uploads it when it can reach the server.
- The server only stores and returns dated snapshots. It never has the key.
- One container, reachable only on the tailnet, with an access token as well.
- A recovery key is shown once, to keep in a password manager. Without it, a lost phone means unreadable backups.
- Settings shows when the last backup succeeded, and restoring must be tested before real data is entered.
- Manual export uses the same snapshot format.

## AI (planned)

- One note at a time, with a little context about the person. The model's context window is small.
- It returns structured suggestions. Matching names to people and working out dates is ordinary code.
- The official plugin returns plain text, so the app asks for JSON and validates it. If the format proves unreliable, the alternative is a small Swift plugin using Apple's guided generation.
- **Model test** (Settings → Model test, temporary): 15 made-up notes, scored automatically.

Results on the iPhone 16 Pro (iOS 27), 2026-12-22, one run:

- Usable answers: 15 of 15, in 2.9 seconds on average (1 to 7).
- Threads completely right (person, time, and owner): **13 of 23**. The app showed 15, but its scoring was too lenient and has since been tightened.
- People right: 12 of 13, plus 6 entries that weren't new people (such as "Denver" and "realtor").

It never refused, including notes about surgery, a death, and a breakup.

**Decision:** good enough to suggest, never to save on its own. For capture:

- Run it after the note is saved, so nobody waits for it.
- Always show the original note beside the suggestions, and make each one quick to accept, fix, or drop.
- Clean up in code: drop the note's author and the person talked to from `people`, treat the text "null" as empty, and match names to people already in the app.
- Times are the weakest part. Show them as a guess to confirm, and work out the date in code.
- It can hide hard news ("had a rough month"), so never replace a note with its summary.

## iOS targets

| Scheme   | Bundle ID                          | Name       | Use                            |
| -------- | ---------------------------------- | ---------- | ------------------------------ |
| App DEV  | `io.github.thetigeregg.lately.dev` | Lately Dev | Development, with made-up data |
| App PROD | `io.github.thetigeregg.lately`     | Lately     | Real use                       |

They install side by side with separate data.

```bash
npm start            # browser, http://localhost:4200
npm run sync:ios     # build the web app and copy it into the Xcode project
npm run open:ios     # then run the App DEV scheme
```

## Repository

Planned as a public GitHub repo with the sister apps' rules. Real people, notes, server addresses, and keys never go in it.

CI, CodeQL, secret scanning, and Dependabot are configured here. The release, TestFlight, and Claude workflows come with the GitHub setup, and Docker checks with the server.

## Build order

1. Scaffold the app and tooling. **Done.**
2. Test Apple's model on made-up notes. **Done.**
3. People and relationships (**done**), then threads and capture.
4. Nudges and contacts.
5. Encrypted backup, before entering real data.
6. GitHub repo, rules, and TestFlight. Can move earlier.
