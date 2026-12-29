# Maint+

Building maintenance log. Staff report problems with photos; admins track them to completion.

- **App:** https://androidbill.github.io/maintplus/
- **Firebase project:** `maintplus-0841`
- **Hosting:** GitHub Pages (deploys automatically on every push to `main`)

## Create your admin account (once)

Open https://androidbill.github.io/maintplus/#/setup, enter the code from `setup-code.txt`
(kept on your PC, not uploaded to GitHub), and choose the name, username and password.
It works only once. Then add your building names under **Account**.

## Free plan

Everything runs on Firebase's free (Spark) plan. No payment card is needed.

- Photos are resized to at most 1280 px and compressed (about 300 KB at most) and kept in
  the database. The free 1 GB holds a few thousand of them.
- The daily limits (50,000 reads, 20,000 writes) are far above one building's normal use.
- **Passwords:** an admin can set a new password (or username) for username logins under
  **Staff → Edit**. Email logins reset by email.
- Deactivating or removing a login blocks all access to the data.

After changing the rules: `firebase deploy --only firestore`

## Everyday use

**Reporting:** Report → photos, description, building, location, room, category, urgency and
**who it's assigned to** (required; an admin can set a default under Account). With no signal
the report is saved on the phone and sent when the app is open and back online.

**Working an issue** (assignee or admin), in its **Work order** card:
- **Start work** / **Mark fixed**, or pick a status: New, In progress, Parts ordered, Waiting on
  repairman, Waiting on approval, Scheduled, On hold, Fixed, Won't fix, Duplicate.
- Reassign, set priority, due date, vendor, parts and cost; add a note and photos.
- **Edit report** or **Delete**. Deleted issues are hidden, not erased; admins restore them from
  the **Deleted** view.

**Reporter:** can edit or delete their report while it's still New, and reopen it if the fix
didn't hold.

**Finding things:** views for urgent, not started, waiting, due in 3 days, overdue and no update
for 7+ days; filter by person, or "older than N days".

**Team workload** (everyone): open, urgent, overdue, waiting and stale counts per person; admins
can move all of someone's open issues to another person.

**Admins:** Issues (counts, filters, CSV, print), **Insights** (open work by status and person,
average days to fix, cost), Staff, Audit, and Account (buildings, locations, categories).

**Alerts:** people see a count of their tasks, and a notice when one arrives while the app is
open (Account → Turn on alerts). There are no alerts while the app is closed; that needs a
paid server.

**Install on a phone:** open the site, then "Add to Home Screen" (iPhone: Share menu in
Safari; Android: Chrome menu → Install app).

## Audit log

**Admins → Audit** lists every change (accounts, buildings, settings, issues, updates) with the
values before and after, plus sign-ins, failed sign-ins, sign-outs, password-reset requests, who opened which issue, exports
and prints. The security rules
refuse a change that isn't logged, and nobody can edit or delete entries through the app.
Limits: list screens aren't logged (only opening an issue or the audit log), views and
failed sign-ins made offline may be missed, and whoever owns the Firebase project can still
change data in the Firebase console. Because failed sign-ins are recorded before anyone is
signed in, a stranger could deliberately flood the log and use up the free daily allowance.

## Updates

Signing in (or reopening the app) checks for a newer release and reloads into it. The
☰ menu has **Refresh**, **Share** and **About** (which shows the version).

## Development

```
npm install

npm run emulators    # terminal 1: local Firebase (needs Java)
npm run seed         # once the emulators are up: test logins admin / sam
npm run dev:emu      # terminal 2: app at http://localhost:5173
npm run test:rules   # security-rule tests (stop the emulators first)
```

## Not included yet

- Email or push notifications for new or urgent issues
- Permanently erasing issues (deleting hides them, so the audit history stays complete)
