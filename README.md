# Maint+

Building maintenance log. Staff report problems with photos; admins track them to completion.

- **App:** https://androidbill.github.io/maintplus/
- **Firebase project:** `maintplus-0841`
- **Hosting:** GitHub Pages (deploys automatically on every push to `main`)

## Create your admin account (once)

Open https://androidbill.github.io/maintplus/#/setup and enter the code from
`setup-code.txt` (kept on your PC, not uploaded to GitHub). It works only once.

## Free plan

Everything runs on Firebase's free (Spark) plan. No payment card is needed.

- Photos are resized to at most 1280 px and compressed (about 300 KB at most) and kept in
  the database. The free 1 GB holds a few thousand of them.
- The daily limits (50,000 reads, 20,000 writes) are far above one building's normal use.
- **Forgotten passwords:** logins made with an email address can reset by email. A plain
  username can't be reset: deactivate it and create a new one.
- Deactivating a login blocks all access to the data.

After changing the rules: `firebase deploy --only firestore`

## Everyday use

**Staff:** sign in → **Report** → photo, description, location, room number or name, category, urgency.
If there is no signal the report is saved on the phone and sent later (keep the app open
or reopen it once you're back online).

**Admins:**
- **Issues:** counts for to-do, urgent, unassigned and overdue; search and filter.
- Open an issue to set status, assign it, set priority and due date, and add notes or
  "after" photos. Every change is recorded in its history.
- **Export CSV** / **Print** the filtered list.
- **Staff:** add logins, email password resets, change roles, deactivate.
- **Account:** building name, locations and categories.

**Install on a phone:** open the site, then "Add to Home Screen" (iPhone: Share menu in
Safari; Android: Chrome menu → Install app).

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
- Deleting issues (close them as **Won't fix** instead; admins can delete in the Firebase console)
