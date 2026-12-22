# Lately: architecture

What the app does is in [`SPEC.md`](../SPEC.md). This covers how it's built. Like the spec, it can change.

Baseline: PokePaper (`poke-tcg`), the closest sister app because it's local-first.

## Overview

| Part      | Choice                                                                           | Status       |
| --------- | -------------------------------------------------------------------------------- | ------------ |
| App       | Angular 22, Ionic 9, Capacitor 9, Node version in `.nvmrc`                       | Scaffolded   |
| Platform  | iPhone only, iOS 26 or later (Foundation Models and on-device dictation need it) | Scaffolded   |
| Storage   | SQLite on the phone; IndexedDB (Dexie) in the browser for development            | Scaffolded   |
| AI        | Apple Foundation Models through `@capacitor/local-llm`                           | Being tested |
| Dictation | On-device; plugin or our own Swift, to be decided with capture                   | Not started  |
| Contacts  | Community plugin or our own Swift; test on Capacitor 9 first                     | Not started  |
| Nudges    | Local notifications scheduled on the phone; no Firebase                          | Not started  |
| Backup    | Encrypted snapshots to one small container on the NAS                            | Not started  |
| Releases  | GitHub releases and TestFlight, as in the sister apps                            | Not started  |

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

Simulator results, 2026-12-22 (one run each; the iPhone may use a different model):

| Prompt                                      | Usable answers | Threads right | People right |
| ------------------------------------------- | -------------- | ------------- | ------------ |
| First: an `owner` flag on each thread       | 15 of 15       | 0 of 23       | 6 of 13      |
| Second: separate lists and a worked example | 15 of 15       | 14 of 23      | 12 of 13     |

A thread only counts if its person, time, and owner are all right. The most common mistake was attaching a time from elsewhere in the note.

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
2. Test Apple's model on made-up notes. **In progress: needs a run on the iPhone.**
3. People, relationships, threads, and capture.
4. Nudges and contacts.
5. Encrypted backup, before entering real data.
6. GitHub repo, rules, and TestFlight. Can move earlier.
