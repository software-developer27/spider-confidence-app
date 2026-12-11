# Spider Confidence Workbook

A private, offline practice workbook for fear of spiders. Blueprint A, the Mastery Ladder: twelve small steps in five stages, a timer, a peak-fear rating after each attempt, and rules for when a step is cleared.

No account, no cloud database, no external requests. Everything a person enters is stored in the browser's own `localStorage` and never leaves the device. The only thing the app ever sends is an anonymous step count (one word, such as `step-3-cleared`), which people can turn off; see below. The production build carries a Content Security Policy (`connect-src 'self'`) so the browser itself refuses requests to other sites.

## Run it

```
npm install
npm run dev          # http://localhost:5173
```

Open `http://localhost:5173/#/inspect` for the **Protocol Inspector**: the whole protocol on one page, every screen next to a live phone, every rule played through, and a list of what is still open. Nothing in it touches your own saved notes, so you can check the protocol without doing any exercise.

Other commands:

```
npm run check        # typecheck, 132 tests, production build. Must exit 0.
```

Needs Node 20 or newer (tested on 22 and 24). The test command lists the test files itself, so it does not depend on the shell or on Node's own glob support.

```
npm run build        # production build into dist/ (installable, works offline)
npm run preview      # serve dist/ on http://localhost:4173
```

## Put it online (free, Cloudflare Workers)

The repository already holds the Cloudflare settings (`wrangler.jsonc`) and a tiny worker (`worker/index.js`) that serves the app and receives the step counts. The KV list `workbook-signups` is connected there too, so no binding has to be added by hand.

1. **GitHub:** create a repository named `spider-confidence-app` and upload this folder's contents, including `wrangler.jsonc`, `worker/`, `functions/` and `package-lock.json`, but **not** `node_modules/` or `dist/`.
2. **Cloudflare:** Workers & Pages, Create application, import the GitHub repository `spider-confidence-app`.
3. On "Set up your application":
   - Project name: `spider-confidence-app`
   - Build command: `npm run check` (tests run first, so a broken version never goes live)
   - Deploy command: `npx wrangler deploy` (the default)
   - Advanced settings, variable: `NODE_VERSION` = `22`
   - Then **Deploy**.
4. The address looks like `spider-confidence-app.<your-name>.workers.dev`. Open it on a phone, add it to the Home Screen, and check that it opens in flight mode.
5. Copy that address into the **site** project: Settings, Variables and secrets, add `APP_URL` = the address. Then retry the site's deployment, so its "Open the workbook" button leads here.

The same files also work as a Pages project (`functions/api/count.js` plus a `COUNTS` binding), if you ever prefer Pages.

## Anonymous step counts

On by default, shown on the first screen as "Anonymous step counts: on. Nothing you enter leaves this device. Turn off", and switchable in Settings. The About page lists every signal.

| Signal | Sent when |
| --- | --- |
| `started` | the first screen is accepted |
| `first-practice` | the first practice is saved |
| `step-N-cleared` | step N is cleared (1 to 11) |
| `ladder-done` | every practice step is cleared or left open |
| `plan-made` | the booster plan is made |

- `src/engine/counts.ts` decides which milestones a change has reached (pure, tested). An imported backup reaches none, so steps are not counted twice.
- `src/state/counts.ts` is the only code that sends anything: `navigator.sendBeacon("./api/count?e=<word>")`, no body, no cookie, no ID. Tests check that no other file can send and that only allowed words go out.
- Nothing is sent in preview mode, in `npm run dev`, or when the person turned counts off.
- `functions/api/count.js` (used by `worker/index.js`) stores each count in KV as `app:<word>:<time>:<random>`, keeps no IP address or browser details, and lets entries expire after about 13 months. Anyone could send fake counts to that address; for a free workbook that risk is accepted.
- Read the numbers on the site's private stats page (see the site's README).

## Where things live

| Folder | What it holds | May use |
| --- | --- | --- |
| `src/data/protocol.ts` | **All content**: steps, rules, wording, screens, safety text, citations. Edit this file to change what the app says or does. | nothing |
| `src/data/protocol.types.ts` | Types only. | nothing |
| `src/engine/` | Pure rules: clearing, stuck, caps, timers, summary, backup, merge, booster calendar, language check, 26 rule scenarios. No React, no DOM, no storage, no `Date.now()`, no `Math.random()`: time comes from an injected clock. | `data` |
| `src/storage/` | The only code that touches `localStorage`. A memory adapter is used in Preview. | `engine` |
| `src/state/` | App store, boot, Preview presets. | `engine`, `storage` |
| `src/ui/` | Screens, components and the Inspector. Screens hold no wording of their own: they read it from `protocol.ts`. | all |
| `tests/` | Rules, backup, language, isolation, summary, engine, inspector, design. | |

