# Lately: architecture

What the app does is in [`SPEC.md`](../SPEC.md). This covers how it's built. Like the spec, it can change.

Baseline: PokePaper (`poke-tcg`), the closest sister app because it's local-first.

## Overview

| Part      | Choice                                                                | Status           |
| --------- | --------------------------------------------------------------------- | ---------------- |
| App       | Angular 22, Ionic 9, Capacitor 9, Node version in `.nvmrc`            | Scaffolded       |
| Platform  | iPhone only, iOS 16 or later, as in the sister apps                   | Scaffolded       |
| Storage   | SQLite on the phone; IndexedDB (Dexie) in the browser for development | Scaffolded       |
| Dictation | The iPhone keyboard's own                                             | Nothing to build |
| Nudges    | Local notifications scheduled on the phone; no Firebase               | Done             |
| Backup    | Encrypted snapshots to one small container on the NAS                 | Not started      |
| Releases  | GitHub releases and TestFlight, as in the sister apps                 | Not started      |

There is no deployed web version and, for now, no over-the-air updates.

## Notifications

- iOS doesn't run the app to work out who's due, so `notification-planner.ts` plans four weeks ahead, assuming nothing changes. `NotificationsService` replaces the plan whenever data or settings change or the app is opened.
- The last one planned asks to open the app. iOS keeps at most 64 waiting.
- `LaunchNotificationTap` (`AppDelegate.swift`) holds the tap that opened the app until Capacitor is ready; otherwise iOS drops it.
- They're off in the browser. Test them in the simulator or on the phone.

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

## Decisions

### No AI (2026-12-22)

Apple's on-device model was tested at pulling threads and people out of notes, on an iPhone 16 Pro with 15 made-up notes. It got 13 of 23 threads completely right; the rest had a wrong detail, usually the date, or were missed. That's not reliable enough to be worth confirming every suggestion, and a cloud model would mean sending private notes off the phone.

The test screen and prompt are in git history (commit `434422d`), in case a later model is worth another look.

### No iPhone Contacts (2026-12-22)

Importing names and birthdays from Contacts was tried and dropped as not needed. People are added by hand.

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
2. Test Apple's model on made-up notes. **Done, and dropped.**
3. People, relationships, threads, and capture. **Done.**
4. Nudges. **Done.**
5. Encrypted backup, before entering real data.
6. GitHub repo, rules, and TestFlight. Can move earlier.
