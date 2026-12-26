# Precept Review: build brief

The app is called **Precepts**. The repository keeps its first name, `precept-review`. The domain is `precepts.me`. The public site and the app share it: the site has `/` and its own pages, and the app has the rest (`/record`, `/review`, …). `example.org` below stands for `precepts.me`.

A free, non-profit, multi-user version of an existing personal tool. It is for people who practise with **Buddhist precepts**. Everyone starts with the five or the eight precepts, can change them to fit their own practice, assesses each one daily, and looks back by week or month. Web first, then Android. iOS only if there is concrete demand.

The original page (`reference/index.html`, exported from Claude) is the behavioural reference. If this brief and the page disagree on day, week or precept behaviour, ask. Replace its Notion layer completely; do not port it.

## 1. Scope

**In v1:** everything the current page does (section 4), plus optional sign-in, first-run setup, data export, account deletion, the choice to lock a journal with a key only its writer has (section 8), a Meta tab for requests and progress, and a public SEO site.

**Not in v1:** payments, donations, ads, social features beyond requests and their comments in Meta, AI features beyond checking those requests, Notion sync, streaks or scores (Monthly only counts what was recorded), push reminders, offline editing.

**Tone:** precepts are trainings a person takes on, not rules the app enforces. Never moralize, congratulate or console. State facts only. The five precepts are a starting point, not the scope: people keep whatever precepts they choose, and the wording should always make that plain. They and the eight precepts are the only ones the app itself suggests. Keep wording neutral between traditions, and never explain what a precept requires; that is for the person and their teacher.

## 2. Architecture

One pnpm monorepo:

    apps/site      Astro, static output   -> example.org
    apps/app       Expo + Expo Router     -> example.org/record and so on, Android (iOS later)
    packages/core  Pure TypeScript: dates, precept rules, types, tests
    supabase/      Migrations, SQL functions, database tests

- **Backend:** Supabase (Postgres, Auth). Clients use only the public key. The service-role key never reaches a client or the repo.
- **Web hosting:** Cloudflare, static assets, for both site and app. The only server code is the check of requests made in Meta and the landing page's counts (`apps/app/worker`).
- **Mobile:** Expo Build, Submit and Update.
- **Environments:** try changes on your own computer with `pnpm local`, then one hosted project for everyone. There is no separate staging; the hosted project still has `staging` in its name.

## 3. Data model

Each precept has one wording, which applies to its whole history. There are no versions: a changed wording replaces the old one everywhere. `precept_versions` keeps its name from when there were, and holds exactly one row for each precept.

    precepts
      id uuid pk, user_id uuid, position int, created_at

    precept_versions
      id uuid pk, user_id uuid, precept_id uuid
      title text not null
      boundary text null
      effective_from date null   -- first day on the list; null = always
      retired_on date null       -- exclusive; null = still on the list
      updated_at
      unique (precept_id, user_id)

    assessments
      id uuid pk, user_id uuid, version_id uuid
      date date not null
      status enum: stable | fragile | breached
      observation text null
      updated_at
      unique (version_id, date)

    profiles
      user_id uuid pk, timezone text not null, created_at

While a journal is locked (section 8), `profiles.journal_lock` is set, and each precept and assessment has its title, boundary, status and observation in one `locked` text instead.

**A precept applies on date D when** `(effective_from is null or effective_from <= D) and (retired_on is null or retired_on > D)`.

Constraints, enforced in the database:

- `retired_on >= effective_from` when both are set. Equal dates mean it was removed before it was ever reviewed; hide it.
- Composite foreign keys that include `user_id`, so a row can never point at another user's row.
- Two precepts on the list cannot have the same title (case-insensitive, trimmed). Removed ones do not count. Check inside the write functions.
- Length limits: title 120, boundary 500, observation 2,000.
- All private user data cascades on deletion of the auth user. What was shared in Meta stays without its writer.

Dates are plain dates, never timestamps. "Today" comes from the user's profile time zone. Default it from the device in the first run and let the user change it.

### Access rules