`tests/isolation.test.ts` fails the build if the data or engine layers import React, the DOM or storage code, if the engine reads the system clock, if anything in the app can send data anywhere, if `localStorage` is touched outside `src/storage`, if a resource is loaded from another site, or if `package.json` gains an analytics or AI package.

## Pictures and clips

Everything is in `public/media/` and described in `src/data/protocol.ts` (search for `mDrawing`). Each slot has a list of `frames`:

| Slot | Used by | Files, in the order shown |
| --- | --- | --- |
| `drawing` | Step 1 | `drawing-2.webp`, `drawing-1.webp` (gentler drawing first) |
| `photo-small` | Step 2, and step 3 (easier version) | `far-1.webp`, `far-2.webp` |
| `photo-large` | Step 3 | `close-1.webp`, `close-2.webp` |
| `video` | Step 4 | `clip-1.mp4` (30 s, 960x540, no sound, shown whole, never cropped) |
| `video-standin` | "No spider today" on steps 5 to 11 | `clip-1.mp4` for now: add a second clip and change one line |

- **Two pictures per step, in sequence.** A slot with two pictures shows the first for half of the step's time and the second for the other half, so the total time looking at a picture is unchanged. The switch time is computed from the timer's end time (`frameIndexAt` in `src/engine/media.ts`), so a pause freezes it and a reload cannot skip it. Add or remove a file in a slot's list to change this: three pictures get a third of the time each.
- **Never before a tap.** On the step card, pictures stay hidden until "Show", and both pictures of a pair are shown side by side, so the second one is never a surprise. On the timer screen the picture shows from the start, because tapping Start is the choice to look; "Hide picture" and "Show picture" switch it at any moment. A slot cannot be declared without `revealOnTap`.
- **Clip.** Plays by itself on the timer screen, muted, on a loop, and stops while the timer is paused. If the device asks for reduced motion it waits for a tap and shows controls.
- **Offline.** The pictures and the clip are part of the offline copy (about 1.5 MB in total). The clip is read once from the app's own address and played from memory, because some browsers refuse an offline video that does not answer byte-range requests. That single read is the only use of `fetch` in the app; `tests/isolation.test.ts` fails if it reads anything but a file under `./media/` or sends anything.
- **Format.** WebP at 1200x900 (4:3, no metadata) for pictures, MP4 (H.264) for the clip. Keep a picture under about 200 KB and a clip under about 2 MB.
- **Replace a picture:** put the new file in `public/media/` with the same name (or a new name plus its line in `protocol.ts`), then write its alt text (`description`) and `credit` in the same line. The Inspector's Review tab lists every file that has no credit written down.

## Real-life steps

- Every distance is written in metres or centimetres with feet or inches in brackets: 3 m (10 ft), 2 m (6.5 ft), 1 m (3 ft), 50 cm (20 in). A test fails if a distance is written without both units, and another if a version's label does not match its distance.
- The step card says the step needs a real spider and to start only when it is in view; the Start button reads "The spider is in view: start timer". The timer screen keeps a line saying to keep the real spider in view at that distance.
- **Step 9** clears when one thing differs from the attempt that cleared step 8: the spider, the place or the time of day. The step card shows where and when step 8 was cleared and asks the person to tick what is different; Start waits for at least one tick, and the tick is trusted. A different place or part of the day the app can see also counts. Attempts rated 4 or lower never count toward the stuck screen, so step 9 cannot loop.
- **Never a dead end.** "What next?" offers "Leave this step open and go to the next one" whenever the step is not cleared, the same choice the ladder already had. On the ladder, the first locked step says which step opens it.

## Backup reminder

Not on day one. The banner appears only after practice on 3 different days and at least 7 days after starting; after a backup or "Not now" it stays away for 30 days. The stage card mentions a backup on the same terms. The numbers are in `rules.nudges` in `protocol.ts`.

## How the Inspector stays true

It is generated from `src/data/protocol.ts` and runs the same engine the app runs. A new screen or rule added to the protocol cannot be left out of it: `tests/inspector.test.ts` fails if it is. Its **Review** tab lists what is still open (below).

## Safety and tone, enforced by tests

