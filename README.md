# The Study Shack

A website and admin portal for The Study Shack, a tuition academy with several branches. It can be installed on a phone or computer as an app. It is built with MongoDB, Express, React and Node.js, in TypeScript.


## What it does

**For visitors (students and parents)**

- A public website: Home, About us, Contact us, with a 3D hero and scroll animation.
- Find a center: branches on a map, by "near me", by area or PIN code, or by city.
- Book a visit with the teacher at any branch, and change or cancel it from a private link.
- Register as a student in four steps. The teacher approves each registration.

**For students (and their parents, on the same login)**

- A dashboard: what is due and when, attendance this month, unread notifications, the next visit.
- Attendance as a calendar and month by month.
- Study material for each course: notes, links and photos.
- Fees: pay by UPI outside the app, send the transaction ID, and download receipts and a statement.
- Notifications that arrive live, the academy's rules, and a profile.

**For the teacher (one admin for every branch)**

- A dashboard: what is waiting (registrations, payments, visits, overdue fees, messages), fees collected month by month, attendance and students per branch, recent activity.
- Branches, courses and study material, students and enrollments.
- Attendance marking, reports and CSV export.
- Fee reminders, UPI payment checking, cash payments, receipts.
- Notifications and email to a class, a branch or everyone.
- Appointments, rules and contact messages, with an audit log of every change.

