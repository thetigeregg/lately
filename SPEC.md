# Lately: product spec

**Status:** living draft, started 2026-12-22. Expect details to be added, removed, or changed.
How it's built is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

Items marked _(proposed)_ are suggested defaults that haven't been explicitly decided.

## Purpose

I live far from many friends and family. Lately should help with two problems:

1. **I don't reach out often enough**, both because I don't think of it and because I put it off.
2. **I lose the thread** of past conversations and what's going on in people's lives.

It is a personal app for one user, on iPhone (currently a 16 Pro), and will never be released.

## Principles

- **Low upkeep.** It should still be useful when I'm being lazy about it.
- **Encourage, don't guilt.** No streaks, scores, or red overdue badges.
- **Give a reason, not just a timer.** Nudges use what's going on in someone's life when possible.
- **Private.** Data leaves the phone only as a locked backup file that I save myself, or as a note I ask Claude to read. No server, no iCloud backup.
- **I decide what's worth tracking.** Claude can suggest things from a note when I ask, but only what I add is kept.

## Core loop

1. **Nudge:** suggests someone, with a reason and an easy first step.
2. **Prep:** a 10-second recap of their life and what to ask about.
3. **Connect:** however I normally reach them. The app doesn't start calls or messages.
4. **Capture:** log it and type or dictate a few lines.
5. **Follow up:** open threads feed the next nudge.

## People

Expected scale: 10-30 people to keep in touch with, plus context people.

| Type              | Nudges           | Purpose                                                                            |
| ----------------- | ---------------- | ---------------------------------------------------------------------------------- |
| **Keep in touch** | Yes, on a rhythm | People I want to stay connected with                                               |
| **Context only**  | Never            | Tangential people who matter to someone else's story, such as a friend of a friend |

- A context person needs only a name; a connection to someone is encouraged.
- They can be created while writing a note about someone else.
- Anyone can be switched between types at any time without losing data.
- Context people come last in the People list, under their own heading, and their news appears with the people I ask about them.

**Person details** (all optional except name): birthday, where they live, time zone, and lasting facts such as gift ideas, allergies, or touchy subjects.

The time zone is picked from a list, which starts from where they live. If it isn't the same time there, their page shows the time and the difference, and Today shows the time.

## Relationships

- People can be connected to me and to each other: spouse, partner, parent, child, sibling, grandparent, grandchild, aunt or uncle, niece or nephew, cousin, in-laws, friend, coworker, or a custom label. For family, a second list offers words such as brother or sister, with the neutral one first. Entering a more specific word later updates the connection.
- A connection is shared by both people, and each side has its own word. Adding one asks for both, unless other connections already show which word fits.
- Family is suggested from the connections there are: if Mom is my mother and Paul is my brother, their pages suggest she's his mother. I add or hide each one. A parent's spouse is suggested as a parent too, unless there are two already. An aunt or uncle is offered to each parent as a sibling until one is added. Two parents are suggested as married unless either is with someone else. In-laws come from marriages. Step-family and great-grandparents aren't worked out.
- A relationship appears on both people's pages, worded correctly for each side.
- Threads from connected people I keep in touch with can appear in a recap: "Ask how Dave's baby is doing."
- Someone I only follow through others, such as a cousin I ask my parents about, is context only. I choose who I "ask about them with", and only those people's pages, Today, and visit recaps show that news. I choose on either one's page, or while connecting them. No one is chosen by default; the news is then only on their own page and in Coming up. Once I've caught up with anyone chosen, Today stops asking about it, though it stays on their pages.
- Being chosen is enough to be asked about, with no thread needed: "Ask about Leo (child) and Sam (spouse)". Today names up to two for each suggestion and moves on to others after a catch-up; pages and visit recaps name everyone. If something's going on with them, that's shown instead. It never makes a suggestion come sooner, and whether I asked isn't tracked.

## Groups and families