- The language check (`src/engine/language.ts`) scans every sentence a person can read for clinical words, game or guilt wording, emojis and success-rate percentages.
- Colour contrast is tested: 4.5:1 for text, 3:1 for interactive edges, light and dark.
- No notifications, reminders, streaks, badges, confetti, email capture or accounts. The only reminder is a downloadable `.ics` file.
- The emergency line ("Only in a medical emergency: call 112 (EU).") is on every screen except the running timer and the 20-second wait, in small, quiet text, so it is there when needed without suggesting that fear itself is an emergency.

## Open items

1. **Wording marked `needs review`** (8 places: safety text and the real-spider steps). Kept as written, to be reviewed by a clinician or lawyer before launch.
2. **Picture credits and licences are not written down** for the 6 pictures and the clip (7 files). Add each one's author and licence to its `credit` before launch; the Review tab counts what is missing. Also: have someone who knows spiders confirm that every picture shows a harmless, common house species, and decide whether the clip (a garden spider on its web, not a house spider) should stay for step 4. The second clip for "No spider today" is still the same clip.
3. **Three sources are cited only on the About page**: 36, 19 and 32. No step, rule or screen leans on them.
4. **A design choice to confirm**: an attempt rated 6 or higher, followed by a completed attempt where the rating is skipped, clears the step (two completed attempts in a row). It is documented in the Inspector and covered by a scenario.
5. Known limitations, kept on purpose:
   - An attempt left at the rating for hours can still be rated when the person returns, and is saved into the session it started in.
   - The timer follows the device clock. If the clock is changed by hand during an attempt, the countdown moves with it. A steady (monotonic) timer would not survive a reload, so this was left as it is.
6. **Step 9 takes the person's word** for "a different spider". This follows the step's own task text ("another spider, another place or another time of day"); the original spec checked only place and time of day.

## Outside review (December 2026)

Six AI reviewers read the code independently. Every finding that held up was fixed and most have a test:

- Steps 10 and 11 no longer show a broken "Keep the real spider in view, ." line; only steps that need a spider talk about one, and step 10 shows its own instruction.
- `npm run check` works on Node 20 (it failed there because of a quoted glob).
- A damaged or hand-edited backup is refused with a plain sentence instead of crashing a screen later (dates, the cleared flag, helpers, stuck choices, booster dates, a cleared step with no clearing attempt). Unlocks are worked out again on every load, so a wrongly locked step cannot cause a dead end.
- The error screen has the 112 line, a way to Settings and a download of the saved notes. The Inspector has the 112 line. A paused timer shows the page with the 112 line again.
- "Felt unwell" goes straight to the settle screen.
- "It left" counts from a full 30 seconds (29.5 no longer rounds up).
- A skipped rating clears only when the attempt just before it was completed, whatever stopped it.
- The stuck screen is worked out from saved data, so a reload cannot skip it; a step already left open does not bring it back.
- The 20-minute and 3-attempt limits offer "Done for today" on the step card.
- Step 9 reads each attempt in the clock offset it was made in, so daylight saving cannot change the result. Days are counted the same way.
- "Not now" on the backup reminder keeps it away for 30 days even when an older backup exists.
- The damaged-notes banner can download the kept copy. "Erase everything" also clears a second open tab.
- If the device stops saving during a timer, the timer says so.
- Accessibility: the 20-second wait no longer announces every second, Skip rating moves focus to its choices, rating buttons are at least 44 px wide at 320 px, and the Finder's timer has Pause.
- Wording: "See my plan" on the finished Home card, neutral "change one thing" lines, and the ladder says the starting step can be changed until the first attempt.

## Changes after the second test

- Footer: "Private: nothing you enter leaves this device." and, in quieter text, "Only in a medical emergency: call 112 (EU)."
- Step 9: three ticks (a different spider, place or time of day); Start waits for one; the tick is trusted. Low ratings never bring the stuck screen.
- The 3-attempt and 20-minute limits are a suggestion: "Done for today" first, "Start anyway" as a link.
- Step 10: "A place I avoid" is picked in advance, the hold time is shown once, and the line reads "Stay there. Tap Pause any time." instead of "Eyes on it".
- The workbook starts at **step 1** (the spec said step 2, after the advice to start at moderate difficulty). Before the first attempt, "Start here instead" on steps 1 to 4 moves the start, and steps below it show as "Skipped". The Starting Step Finder still picks a start from the pictures.
- **Colours:** Settings has Match my device (the default), Light and Dark. The choice is saved with the other settings and kept in backups. `tests/design.test.ts` checks that the forced-dark colours stay identical to the device-dark ones.
