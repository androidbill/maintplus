# Maint+

Building maintenance log. Staff report problems with photos; admins track them to completion.

- **App:** https://androidbill.github.io/maintplus/
- **Firebase project:** `maintplus-0841`
- **Hosting:** GitHub Pages (deploys automatically on every push to `main`)

## Finish setup (once)

Photos and login management need Firebase's pay-as-you-go **Blaze** plan. It has a free
allowance that a single building is unlikely to exceed, but it does need a payment card.

1. Upgrade: https://console.firebase.google.com/project/maintplus-0841/usage/details
   (set a budget alert while you're there).
2. Turn on Storage: https://console.firebase.google.com/project/maintplus-0841/storage
   → **Get started** (a US region keeps the free allowance).
3. Deploy the server side from this folder:

   ```
   firebase deploy --only firestore:rules,storage,functions
   ```

4. Create your admin account at https://androidbill.github.io/maintplus/#/setup.
   The setup code is in `functions/.env` (not uploaded to GitHub). It only works while
   no admin exists.

## Everyday use

**Staff:** sign in → **Report** → photo, description, location, room number or name, category, urgency.
If there is no signal the report is saved on the phone and sent later (keep the app open
or reopen it once you're back online).

**Admins:**
- **Issues:** counts for to-do, urgent, unassigned and overdue; search and filter.
- Open an issue to set status, assign it, set priority and due date, and add notes or
  "after" photos. Every change is recorded in its history.
- **Export CSV** / **Print** the filtered list.
- **Staff:** add logins, reset passwords, change roles, deactivate.
- **Account:** building name, locations and categories.

**Install on a phone:** open the site, then "Add to Home Screen" (iPhone: Share menu in
Safari; Android: Chrome menu → Install app).

## Development

```
npm install
npm install --prefix functions
npm run emulators    # terminal 1: local Firebase (needs Java)
npm run seed         # once the emulators are up: test logins admin / sam
npm run dev:emu      # terminal 2: app at http://localhost:5173
npm run test:rules   # security-rule tests (stop the emulators first)
```

## Not included yet

- Email or push notifications for new or urgent issues
- Deleting issues (close them as **Won't fix** instead; admins can delete in the Firebase console)