- Row-level security on every table: `user_id = auth.uid()`. Users have no permission to delete rows; history goes only with the account.
- Multi-row changes go through SQL functions that run as the caller (`security invoker`) in one transaction: `save_day`, `change_precepts`, `reorder_precepts`, and for locked journals `save_locked_day`, `change_locked_precepts`, `set_journal_lock`.
- Revoke table access from the anonymous role. Signed-out visitors can only read the list of time zones and add to the landing page's counts.
- **Automated tests with two users** must prove that neither can read, write, link to or delete the other's rows. A failure blocks merging.

## 4. Features carried over

### Record

- Previous and next day, and a Today button. Future days are unavailable.
- Lists every precept that applies that day, plus any already assessed that day, with its boundary.
- Stable, Fragile or Breached, plus an optional observation. There is no way to mark them all at once: going through them one by one is the point.
- Pressing the selected status again clears it only if nothing is saved for it yet.
- An observation without a status cannot be saved. Name the precept that needs one.
- Drafts survive moving between days and tabs. Show the count of unsaved changes, "All saved", or how many are not assessed.
- A missing assessment is **not** Stable. Never infer a status.
- If a record changed elsewhere since it was loaded, save nothing and show the newer value. Fields the user did not edit take the newer value; their own edits are kept. They can then save again. `save_day` receives the values the user saw and compares them with what is stored.

### Review

Two views, Weekly and Monthly, with a switch between them. Review opens on the default one, which is Weekly until someone changes it in Settings; "Change default" leads there. Changing view keeps the same time.

**Weekly**

- Monday to Sunday grid, precepts by day, coloured **and** lettered S, F or B.
- Previous and next week, and a This week button. Future weeks are unavailable.
- A dot marks an observation. The hint that says so shows only in weeks with a review. Selecting a square shows its whole observation below the grid, and "Open this day". The precept, status and date are not repeated. A blank square says why it is blank.
- The key shows a count for each status and highlights one when pressed, along with the precepts and days that have it.
- The last column is Stable days out of assessed days.
- Distinguish: not assessed, not yet due, not on the list.
- Each precept has one row. One removed during the week stays in it, showing the days already reviewed.
- Selecting a precept's name keeps its row in full colour, and selecting a weekday its column, with the weekday itself on a solid block. Everything written there is listed below the grid, under the precept or the date: a small lettered square with the status, the day or the precept it is about, and the whole observation beside it, or below it on phones. A selected day also offers "Open this day". Pressing it again, or Clear, deselects it.
- A day opened from Monthly stands out as a whole column, the same as when its weekday is selected.
- On phones the grid leaves out the Stable column and day numbers, so the squares have room.

**Monthly**

- A compact calendar from Monday to Sunday. Each day is a small square with only its date, on the colour of its status. The key and screen readers name the status. On wide screens the key stands beside the calendar, so that together they are as wide as Weekly.
- A day is Breached if any precept was. Otherwise it is Fragile if any precept was. It is Stable only if every precept on the list that day was assessed as Stable.
- A day with some precepts not assessed, and none Fragile or Breached, has no status. Its square is grey, like a day not assessed at all, and a screen reader hears how many were.
- Previous and next month, and a This month button. Future months are unavailable.
- The key counts days, and highlights them when pressed.
- Selecting a day opens its week in Weekly. Days still to come, or with nothing on the list, can't be selected.
- **By month**, under the calendar: a bar for each of the six months up to the open one, divided into its statuses, with how much was kept and how often it was breached written below. It shows all precepts together, or the one selected in By precept, which stays selected while moving between months. The open month's name is coral. It appears once two of those months have reviews.
- **By precept**, under that: each precept's month, the most breached first, with the same bar and numbers.
- Pointing at a colour in either kind of bar, or tapping it, shows its status, how many and what share, such as "Fragile 4 (17%)".
- Kept is Stable or Fragile, as a percentage of the days assessed. Days not assessed are in none of the numbers. It says 100% only when nothing was breached.
- The numbers stand without comment, praise or comparison with other people. There are no yearly ones for now.

### Precepts

