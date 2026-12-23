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
| Backup    | Password-protected file, saved by hand; no server                     | Done             |
| Releases  | Tagged on GitHub, shipped to TestFlight ([RELEASES.md](RELEASES.md))  | Needs setup      |

There is no deployed web version and, for now, no over-the-air updates.

## Notifications

- iOS doesn't run the app to work out who's due, so `notification-planner.ts` plans four weeks ahead, assuming nothing changes. `NotificationsService` replaces the plan whenever data or settings change or the app is opened.
- They're scheduled by local date and time, so they keep their hour in another time zone.
- The last one planned asks to open the app. iOS keeps at most 64 waiting.
- `LaunchNotificationTap` (`AppDelegate.swift`) holds the tap that opened the app until Capacitor is ready; otherwise iOS drops it.
- They're off in the browser. Test them in the simulator or on the phone.

## Storage

- The phone holds the only live copy of the data.
- Everything goes through `StorageEngine`, and both engines pass one contract suite.
- If undoing a failed transaction fails too, SQLite storage refuses to go on until the app is reopened, since later writes could be lost with it.
- If SQLite can't be opened, startup stops with a message. The sister apps fall back to a second database and recover through sync, which Lately doesn't have.
- The database is excluded from iCloud device backups (`iosExcludeFromBackup`).
- It relies on iOS file protection; it isn't separately encrypted.

## Backup

- There's no server. Settings makes one file with everything except an unfinished log entry, and the iOS share sheet saves it wherever the owner likes.
- The file is encrypted with AES-256-GCM. The key comes from the password through PBKDF2 (SHA-256, 600,000 rounds), using the web view's own crypto. The password isn't stored; without it the file can't be opened.
- `lastBackup` is recorded only once the share sheet reports that the file was saved, along with a fingerprint of the data, which is how Today notices that something changed since.
- The encrypted file stays in the app's cache until the next backup, because the share sheet can stay open after reporting a cancel.
- Restoring replaces everything in one transaction, so a failure changes nothing. The app can't be used meanwhile: anything saved would write replaced data back.
- When stored data changes shape, old backups must still restore: services fill in missing fields when loading.

## Decisions

### Suggestions from Claude (2026-12-23)

Claude was tested on the same 15 made-up notes as Apple's model below. Haiku 5.5, Sonnet 5.6, and Opus 5.6 all found essentially every thread, with and without placeholders for names, so the cheapest one is used. A note costs a few hundredths of a cent.

The app calls the Claude API directly with my own key, so there's still no server. The key is kept by `KeychainPlugin.swift`, readable only on this phone while it's unlocked. Everything about it is in `src/app/suggestions`.

### No on-device AI (2026-12-22)

Apple's on-device model was tested at pulling threads and people out of notes, on an iPhone 16 Pro with 15 made-up notes. It got 13 of 23 threads completely right; the rest had a wrong detail, usually the date, or were missed. That's not reliable enough to be worth confirming every suggestion.

The test screen and prompt are in git history (commit `434422d`), in case a later model is worth another look.

### No server (2026-12-22)

Automatic encrypted backups to the NAS were planned and dropped: a server, container, and tailnet for one person's few hundred kilobytes wasn't worth it. A backup file saved by hand does the job.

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

A public GitHub repo. Real people, notes, backups, and keys never go in it.

Pull requests run CI, secret scanning, CodeQL, and a Claude review ([RELEASES.md](RELEASES.md)).

## Build order

1. Scaffold the app and tooling. **Done.**
2. Test Apple's model on made-up notes. **Done, and dropped.**
3. People, relationships, threads, and capture. **Done.**
4. Nudges. **Done.**
5. Backup files, before entering real data. **Done.**
6. Groups. **Done.**
7. GitHub repo, rules, and TestFlight. Can move earlier.
