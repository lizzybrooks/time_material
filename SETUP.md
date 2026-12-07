# Time Material: joining the group

Visitors who haven't joined see "Our next meeting will be in February 2027. Join the
group for more information." and a **join the group** button. Members see the meeting
details instead, and their name and email go on a list only you can read.

## One-time setup (about 15 minutes, all in the Firebase console)

1. **Project.** Go to https://console.firebase.google.com and create a project
   (for example "time-material"). Google Analytics is not needed.
2. **Web app.** Project settings (gear icon) → General → "Your apps" → add a Web app.
   Copy the `firebaseConfig` values into `firebase-config.js`.
3. **Sign-in methods.** Build → Authentication → Get started → Sign-in method:
   - **Google**: enable it and pick your support email.
   - **Email/Password**: enable it, then turn on **Email link (passwordless sign-in)**.
     You can leave the plain password option off.
4. **Allowed sites.** Authentication → Settings → Authorized domains → add
   `timematerial.org` (and `www.timematerial.org` if you use it).
5. **Database.** Build → Firestore Database → Create database (production mode, any
   nearby location). Then the **Rules** tab: paste in `firestore.rules` and Publish.
6. **Meeting details.** In Firestore → Data, start a collection named `meeting`, with a
   document named `next` holding one field: `details` (string), for example:
   `Our next meeting is Saturday, February 13, 10:30am to 12:30pm, at Sam's studio, 123 Example St. Kids are welcome.`
   This sentence replaces the "Our next meeting…" line for signed-in members.
7. **Optional, nicer emails.** Authentication → Templates → Email address sign-in:
   you can change the sender name to "Time Material" and edit the wording.

Then commit the changed files (`index.html`, `sketch.js`, `members.js`,
`firebase-config.js`) and GitHub Pages publishes them as usual.

## Attendance list

Members see who's attending the next meeting, and an **add my name** /
**remove my name** link. The list belongs to the `date` field in `meeting/next`
(any label, for example `2027-01-30`). When you set up the following meeting,
change `details` **and** `date`: the new date starts an empty list, and the old
list stays in Firestore under `attending/<old date>` for your records.

If `date` is missing, the list is kept under `attending/next`.

## Day to day

- **Change the meeting details:** edit `meeting/next` → `details` in Firestore, and
  `date` when it's a new meeting. Members see it the next time they load the page.
- **See who's coming:** Firestore → `attending` → the meeting's date → `people`.
- **See who's joined:** Firestore → `members`. Each entry has name, email, how they
  signed in, and when they joined.
- **Email everyone:** copy the addresses from `members` into the BCC line of an email
  from your own account.
- **Remove someone:** delete their entry in `members` (and, if you like, their line in
  Authentication → Users).

## Good to know

- **Sign-in emails on the free plan:** Firebase sends at most 5 email-link sign-ins a
  day. Google sign-ins don't count. If someone hits the limit, the page asks them to try
  tomorrow or message @time.material. Adding a billing account (the "Blaze" plan) raises
  the limit; check Firebase's pricing page for current costs.
- **Leaving:** members can click "leave the group", which deletes their entry. Firebase
  sometimes keeps their sign-in record (it asks for a recent sign-in before deleting it);
  you can delete that by hand in Authentication → Users.
- **Privacy:** the meeting details and the member list live only in the database, never
  in the site's code, so viewing the page source doesn't reveal them.