**On a phone**, the website itself is the app: it installs to the home screen, opens in its own window, starts without a connection and can send push notifications. See [The app on a phone](#the-app-on-a-phone).

## Screenshots

Taken with the demo data from `npm run seed`, in the dark theme. Every screen also has a light theme.

|                                                                                                                                                                  |                                                                                                                            |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------: |
|                          ![The Home page: headline, a find-a-center box and a particle drawing of pi](docs/screenshots/home.webp) Home                           |       ![Find a center: a list of branches beside a map with pins](docs/screenshots/find-a-center.webp) Find a center       |
|  ![The teacher's dashboard: five tiles of things waiting, a fees chart and attendance by branch](docs/screenshots/admin-dashboard.webp) The teacher's dashboard  | ![The teacher's fees screen: a table of fees with their status](docs/screenshots/admin-fees.webp) Fees in the admin portal |
| ![A student's dashboard: the fee to pay with a countdown, the attendance ring and the next visit](docs/screenshots/student-dashboard.webp) A student's dashboard |   ![A student's attendance: a calendar of marked days](docs/screenshots/student-attendance.webp) A student's attendance    |

<img src="docs/screenshots/student-fees-phone.webp" width="260" alt="A student's fees on a phone: the amount to pay and the list of fees">

A student's fees on a phone.

There are no GIFs: the tools on the development machine can take stills only. The motion (the 3D hero, the pinned scroll stories, the page transitions) is best seen by running the site.

## Technologies used

|                                                    Logo                                                    | Technology         | Used for                                            |
| :--------------------------------------------------------------------------------------------------------: | ------------------ | --------------------------------------------------- |
|   <img src="https://cdn.simpleicons.org/typescript/3178C6" width="24" height="24" alt="TypeScript logo">   | **TypeScript**     | Server, website and shared code                     |
|      <img src="https://cdn.simpleicons.org/mongodb/47A248" width="24" height="24" alt="MongoDB logo">      | **MongoDB**        | Database, run as a replica set so transactions work |
|      <img src="https://cdn.simpleicons.org/express/808080" width="24" height="24" alt="Express logo">      | **Express 5**      | API server                                          |
|        <img src="https://cdn.simpleicons.org/react/61DAFB" width="24" height="24" alt="React logo">        | **React 19**       | Website and admin portal                            |
|     <img src="https://cdn.simpleicons.org/nodedotjs/5FA04E" width="24" height="24" alt="Node.js logo">     | **Node.js**        | Runtime for the API and tools                       |
|     <img src="https://cdn.simpleicons.org/mongoose/880000" width="24" height="24" alt="Mongoose logo">     | **Mongoose**       | MongoDB models and queries                          |
| <img src="https://cdn.simpleicons.org/reactrouter/CA4245" width="24" height="24" alt="React Router logo">  | **React Router**   | Page routing                                        |
| <img src="https://cdn.simpleicons.org/reactquery/FF4154" width="24" height="24" alt="TanStack Query logo"> | **TanStack Query** | Server data on the website                          |
|          <img src="https://cdn.simpleicons.org/zod/3068B7" width="24" height="24" alt="Zod logo">          | **Zod**            | Validation, shared by the server and the website    |
| <img src="https://cdn.simpleicons.org/tailwindcss/06B6D4" width="24" height="24" alt="Tailwind CSS logo">  | **Tailwind CSS 4** | Styling                                             |
|         <img src="https://cdn.simpleicons.org/vite/646CFF" width="24" height="24" alt="Vite logo">         | **Vite**           | Website build tool and dev server                   |
|      <img src="https://cdn.simpleicons.org/greensock/88CE02" width="24" height="24" alt="GSAP logo">       | **GSAP**           | Scroll and page animation                           |
|    <img src="https://cdn.simpleicons.org/threedotjs/808080" width="24" height="24" alt="Three.js logo">    | **Three.js**       | 3D hero scene                                       |
|     <img src="https://cdn.simpleicons.org/maplibre/396CB2" width="24" height="24" alt="MapLibre logo">     | **MapLibre GL**    | The branch map                                      |

## Run it locally

You need Node.js 22 or newer, npm, and MongoDB running as a replica set. All commands are for PowerShell, run in the repo root.

1. Install the packages:

   ```powershell
   npm install
   ```

2. Create your settings file, if `.env` does not exist yet:

   ```powershell
   Copy-Item .env.example .env
   ```

   Then open `.env` and fill in:
   - `JWT_ACCESS_SECRET`: a long random value. The file shows a command that makes one.
   - `ADMIN_PASSWORD`: the teacher's password, at least 8 characters.
   - `ADMIN_EMAIL`: where the teacher's "forgot password" email should go.

3. Set up MongoDB. See [MongoDB on Windows](#mongodb-on-windows) below. You do this once.

4. Create the admin (teacher) login:

   ```powershell
   npm run seed:admin
   ```

   Run it again whenever you change an `ADMIN_` value in `.env`. It updates the same login and signs it out everywhere.

5. Fill the database with demo data, so every screen has something to show:

   ```powershell
   npm run seed
   ```

   **This empties the database first.** It then adds seven branches, courses, forty students with six months of attendance and fees, appointments, messages and rules, and prints the demo logins (see [Demo data](#demo-data)). Everything in it is made up.

   To start with an empty academy instead, skip this step, or run `npm run seed:branches` for the seven demo branches alone.

6. Start the API and the website:

   ```powershell
   npm run dev
   ```

7. Open <http://localhost:5173> for the public website. To sign in as the teacher, open <http://localhost:5173/sign-in> and use `ADMIN_USERNAME` and `ADMIN_PASSWORD`. You land on the admin portal. To sign in as a student, use one of the [demo logins](#demo-data).

   To try a booking, open <http://localhost:5173/book> (see [Appointments](#appointments)). To add courses and post study material, sign in and open Courses (see [Courses and study material](#courses-and-study-material)). To try a registration, see [Registration and students](#registration-and-students).

8. To check the database, open the API's health check at <http://localhost:4000/api/v1/health>. It should answer:

   ```json
   {
     "data": {
       "status": "ok",
       "database": { "connected": true, "replicaSet": true, "replicaSetName": "rs0" }
     }
   }
   ```

Press `Ctrl+C` to stop both servers.

## MongoDB on Windows

The app uses transactions, and MongoDB only allows transactions on a replica set. A replica set with one member is enough for development.

1. Install MongoDB Community Server and the MongoDB Shell. Open PowerShell **as administrator** and run:

   ```powershell
   winget install MongoDB.Server
   winget install MongoDB.Shell
   ```

   The server installs as a Windows service named `MongoDB`. Check it with `Get-Service MongoDB`.

2. Find the config file. It is named `mongod.cfg` and is in the server's `bin` folder:

   ```powershell
   Get-ChildItem "C:\Program Files\MongoDB\Server" -Recurse -Filter mongod.cfg
   ```

3. Open that file in an editor that runs as administrator, and add these lines at the end:

   ```yaml
   replication:
     replSetName: rs0
   ```

4. Restart the service, still in the administrator PowerShell:

   ```powershell
   Restart-Service MongoDB
   ```

5. Open a new PowerShell window so it finds `mongosh`, then start the replica set. You run this once:

   ```powershell
   mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
   ```

6. Check that `.env` has this line:

   ```text
   MONGODB_URI=mongodb://127.0.0.1:27017/study-shack?replicaSet=rs0
   ```

**Alternative:** a free MongoDB Atlas cluster is already a replica set. Create one, copy its connection string, and put it in `MONGODB_URI` in `.env`.

## Commands

| Command                 | What it does                                                                                                                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`           | Starts the API on port 4000 and the website on port 5173. The website forwards `/api` requests to the API.                                                                                                                                      |
| `npm run seed:admin`    | Creates the admin login from the `ADMIN_` values in `.env`, or updates it if it exists. Also clears a locked admin account.                                                                                                                     |
| `npm run seed:branches` | Adds seven made-up demo branches: Chandigarh, Mohali, Panchkula, and Mamun in Pathankot. Safe to run again: a branch that already exists is left as it is. While no branch has appointment hours, it also gives the demo branches made-up ones. |
| `npm run seed`          | **Empties the database**, then fills it with demo data and prints the demo logins. See [Demo data](#demo-data). It refuses to run when `NODE_ENV` is `production`.                                                                              |
| `npm run push:keys`     | Makes the key pair for push notifications and prints the three lines to put in `.env`. Run it once. See [Push notifications](#push-notifications).                                                                                              |
| `npm run test`          | Runs all tests. Tests use a temporary in-memory MongoDB, so they do not need your local MongoDB. The first run downloads a MongoDB binary.                                                                                                      |
| `npm run typecheck`     | Checks TypeScript types in every workspace.                                                                                                                                                                                                     |
| `npm run lint`          | Runs ESLint.                                                                                                                                                                                                                                    |
| `npm run format:check`  | Checks the formatting without changing anything. CI runs this one.                                                                                                                                                                              |
| `npm run format`        | Formats the code with Prettier.                                                                                                                                                                                                                 |

## Email

The app sends email for password resets, registrations, appointments, the teacher's notices, fee reminders and payments. Emails are never sent while a request is being answered. Each one is added to a queue in the database, and a worker inside the API sends it, trying again up to 5 times if sending fails.

**In development nothing is sent.** With `MAIL_TRANSPORT=file` (the default), each email is saved as an `.html` file in `apps/server/storage/mail/`, and its text is written to the `[api]` lines of the `npm run dev` output. Open the file in a browser to see the email, and click its links from there.

**To send real email through Gmail:**

1. Turn on 2-Step Verification for the Google account.
2. Create an app password at <https://myaccount.google.com/apppasswords>.
3. In `.env`, set:

   ```text
   MAIL_TRANSPORT=smtp
   SMTP_USER=the Gmail address
   SMTP_PASS=the 16-letter app password
   ```

   `SMTP_HOST` and `SMTP_PORT` are already set for Gmail. Use the app password, not the account's normal password.

4. Set `ADMIN_EMAIL` to a real address, and run `npm run seed:admin`.
5. Restart `npm run dev`. The API logs which mail mode it started in.

## Appointments

Visitors book a meeting with the teacher on the Book a visit page (`/book`).

- **Hours.** The teacher sets when meetings happen on each branch's page in the admin portal (Branches, then a branch, then "Appointment hours"): hours for each day of the week, and single days off. One teacher takes every meeting, so hours at two branches cannot overlap; saving hours that do is refused, and the message names the other branch.
- **Rules.** Settings holds the rules for every branch: how long a meeting is (30 minutes at first), how far ahead people can book (30 days) and how much notice the teacher needs (12 hours).
- **A booking** starts as "waiting for confirmation". The visitor and the teacher each get an email. The teacher confirms or cancels it under Appointments in the admin portal, and the visitor is emailed either way.
- **The manage link.** Each email to the visitor has a private link (`/appointments/manage/...`) that shows the booking and can cancel it. Nobody needs a login for it, so treat the link like a key.
- **Reminders.** A day before a confirmed meeting the visitor gets a reminder email. The check runs every 10 minutes inside the API, so reminders go out only while the API is running.
- **Times are India time** everywhere, whatever the visitor's device is set to.

In development the emails are files in `apps/server/storage/mail/` (see [Email](#email)). Open one in a browser to follow its manage link.

## Courses and study material

The teacher adds courses and posts study material under Courses in the admin portal.

- **A course** is a board, a class and a subject, and its name is built from the three: `CBSE-10-Mathematics`. Two courses cannot share a name, whatever the capital letters. The form suggests CBSE, ICSE and PSEB, and any other board can be typed.
- **On the website.** A course shows on Home ("Find your board and class") and on a branch's page once it is taught at a branch that is showing. Archiving a course takes it off the website and keeps its study material; deleting removes both.
- **Study material** is posted on a course: a title, text, links and up to 10 photos (JPEG, PNG or WebP, 5 MB each). Pinned items stay at the top.
- **Photos are private.** They are saved in `apps/server/storage/private/materials/`, which no web address reaches. The only way to one is `/api/v1/files/materials/...`, which checks the login on every request. The teacher gets through, and so does a student while they are enrolled in that course.
- **Every upload is re-made** as a WebP at most 1600 px wide, with the camera's hidden data (such as where the photo was taken) removed.

## Registration and students

- **A family registers** at <http://localhost:5173/register>, in five short steps. The account cannot sign in yet: the sign-in page says the registration is waiting for approval.
- **The teacher answers** under Registrations in the admin portal: approve, with the student's courses and monthly fees in the same step, or reject with a reason. The family gets an email either way (in development it is saved in `apps/server/storage/mail/`).
- **An approved student gets an admission number**, such as `SS-2026-0001`. The numbers run in order within a year, and two approvals at the same moment never get the same one.
- **The teacher can also add a student** under Students → Add a student. The server makes a temporary password and shows it once. The student must choose their own password the first time they sign in.
- **A student's page** (Students → open one) holds their photo, their courses and fees, their login (reset the password, disable the account) and their details.
- **The student's portal** now has Study material, which lists only the courses the student is enrolled in, and Profile, where the family can change phone numbers, email addresses and the address.
- **Fees are typed in rupees** and stored in paise: ₹1,500.50 is saved as `150050`.

## Notifications

The teacher writes to students under Notifications in the admin portal, and both portals have a bell that updates by itself.

- **Writing a message.** Notifications → "Write a message": a title, the text, up to 5 photos (for example a printed notice), an optional link, and a switch to send it by email as well.
- **Who gets it.** One student, students picked by search, a branch, a course, a board and class, or everyone. Only active students receive it, and a course means the students enrolled in it now. The screen shows how many people that is before anything is sent.
- **The bell.** A new message raises the count on the bell and shows a small pop-up, with no page reload. It works through a live connection (Socket.io) that the portal keeps open while someone is signed in.
- **Reading.** A message counts as read once the person opens it or presses "Mark as read". The teacher's Sent list shows how many have read each message and who has not.
- **Email** goes to the student's and the parent's address, whichever exist, through the same queue as every other email (see [Email](#email)).
- **Automatic notifications.** The teacher is told about a new registration, a new or cancelled appointment and a new contact message. A student is told when their registration is approved, when an appointment is confirmed or cancelled, and about new study material when the teacher turns on "Tell the students".
- **Photos are private**, like study material: only the teacher and the people the message was sent to can open them.

**To see the bell move:** sign in as the admin in one browser and as a student in another (or in a private window), send a message to that student, and watch the student's bell.

## The app on a phone

The website is also a Progressive Web App (PWA): a website that a browser can install like an app. There is no app store and no second codebase.

- **Install it.** Android, and Chrome or Edge on a computer: press "Install the app" on Home or on the Notifications page. iPhone and iPad: the same place shows the three taps (Share, "Add to Home Screen", "Add").
- **It opens on the right page:** the portal for someone who is signed in, Home for everyone else.
- **Without a connection** the app still opens, and so do the public pages this device has already loaded. The portals need a connection, because fees, attendance and other private data are never saved on the device. Someone who is signed in is told so, and their page opens by itself when the connection is back.
- **New versions.** When the site has been updated, a notice offers "Reload".

All of this is done by a service worker, a small script the browser keeps for the site (`apps/web/src/pwa/service-worker.ts`). It runs only in the built site, never in `npm run dev`.

**To try it on this computer,** keep `npm run dev` running for the API, and in a second window run:

```powershell
npm run build -w @study-shack/web
npm run preview -w @study-shack/web
```

Open <http://localhost:4173> in Chrome and press "Install the app". A real phone needs the site on an `https://` address: browsers allow service workers only there and on `localhost`.

## Push notifications

A push notification reaches a phone or computer even when the app is closed. Every message that lands in someone's Notifications is also sent as a push to each device where they turned it on. It is free: the browsers' own push services deliver it.

**To set it up (once):**

1. Run `npm run push:keys`.
2. Copy the three `VAPID_` lines it prints into `.env`. The private key is a secret. The push services see the address in `VAPID_SUBJECT`, so use one you are happy to share with them.
3. Start the API again. Its log says "Push notifications are on".

Keep the same keys for the life of the site. With new keys, devices have to subscribe again. Without keys, push is off and everything else works as before.

**To use it:** sign in on the built site, open Notifications and turn on "Notifications on this device". A first notification arrives within a few seconds. On an iPhone, add the app to the Home Screen first and open it from there.

- **Signing out stops it** on that device at once. Signing in again there brings it back.
- **The message is encrypted** for that one browser, so the push service cannot read it.

## Fees and payments

Families pay by UPI outside the app and tell the app the transaction ID. The teacher checks it against her bank or UPI app and verifies it by hand. There is no payment gateway.

- **Set up UPI first.** Admin portal → Settings → "UPI payments": the UPI ID, the name families see when they pay, and a picture of the QR code. A fee reminder cannot be sent before one of the two exists.
- **Send a fee reminder.** Fees → "Send a fee reminder": who it is for (the same choices as a notification), a monthly fee for a month or another fee with a name, each student's own monthly fee or one amount for everyone, a due date and a note. The screen shows how many fees it will create, their sum, and who is left out: students who already have a fee for that month, and students with no monthly fee set.
- **The student pays.** Student portal → Fees → "Pay now" shows the amount, the QR code, the UPI ID with a copy button and, on a phone, a "Pay with UPI app" button that opens GPay, PhonePe, Paytm and the like with the amount filled in. After paying, the student types the UPI transaction ID (UTR), the date and, if they wish, adds a screenshot.
- **The teacher verifies.** Fees → "To verify" lists each reported payment. **Verify** marks the fee paid and gives the payment a receipt number (`SSR-2026-0001`, counted per year). **Do not accept** needs a reason; the fee goes back to "to pay" and the student is asked to report it again. The student's pay screen follows along live, with no reload.
- **A transaction ID works once.** A second payment with the same ID is refused. Rejecting a payment frees its ID.
- **Cash.** Open a fee and press "Record cash", or on a student's page press "Record cash" to write down cash for a fee nobody had asked for yet. The fee is paid at once and gets a receipt.
- **Remind unpaid.** Tick fees in the list and press "Remind unpaid" to send those families a fresh notification.
- **Receipts and statements** are PDFs. A receipt shows the amount in figures and in words; a statement lists a student's fees and payments over a range of dates (the financial year, 1 April to 31 March, unless other dates are chosen). The teacher and the student can both download them, and nobody else can.
- **Month by month** (the third tab under Fees) shows what was billed, what has come in and what is still open for each month.

**To try it:** set the UPI details, give a student a course with a monthly fee (Students → the student → Courses), send a monthly fee reminder to that student, then sign in as the student in a private window and report a payment with any ID of 8 or more letters and digits, such as `TEST12345678`. Verify it in the admin window and watch the student's screen.

## Attendance

The teacher marks each class once a day, and each student sees how often they were there.

- **Mark a day.** Admin portal → Attendance: choose the branch, the course and the day (today unless you pick another; a day that has not come cannot be marked). Everyone starts as Present, so only the students who were absent, late or excused need a click. On a keyboard, click one student's status and then type `P`, `A`, `L` or `E`: each key marks the student and moves to the next one.
- **Save, and change it later.** One press of "Save attendance" saves the whole class. Open the same day again to change it; saving again updates the day, it never adds a second copy. "Clear this day" removes a day marked by mistake, such as a holiday.
- **Who is on the list.** The students whose course at that branch had started by that day. A student who joined on the 8th is not on the list for the 7th.
- **The percentage** is (present + late) ÷ (all marked days − excused). A late arrival counts as attended, and an excused day is left out, so it neither helps nor hurts.
- **Reports.** The second tab shows a range of days (the last 30 to begin with), one row for each student or each course, by name or lowest attendance first. "Download CSV" gives the same rows as a file that Excel and Google Sheets open.
- **The absent email.** Settings → "Attendance" has a switch, off to begin with. When it is on, marking a student absent for today or yesterday emails the student's and the parent's address, once.
- **The student's page.** Student portal → Attendance: the last 30 days, a bar for each month, each course, and a calendar of every marked day. Each status has its own icon as well as its colour.
- **On a student's page** in the admin portal there is an Attendance card with the same figures.

**To try it:** give a student a course (Students → the student → Courses), open Attendance, choose that course, mark the student late and save. Sign in as the student in a private window and open Attendance.

## Rules and regulations

The teacher writes the academy's rules and students read them in their portal. The rules are not on the public website.

- **Write a rule.** Admin portal → Rules → "Add a rule": one sentence, and more about it underneath if you wish.
- **Put them in order.** Drag a rule by the handle on its left, or use the up and down arrows on the rule. On a keyboard, move to the handle, press Enter, use the arrow keys, and press Enter again. The new order is saved at once.
- **Hide a rule** with its "Shown to students" switch. A hidden rule stays in your list, without a number, and students do not see it.
- **Tell the students.** When adding or editing a rule, turn on "Tell every student that the rules have changed" to send each student a notification that opens the rules.
- **The student's page.** Student portal → Rules: the numbered list in the teacher's order, with the date of the last change.

**To try it:** add three rules, drag the third to the top and hide the second. Sign in as a student in a private window and open Rules: the order is the same, and the hidden rule is missing.

## Dashboards

Each portal opens on a dashboard, and each dashboard is one request (`GET /api/v1/admin/dashboard`, `GET /api/v1/me/dashboard`) built from the same server functions as the lists behind it, so a number on a tile is always the number of rows in the list it opens.

- **The teacher's dashboard.** Five tiles of things waiting: registrations to answer, payments to verify, visits today, overdue fees and new messages. Each tile opens its list with the right filter already set. Below them: fees collected against fees still open for the last twelve months, attendance this month for each branch, students per branch, and the latest entries of the audit log.
- **A student's dashboard.** The fee to pay first with the days left, attendance for the last 30 days with the current run of classes without an absence, unread notifications, the next booked visit, the newest notifications and the newest study material.
- **Both stay current.** A change anywhere (a payment sent, a message from the website) updates the open dashboard without a refresh.

**To try it:** run `npm run seed`, sign in as the teacher, and press each tile: the list it opens has as many rows as the tile said. Then send a message from Contact us in a private window and watch "New messages" go up by one.

## Demo data

`npm run seed` empties the database and fills it with a small made-up academy, so that every screen, chart and status has something to show. It always builds the same academy, with dates counted back from the day you run it.

| What       | How much                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| Branches   | 7, in Chandigarh, Mohali, Panchkula and Mamun (Pathankot), with appointment hours                        |
| Courses    | 10 active and 1 archived, with 30 posts of study material                                                |
| Students   | 40 with a login, 3 registrations waiting for approval, 1 turned down, 1 who has left                     |
| Attendance | Three classes a week for each course, for about five months, up to yesterday                             |
| Fees       | Six months of monthly fees in every state: paid, being checked, to pay, overdue, not accepted, cancelled |
| Also       | Appointments (today, upcoming and past), contact messages, announcements, rules, and a short audit log   |

**Demo logins** (sign in at <http://localhost:5173/sign-in>):

| Who         | Username                     | Password                     | What they show                                     |
| ----------- | ---------------------------- | ---------------------------- | -------------------------------------------------- |
| The teacher | `ADMIN_USERNAME` from `.env` | `ADMIN_PASSWORD` from `.env` | The admin portal                                   |
| A student   | `riya.singh`                 | `StudyShack@123`             | A fee to pay, a booked visit, unread notifications |
| A student   | `arjun.arora`                | `StudyShack@123`             | A payment the teacher is checking                  |
| A student   | `simran.kaur`                | `StudyShack@123`             | A payment that was not accepted                    |
| A student   | `kabir.kapoor`               | `StudyShack@123`             | An overdue fee                                     |

Every demo student has the same password. `dev.mehta`, `sara.malhotra` and `ayaan.gupta` are waiting for approval, so they cannot sign in until the teacher approves them under Registrations.

Things to know:

- **It is for development only.** The script refuses to run when `NODE_ENV` is `production`. Never run it against a database with real students: it deletes everything except the cache of place searches.
- **The teacher's login is kept**, taken from the `ADMIN_` values in `.env`, exactly as `npm run seed:admin` does.
- **Nothing in it is real.** The names are invented, the emails end in `example.com` (a domain reserved for examples, so no email can reach a real person), the phone numbers start with 90000, and the UPI ID is `studyshack.demo@example`, which is not a real UPI address. Set the academy's own UPI ID under Settings before taking a payment.

## How it is put together

```text
                    ┌────────────────────────────┐
  Browser ─────────►│ Website (React, Vite)      │  apps/web
                    │  public pages, two portals │
                    └─────────────┬──────────────┘
                 /api/v1 (JSON)   │   /socket.io (live events)
                    ┌─────────────▼──────────────┐
                    │ API (Express 5)            │  apps/server
                    │  routes → validate → service│
                    │  email queue, cron, sockets│
                    └──────┬──────────────┬──────┘
                           │              │
                 ┌─────────▼───┐   ┌──────▼───────────────┐
                 │ MongoDB     │   │ storage/ (files)     │
                 │ replica set │   │ public/ and private/ │
                 └─────────────┘   └──────────────────────┘
```

- **One repository, three packages** (npm workspaces). `packages/shared` holds the Zod schemas, enums and types, so the server and the website check a form with the very same rules.
- **The API** is organised by feature (`apps/server/src/modules/<feature>`): a model, its schemas, a service with the rules, thin routes, and tests. Every request is validated, every admin change is written to an audit log, and a change that touches more than one document runs in a transaction.
- **Email and scheduled jobs** run inside the API process: a request only puts an email in a queue, and a worker sends it.
- **Live updates** go through Socket.io: the server tells the open screens what changed, and they fetch it again.
- **The website** is one React app with three areas: the public pages, the student portal and the admin portal. Each area, and each heavy library (the 3D scene, the map, the scroll animation), is downloaded only when it is needed.
- **Files** are re-encoded on upload. Only branch photos are public; everything else (study material, payment screenshots, receipts, student photos) is served through routes that check who is asking.

The full design is in [docs/PLAN.md](docs/PLAN.md): the data model, every API route, every screen, and the reasons.

## Security

- **Every request is checked** against a Zod schema: body, query and address. Text a person typed never becomes part of a database query or a regular expression without being escaped.
- **Permissions are checked on the server** for every route. A student's identity comes from the login token, never from the request, so a student can reach only their own records.
- **Passwords** are hashed with bcrypt (cost 12). Login, reset and appointment tokens are stored only as SHA-256 hashes. Five wrong passwords lock an account for 15 minutes.
- **Rate limits** protect sign-in, password reset, registration, booking, the contact form and place search.
- **Uploads** have size and count limits, are decoded and re-encoded (so a file that is not a real image is refused), and get random names.
- **Text from people is shown as text**, never as HTML: on the website, in emails and in PDFs.
- **The API** sends helmet's security headers, accepts browser calls only from `WEB_ORIGIN`, and limits a JSON body to 100 kB.
- **The built website carries a Content Security Policy** (a `<meta>` tag written at build time by `apps/web/vite.config.ts`): scripts only from the site itself, connections only to the API and the two map services. A policy in a `<meta>` tag cannot forbid other sites from framing the pages, so the web host should also send `X-Frame-Options: DENY`.
- **Secrets** live only in `.env`. `.env.example` lists every setting without its value.
- **Packages:** `npm audit` reports no known vulnerabilities (9 December 2026). Run it again from time to time.

> **Before uploading this project anywhere:** git leaves `.env` out, but a zip of the folder does not. Never upload `.env`: it holds the token secret and the teacher's password.

## Speed

The public pages are built to show their first screen quickly on a mid-range phone:

- **Each public page's heading is in the first download**, and the rest of the page loads beneath it.
- **The first download holds only what every page needs.** The 3D scene, the map, the scroll animation, the animation engine, the form rules and the toasts each load on their own, after the first paint.
- **The map does not start while a page loads.** It shows a light preview of the branches and starts the moment the visitor touches, scrolls or moves the mouse, or presses "Open the map".
- **A branch page asks for its branch while the code is still downloading**, so the two arrive together.

Lighthouse (mobile, production build, 10 December 2026, the better of two runs) gives every public page 91 or more for performance and 100 for accessibility. The scores move a few points from run to run:

| Page          | Performance | Accessibility |
| ------------- | :---------: | :-----------: |
| Home          |     99      |      100      |
| About us      |     93      |      100      |
| Find a center |     100     |      100      |
| A branch page |     100     |      100      |
| Book a visit  |     100     |      100      |
| Contact us    |     99      |      100      |

To measure it yourself, build and serve the production site, then run Lighthouse against it while `npm run dev` is running in another window (the preview forwards `/api` to it):

```powershell
npm run build -w @study-shack/web
npm run preview -w @study-shack/web
npx lighthouse http://localhost:4173/ --only-categories=performance,accessibility --view
```

These scores use Lighthouse's default method, which estimates a slow phone from a fast run. Its stricter method (`--throttling-method=devtools`, which really slows the network and the processor) gives Home and Find a center 90, with the first paint at about 3 seconds, because the site is drawn by JavaScript that has to arrive first. Closing that gap means sending ready-made HTML for the public pages (prerendering). That is left until the site is hosted, where the numbers should be measured again.

Text does not jump when the fonts arrive: until then it is drawn in a system font stretched to take up the same room (the stand-in fonts at the top of `apps/web/src/styles/theme.css`).

## Hosting

The site has not been hosted yet. Whatever host is chosen, it needs:

- **HTTPS.** Installing, opening offline and push notifications do not work without it.
- **One address for everything.** Serve `apps/web/dist`, and forward `/api`, `/socket.io` (with WebSocket upgrades) and `/uploads` to the API.
- **`index.html` for every page address**, such as `/student/fees`. A missing file under `/assets` should be a 404.
- **No long cache on `index.html`, `sw.js` and `manifest.webmanifest`** (`Cache-Control: no-cache`), or people stay on an old version. Files under `/assets` have a hash in their name and can be cached for a year.
- **Settings:** `NODE_ENV=production`, `WEB_ORIGIN` with the site's address, `TRUST_PROXY` with the number of proxies in front of the API, and the `VAPID_` keys.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request once the repository is on GitHub: the formatting check, the type check, lint, all tests, and a production build of the website. It needs no secrets and no database: the tests start their own temporary MongoDB.

The same checks, run by hand:

```powershell
npm run format:check
npm run typecheck
npm run lint
npm run test
npm run build -w @study-shack/web
```

## Maps and place search

Nothing here needs an account or a key.

- **The map** is drawn by MapLibre GL from OpenFreeMap's tiles, which are built from OpenStreetMap data. The credit in the map's corner must stay visible.
- **"Area or PIN code"** is looked up by Nominatim, OpenStreetMap's free search. The website never calls it directly: it asks our API (`GET /api/v1/geocode`), which keeps to Nominatim's rules: at most one request a second, a User-Agent that names the app, and cached answers. A search runs only when the button is pressed, never while typing.
- **Branch photos** are re-encoded on upload (WebP, at most 1600 px, camera details removed) and kept in `apps/server/storage/public/`. That folder is not in git.

Three optional settings in `.env` change the defaults: `GEOCODER_URL`, `GEOCODER_USER_AGENT` and `STORAGE_DIR` (see `.env.example`).

## Placeholder content

The academy has not supplied its real wording yet. Everything below is a stand-in, and each one is marked `PLACEHOLDER` in the file. Replace them all before the site goes live.

| File                                  | What is a stand-in                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/content/site.ts`        | The short description in the footer. (The tagline is the real one.)                                                                          |
| `apps/web/src/content/home-hero.ts`   | The Home headline and the sentence under it.                                                                                                 |
| `apps/web/src/content/home.ts`        | The boards and subjects in the moving strip, every testimonial (invented, shown with a "Sample" badge), and the FAQ answers (to be checked). |
| `apps/web/src/content/about-intro.ts` | The About us headline and the sentence under it.                                                                                             |
| `apps/web/src/content/about.ts`       | Nearly all of it: the history and its years, the teacher's name, qualifications and message, the values, and the achievements.               |

Also made up, outside those files:

- **The demo branches** from `npm run seed:branches` or `npm run seed`: their addresses, phone numbers, timings and appointment hours. Edit or delete them in the admin portal under Branches.
- **Everything else from `npm run seed`**: the students, courses, fees, attendance and messages (see [Demo data](#demo-data)).
- **The teacher's photo and the branch photos** are missing. About shows "The teacher's photo will go here" and "Photos are coming soon" until they are added (branch photos are uploaded in the admin portal).

The numbers on Home and About (branches, cities, students) are real counts from the database, and a count of zero is not shown.

The academy's phone, email and address for the footer and the Contact page are set in the admin portal under Settings.

## Styleguide

While `npm run dev` is running, two extra pages show the design system. They exist in development only and are left out of the production build.

- <http://localhost:5173/styleguide> shows every component and motion effect, in the public layout.
- <http://localhost:5173/styleguide/portal> shows the portal shell: sidebar, top bar, bottom tabs on phones, and the command palette (Ctrl+K).

## Layout

```text
apps/server       Express API
apps/web          React website (Vite)
packages/shared   Zod schemas and types used by the server and the website
docs/PLAN.md      The full plan
docs/screenshots  The pictures in this file
.github/workflows The checks that run on GitHub
```

## Troubleshooting

- **The API stops with `connect ECONNREFUSED 127.0.0.1:27017`.** MongoDB is not running. Run `Get-Service MongoDB`, and start it with `Start-Service MongoDB` from an administrator PowerShell.
- **The health check says `"replicaSet": false`.** MongoDB is running but not as a replica set. Repeat steps 3 to 5 of [MongoDB on Windows](#mongodb-on-windows).
- **Signing in says "Account locked for a short while".** Five wrong passwords lock an account for 15 minutes. For the admin, `npm run seed:admin` unlocks it straight away.
- **The API stops at start with a message about `JWT_ACCESS_SECRET` or another setting.** A value in `.env` is missing or too short. The message names it, and `.env.example` explains each one.
- **"Notifications on this device" cannot be switched on.** The note under the switch says why: no `VAPID_` keys on the server, notifications blocked in the browser, or the development site (push needs the built one).
- **The built site shows an old version.** The service worker answers with its saved copy until you press "Reload" on the notice. You can also close every tab of the site and open it again.
- **The website says it could not reach the API.** The API is not running. Look at the `[api]` lines in the `npm run dev` output for the reason.