- A group, such as "Mom and Dad", shares one rhythm and is suggested once, instead of its members one by one.
- Configurable per group: contact with **anyone** (the default) or **everyone** in it resets the clock. When waiting for everyone, paused members are left out.
- Only keep-in-touch people can be members, and each is in one group at most.
- A member can also be reminded about separately, with their own rhythm. Birthdays always stay per person.
- Logging from a group starts with everyone in it selected.
- Deleting a group keeps its people and their history, but not its own threads.
- One log entry can cover several people.
- A thread can belong to a group as a whole, such as a family's move. While it's open it shows on every member's page. It's resolved once for all of them, and then stays on the group's page.

## Threads

A thread is something ongoing in the life of a person or a group: a new job, a surgery, a move.

- It is open or resolved, with an optional date and updates over time.
- A dated thread can prompt a check-in around that date.
- Threads also cover things I want to tell someone or promised to do.
- Resolved threads remain in the person's history.

## Capture

- Records who, how (call, message on any platform, or visit), when, and an optional note.
- One free-form note, typed or dictated with the iPhone keyboard. Not a form.
- While writing or afterward, I can add threads and people from the note in a tap or two, with an optional date.
- Those threads can be about a group or a person. Logging from a group starts them with the group while everyone in it is selected.
- Can be logged with no note at all, and backdated.
- Calls and visits reset the clock. For messages, I choose between a real catch-up (resets) and a quick hello (doesn't).
- The original note is always kept.

## Suggestions

- Off until I enter my own Claude API key in Settings. The key stays in the iPhone's Keychain, out of app data and backups.
- Under a note, one tap sends it to Claude (Haiku 5.5), which suggests follow-ups with a person and date. Each is added with a tap; someone new is checked with me first.
- Names of people in Lately are replaced with placeholders before sending, and put back in the answer. Other names and details are sent as written. I can see the note as it was sent.
- Nothing is sent on its own.

## Nudges

- Each keep-in-touch person or group has a rhythm: weekly, monthly, quarterly, or custom.
- Days, times, and maximum people per nudge are configurable, and the same for everyone.
- Default: up to two people, Sunday and Wednesday at 18:00. Nothing is sent if nobody's due.
- Birthdays have their own reminder that morning, for keep-in-touch people who aren't paused, and for context people I turn it on for.
- Notifications show only names. A regular nudge opens Today; a birthday, news, or promise opens that person.
- News with a date can have its own reminder, on that day or the day after. Tapping it opens their page. It's left out if I've caught up on or after that day, or if they're paused, themselves or with their group.
- A promise with a date can have its own reminder that day, unless they're paused, themselves or with their group. It's sent even if I've caught up, until I resolve it.
- News or a promise with a date can have its own reminder time, on that day or another. It's then sent at that time instead, whatever the settings and even if I've caught up, until I resolve it. Pausing still silences it.
- Snoozing can be until a day and time I pick. That sends a reminder then, even if nudges are off, unless I've caught up since. Tapping it opens that person or group.
- Each nudge offers: log it, snooze, or skip. People can also be paused.

## Screens

1. **Today:** who to reach out to and why, plus upcoming dates.
2. **People:** groups, the keep-in-touch list, context-only people, and search across everyone.
3. **Person:** recap, open threads, connections, facts, and history.
4. **Visit:** a recap for seeing several people at once, in a group or not. What they share comes first, then each person's news, my promises, and what's good to know. The choice isn't stored. Logging starts with everyone there.
5. **Capture:** reachable from anywhere.
6. **Settings:** nudge timing, suggestions, and backup.

## Data and security

- I back up by saving a file locked with a password, wherever I choose. Today suggests one after a month if something changed, or after a week if there's never been one.
- Restoring shows what's in a backup, then replaces everything.
- App data must also be excluded from the iPhone's own iCloud device backup.
- Face ID: iOS can lock the app from the home screen, so Lately has no lock of its own.

## Not in the first version

- Sharing with a partner or other users
- Starting calls or messages from the app (I use a different platform for each person)
- Automatic call or text tracking (iOS restricts access to that history)
- Accounts, onboarding, and App Store release

## Open questions

- None at the product level right now.