- List in the user's order, each with its boundary. Reorder by dragging a handle that is always there, which also answers to arrow keys and screen readers. A new order is saved as soon as a precept is dropped.
- Add, edit and remove, all saved together with Save changes. There are no dates to choose.
- **Boundary:** what the precept permits and does not permit, in the person's own words. The form asks exactly that, in one line, and the Record tab shows the answer under the precept.
- **Add:** starts today. Adding back a title removed earlier in the same week restores that precept and its reviews, so a week never lists it twice.
- **Edit:** replaces the wording everywhere, including past days. It never asks questions or affects reviews.
- **Remove:** takes it off the list at once. Its last day is yesterday, or today if today is already reviewed. Never delete a precept or its reviews.

### Settings

- Three groups: Preferences (time zone, appearance, the view Review opens on, tour), Your data (save a copy, encryption, start over) and Account (who is signed in, sign out, delete account). Without signing in, Account only offers to sign in, and there is no encryption.
- Every line has the same form: what it is, how it stands, and one action at the end. New settings join a group in that form.

### Look

Quiet words beside one living picture. This replaces the look of the reference page, which now only shows behaviour.

- White (or near-black in dark mode; it starts as the device's, and Settings switches between light and dark), ink and grey, all in Hanken Grotesk at 14, 16 and 20 px, with only the app's name larger. Rank comes from weight, grey and coral, not size. Arrows are drawn chevrons, easy to see even when there is nowhere further to go. Observations are written on a ruled line and fold to two lines until selected, and a line of ink draws along the foot of any text field in use. Words and blocks of colour share one left edge. No boxes, dividers or rounded corners.
- One photograph per view, filling the right side of wide screens and the top of narrow ones, with a hard edge: daisies for Record, roses for Review, a meadow for Settings, a blossoming branch for Meta and the first run, a tree for Precepts and everything else. It is drawn as grain, moves in a slow wind with a gentle swell always passing through it, and follows scrolling late. It bends and springs back when a pointer brushes it or a finger presses it, and stirs, the same way each time, when a status is chosen. Between views, the new photograph surfaces through the grain of the old one, in place.
- One colour: white (or near-black), ink, grey and the coral of the logo. Coral answers what to do next, so a page has one coral action at a time: in Record, the statuses of the next precept to assess, then Save review once all are; in Precepts, Add, then Save changes; in Meta, Make a request, then Comment. Settings has none. It also marks what is new or from the developer in Meta, and names the open month among the months in Monthly. In Review, the statuses themselves lead the eye.
- The tabs, links and everything else are ink. Links that change, remove or go back are grey, and so are dates and details. What is only a hint, such as "No boundary set", is fainter still.
- The statuses are told apart by kind, not by tone: Stable is grey, Fragile is ink (white in dark mode) and Breached is coral, the same in every view. Their names are plain until one is chosen.
- The picture never reflects how a review went.

Minimum touch target 44 px. Status is never shown by colour alone, except in the monthly calendar, where highlighting one in the key picks out its days. Full keyboard and screen-reader support.

### Motion

Quick and calm; people use this daily, so nothing should make them wait.

- Reanimated and Gesture Handler for all app motion. Skia only on mobile, and only if a design needs it. Plain CSS on the public site.
- Swipe between days and weeks, always with buttons as an alternative.
- Solid buttons, such as Save review, and the squares in Review give a little under a press and ease back softly. The selected square keeps its full colour while the others and the names of the other precepts go pale, and its weekday turns bold; it has no border.
- Status buttons fill with colour from the left on press, with a light haptic tap on mobile.
- A selected week square expands into its day.
- Respect the system reduced-motion setting everywhere. The photograph is then still.

## 5. New features

- **Without signing in:** signing in is optional. "Start reviewing" opens the first run directly, and the journal is kept in the browser's local storage, never sent.
  - Record, Review, Precepts, Settings and Export work the same. The rules are in `packages/core/src/device-journal.ts` and match the database's. Meta needs an account, so its tab offers to sign in.
  - Say plainly that such a journal is only on this device, that clearing the browser's data erases it, and that signing in brings it to other devices.
  - Signing in on a device that holds a journal asks what to do with it, before anything is sent. It can move to the account, encrypted first if the person wants, or be erased. "Not now" signs out again and leaves it as it was.
  - If the account already has a journal, the two are joined and nothing in the account is replaced. A precept with the same title is the same one, in the account's wording. Where both have a review of a precept on a day, the account's stays.
  - The move is saved whole or not at all, and can safely be sent twice. The device's copy is erased only after that.
- **Sign-in:** OAuth only, through Supabase Auth. No passwords in v1.
  - Google only, on web and Android.
  - On the web there is no sign-in page. Visitors with no journal on the device always land on the landing page, whose "Sign in" goes straight to Google.
  - On the web, Google returns to `precepts.me` itself, so that is the name people see. The app checks the state and a one-time nonce, and passes Google's signed answer to Supabase. Elsewhere, use the PKCE flow. Keep an exact allowlist of redirect addresses. Request only basic identity (email and profile); store the email and discard the name and photo.
  - Provider secrets live in Supabase and local environment files, never in the repo or a client.
- **First run:** one step at a time, over one photograph that fills the screen, with the landing page's texture and movement. Nothing is saved until the end, and Back works at every step.
  1. Choose where to start: five precepts, eight precepts or custom. Only the choice, with none of the precepts shown yet. An arrow after each one shows that it leads somewhere.
  2. The precepts of that choice, changed in place: reword, write a boundary, remove, add, and drag into order by a handle that is always there. Custom starts empty. The wording is in `starting-precepts.ts` in `packages/core`. They have no boundaries; those are for each person to write. They are ordinary precepts afterwards.
  3. Time zone, found from their location if they allow it. The place is looked up on the device, never sent or kept. Otherwise it starts as the device's, and they can choose another.
  4. Only when signed in: whether to encrypt the journal with a key of their own (section 8). Continuing without is one click away.
  5. Everything once more, with links to the terms and privacy policy, then the app opens.
- **Tour:** starts by itself after the first run, and again from Settings. It leads through every tab with the person's own precepts, pointing at one thing at a time, and explains the three statuses. Skip ends it. People who aren't signed in are also shown where to sign in. In Review it shows made-up weeks and a month of those precepts, marked as examples and never saved: the week as a whole, then a square, a whole day and a precept with what was written, then the month and how it compares with earlier ones. An unfinished tour starts over when the app opens again on that device. A change to something the tour shows changes the tour in the same pull request.
- **Meta:** a tab about the app itself, apart from the others at the right. It lists what is in progress, what people ask for and what was completed, in that order. Each folds away, and all start open.
  - The list shows only a headline of a few words for each request, such as "MCP design". Selecting it opens the request's own page within Meta, with the description and comments.
  - Anyone signed in can ask for a bug fix, a feature or something else, in up to 300 characters and ten times a day. They cannot take it back. Anyone can upvote, and undo it, until it is completed.
  - Before a request is public, an AI (Claude) checks that it is about the app and fit for everyone, rewrites it in plain, neutral wording and gives it a headline. One that passes is published in that wording. One that does not, or could not be checked, waits for an admin under "Needs approval". Its page shows them what its maker wrote and why it was held back, and there an admin corrects the headline and wording and publishes it, or removes it. Its maker is told that an admin will read it.
  - Requests are public to everyone signed in. Who upvoted one is never shown, not even to admins. Only admins see who made one: their email address, on the request's page. Making one upvotes it.
  - Anyone signed in can comment on a public request, in up to 500 characters and thirty times a day. A comment shows its date and only the part its writer has: developer (the superadmin), requestor or other. Comments appear at once, unchecked, and admins can remove them.
  - A request or a comment can carry up to three images, and one person fifteen a day. The app makes them smaller first, which also removes hidden details such as where a photo was taken. They are stored in the database, seen by whoever can see what they belong to, and removed with it. The AI check looks at a request's images too, and holds it back if one shows a person, a private entry or anything unfit. Admins can remove a single image.
  - For admins, Meta switches between two pages: Requests, where they also review, start, complete, move back and remove requests, and Observability, which is the admin page. Starting, completing, moving back and removing are behind three dots on the request's page.
  - When a request made by someone who is not an admin is completed, that person and everyone who upvoted it get a personal notice in the app, once: a small card floating at the top of a phone, or at the bottom of a wide screen. It leads to the completed request, highlighted, with only that part open. Everyone else, and everyone when an admin made it, sees a number beside Meta, which clears when they open it.
  - The same kind of notice tells everyone who upvoted a request when work on it starts, and tells its maker when the developer comments. Both lead to the request's page.
  - The number beside Meta also counts every request that became public, for everyone, and for admins those that came in for review. It counts every new comment by someone else too, for everyone.
  - A request with comments that someone hasn't read stands out in their list and says how many are new, until they open its page.
  - "Start over" and deleting the account leave requests, comments and upvotes in place. After deletion nobody can see whose they were, not even admins.
- **Export:** one button in Settings saves every precept and review as a single file that opens in any spreadsheet (CSV). The app calls it only an export and never names the format. Days without a review are left out, not filled in.
- **Delete account:** in Settings, after a confirmation that offers an export first. It deletes the account and everything private at once, then signs the person out. What they shared in Meta stays, no longer linked to anyone. A public page, `/delete-account`, says how, and that backups keep deleted data for up to 30 days.
- **Import:** a one-off script for the owner's Notion data, run locally. The old "Satisfied (legacy)" status has no equivalent; list those rows and ask the owner. Never convert them to Stable.

## 6. Public site and SEO

- Pages: home, how it works, about, privacy, terms, support, delete account, and articles.
- **Free no-login daily review** at `/try`: works in the browser, sends nothing to the server.
- Static HTML, with a unique title, description and canonical URL per page. Sitemap, robots.txt, Open Graph images, and structured data that matches visible content.
- Lighthouse 95 or higher on mobile for performance, accessibility and SEO.
- The app's addresses say `noindex` (in `apps/app/public/index.html`) and must not be blocked in robots.txt, or crawlers cannot see the instruction.
- Verify in Google Search Console and submit the sitemap at launch.
- Article topics to **validate with keyword data first**: the five precepts, practising the precepts daily, reflecting on a broken precept, precepts for lay practitioners. Write few and make them useful. No mass-generated pages.

## Later: MCP server

Planned after the web launch, not in v1. It would let people read and record reviews from AI apps. To keep this cheap, every read and write rule must live in the database functions or `packages/core`, never only in app screens.

Nothing hosted can read or write a locked journal (section 8), so it could serve only people who haven't locked theirs.

## Later: iOS app

Deferred until there is concrete demand. iPhone users have the web app, which must work well in Safari and when added to the Home Screen.

- The App Store requires a privacy-focused login beside Google, so the iOS app and Sign in with Apple ship together.
- It then also needs: linking a second login in settings (Apple can hide a user's email, so accounts cannot always be matched), and revoking the Apple token on account deletion.
- Until then, avoid Android-only code where a cross-platform option exists, but do not build or test iOS.

## 7. Deployment

- **Pull request:** type check, lint, unit tests, database tests on a fresh local Supabase, and build.
- **Merge to `main`:** run the same checks, unless the pull request already passed them with exactly this code. Then apply migrations to production, then deploy site and app. Migrations must work with the previous app version, because phones update late.
- **Mobile release:** manual trigger. Build, send to Google Play closed testing, then submit.
- **Over-the-air updates:** JavaScript fixes only, limited to a matching runtime version.
- **Backups:** if on Supabase's free plan, run a nightly database dump, **encrypted before upload**, to private storage, kept 30 days. Test a restore before launch.
- **Monitoring:** error reports and uptime checks. Never log titles, boundaries or observations.
- **Admin page:** `/admin` in the app. Admin accounts open it from Meta, as Observability, with only their normal sign-in. Any other account needs the admin password, which can be changed on the page. One superadmin, set when deploying and never named in the code, is the only one who can add or remove admins, on `/admin/accounts`. It shows totals (accounts, reviewing, errors, versions), graphs of the landing page's visits and presses and of how many people joined in each of the last 24 hours, and of how many were retained on each of the last 14 days, and, on `/admin/accounts`, each account's email, when it joined, when it was last active and how many days it reviewed. People who don't sign in are never counted there, because nothing about them is sent. Someone is retained on a day when they saved a review on it and on the day before. Never precepts, statuses or observations. Error reports hold a short code, the screen and the app version, with no user.
- **Analytics:** cookieless, public site only. The landing page counts visits, how far down they go and which buttons they press, each once a visit, as hourly totals kept for a year. They never say who, and are shown on the admin page. Cloudflare Web Analytics adds where visitors come from; its script is only on the public site, never in the app.

## 8. Privacy

Entries can be very personal, and here they also reveal religious belief and may touch on sexual conduct and intoxicants. Many privacy laws give such data extra protection, so ask for clear consent before the public launch and get the privacy policy checked. Collect only email, time zone and what users write, and none of it from people who don't sign in. No ad or tracking SDKs. The text, kind and images of a request made in Meta go to Anthropic to be checked, without saying who wrote it; comments, precepts, statuses and observations are never sent. The privacy policy and store privacy forms must match actual behaviour.

### Locked journals

The app calls this encryption. Be plain that a journal that isn't locked is encrypted in transit and at rest but **not end-to-end encrypted**, so the operator could technically access it.

- Locking is each person's choice, offered in the first run and at any time in Settings, where it can also be turned off or given a new key. Journals that aren't locked work as before.
- A locked journal is end-to-end encrypted: locked and unlocked only on the person's device, by `packages/core/src/journal-lock.ts`.
- **Journal key:** the person writes their own, at least 12 characters. The app never suggests one, never sends it, and the server holds no copy of it, not even a locked one. Losing it means losing the journal. There is no recovery, and the app says so before locking.
- A device remembers the opened key in a form that can't be copied out, until sign-out. On a new device, the person writes the key once.
- **Locked:** precept titles, boundaries, statuses and observations. **Readable to the server:** email, time zone, the days reviewed, the days a precept joined or left the list, and the number and order of precepts. Meta is public and is not locked.
- What the database can't read, it can't check. `packages/core` then holds the rules for titles, lengths and a missing status. The database keeps those for dates and ownership, and compares the locked text itself, which differs with every save, to notice a change made elsewhere.
- Turning locking on or off, or changing the key, rewrites the whole journal in one step or not at all. While a journal is locked, the database refuses readable text from that account.
- Copies made before a journal was locked stay in the backups for up to 30 days. Say so.
- **Be honest about the limit:** a browser runs whatever code the site sends, so this relies on the site serving the published code. Say so on the privacy page, publish fingerprints of each release with a way to compare them, run no outside scripts in the app, and never claim that reading a journal is impossible.

Build it in four pull requests: the locking code; the database; the app with its wording, previewed first; and the means to check it. Have someone who knows encryption read the locking code before the third goes live.

## 9. Build order

Finish and test each step before the next. One pull request per step.

1. Monorepo, CI, and `packages/core` with date and version rules, fully unit tested
2. Database schema, access rules, SQL functions, and two-user tests
3. Google sign-in and first run
4. Precepts tab
5. Record tab
6. Review tab, by week
7. Export and account deletion
8. Public site and `/try`
9. Production launch on web; owner's Notion import
10. Private beta with 5 to 10 people, then fixes
11. Android build, store listing, closed testing, submission

**Web v1 is done when** all section 4 rules have tests, two-user isolation passes, a restore has been tested, and the owner has used it for seven days without needing the old page.

## 10. Working rules for Claude Code

- Read this file and `reference/index.html` before starting. Propose a plan for each step and wait for approval.
- Ask when a rule is ambiguous. Do not add features outside section 1.
- Never commit secrets or real user data. Use invented data in tests.
- Never edit an applied migration; add a new one.

## Owner decisions still open

- Publish as an individual or as a registered non-profit
- Open source or not
- Daily reminders in v1 (would be on-device notifications, mobile only)
