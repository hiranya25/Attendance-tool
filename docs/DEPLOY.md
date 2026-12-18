# Putting Attendance Desk on InMotion (cPanel)

This guide takes about an hour the first time. You need:
- your cPanel login,
- someone who can sign in to Microsoft 365 as an admin (for step 6),
- a Groq API key (step 7).

The app is a Node.js app with a PostgreSQL database. Everything is bundled, so the server never needs `npm install`.

## 1. Build the upload package

On any computer with Node.js 20 or newer (Windows, Mac or Linux), open a terminal (on Windows: PowerShell) in the project folder and run:

```bash
node deploy/build.mjs
```

This creates `deploy/out/attendance-desk.zip`. It contains:

| File | What it is |
|---|---|
| `app.cjs` | The website and its API |
| `cron.cjs` | The automatic run (reads HR emails, closes the month, emails the report) |
| `cli.cjs` | Admin commands for the server's terminal |
| `public/` | The screens |
| `config.sample.json` | Settings template |

## 2. Create the database

1. In cPanel, open **PostgreSQL Databases**.
2. Create a database, for example `attendance`. cPanel names it `CPANELUSER_attendance`.
3. Create a user with a strong password, for example `attendance`. cPanel names it `CPANELUSER_attendance`.
4. Under **Add User to Database**, add that user to the database. This gives it full access to that database.

Write down the database name, user name and password. The app creates its own tables the first time it starts.

The app can also use MySQL, if you ever move hosts. In `config.json`, set `"client": "mysql2"` and `"port": 3306`.

## 3. Create the address

In cPanel, open **Domains** and create a subdomain, for example `attendance.amipi.com`. A subdomain of its own is simplest.

Set its **Document Root** to `attendance-desk/public` (the folder is created in step 4). Never use `attendance-desk` itself, or the default folder cPanel suggests: the web server would then show your files, including `config.json` with its passwords, to anyone. To change it later: **Domains → Manage**, or in **Terminal**:

```bash
cpapi2 SubDomain changedocroot subdomain=attendance rootdomain=amipi.com dir=attendance-desk/public
```

Make sure it has an SSL certificate (cPanel's **SSL/TLS Status**, then **Run AutoSSL**), so the address starts with `https://`.

## 4. Upload the files

1. In **File Manager**, open your home directory (the folder that contains `public_html`, not `public_html` itself).
2. Upload `attendance-desk.zip` there and **Extract** it. The zip already contains an `attendance-desk` folder, so this creates `/home/USER/attendance-desk`, next to `public_html`.
3. Inside `attendance-desk`, create an empty folder named `storage`. Uploaded files, reports and logs go there.
4. Copy `config.sample.json` to `config.json` and edit it:

| Setting | Value |
|---|---|
| `appUrl` | `https://attendance.amipi.com` |
| `database.user`, `database.password`, `database.database` | From step 2. Leave `client` as `pg`, `host` as `localhost` and `port` as `5432` |
| `sessionSecret` | Any long random text (40+ characters) |
| `microsoft` | Leave empty for now. Step 6 fills it in. |
| `ai.apiKey` | Leave empty for now. Step 7 fills it in. Keep `provider`, `model` and `baseUrl` as they are |
| `sendEmail` | Leave it `false` until you have checked everything (step 8). The tool then records every email it would send without sending it. |

Keep `config.json` private. It holds passwords and must never go inside `public_html`.

## 5. Start the app

cPanel offers one of two screens for Node.js apps. If you see **Setup Node.js App**, follow the steps below. If you only see **Application Manager**, follow "With Application Manager" further down.

1. In cPanel, open **Setup Node.js App**, then **Create Application**.
2. Fill it in:

| Field | Value |
|---|---|
| Node.js version | 20 or newer |
| Application mode | Production |
| Application root | `attendance-desk` |
| Application URL | `attendance.amipi.com` |
| Application startup file | `app.cjs` |

3. Click **Create**, then **Restart**.
4. Straight away, open `https://attendance.amipi.com` (with `https://`, or sign-in will not stick). You should see **Create the first admin account**. Create yours now: until an admin exists, whoever opens the address first can create it. Passwords need at least 8 characters, including a number.
5. Go to **Attendance files** and upload the latest "Month Date Wise Performance" export.

**With Application Manager** (no "Setup Node.js App"), open **Terminal** and run, with your own address:

```bash
uapi PassengerApps register_application name=attendance-desk path=/attendance-desk domain=attendance.amipi.com base_uri=/ deployment_mode=production enabled=1
```

It runs `app.js` from the package with the server's Node.js (for example `/opt/cpanel/ea-nodejs22/bin/node`). To restart the app at any time, for example after changing `config.json`:

```bash
mkdir -p ~/attendance-desk/tmp && touch ~/attendance-desk/tmp/restart.txt
```

Then carry on from point 4 above.

**Check that nothing private shows:** open `https://attendance.amipi.com/config.json`. It must show the app, never the file. If it shows the file, fix the Document Root (step 3) straight away and change the database password.

**If you see an old page** (for example "Index of /" after fixing the folder): some hosts, InMotion included, keep copies of pages in a cache in front of the app. The app tells it not to keep its own answers, but a copy made before can stay for up to an hour. Add `?start` to the address to get past it, or ask the host to purge the nginx cache for the subdomain.

If the page does not load, the error is in `attendance-desk/stderr.log` (cPanel writes it there). Errors while running are also written to `attendance-desk/storage/logs/error.log`.

To check the tool is up at any time, open `https://attendance.amipi.com/api/health`. It shows `"ok": true` when the app and database are working, and the time of the last automatic run. You can give this address to an uptime monitor (for example UptimeRobot) to be alerted if it ever goes down.

If that log says **"permission denied for schema public"**, the database user is not allowed to create tables yet. This happens on newer PostgreSQL versions. Ask InMotion support to run this, using your real names:

```sql
GRANT ALL ON SCHEMA public TO CPANELUSER_attendance;
```

Then restart the app.

### The automatic run (cron job)

1. On the Setup Node.js App screen, copy the command shown at the top. It looks like `source /home/USER/nodevenv/attendance-desk/20/bin/activate && cd /home/USER/attendance-desk`. From it, note the path to `node`: `/home/USER/nodevenv/attendance-desk/20/bin/node`.
2. In cPanel, open **Cron Jobs** and add one that runs every 15 minutes (`*/15 * * * *`):

```bash
cd /home/USER/attendance-desk && mkdir -p storage && /home/USER/nodevenv/attendance-desk/20/bin/node cron.cjs >> storage/cron.log 2>&1
```

Replace `USER` with your cPanel user name, and `20` with the Node.js version you picked. With Application Manager, use the server's Node.js instead, for example `/opt/cpanel/ea-nodejs22/bin/node cron.cjs`.

After the first run, **Rules & calendars → Connections** shows "Last automatic run".

## 6. Connect Outlook (the hr@amipi.com group)

hr@amipi.com is an email **group**, not a mailbox: mail sent to it is copied to each member and there is no inbox of its own to read. So the tool gets its own **shared mailbox** that is a member of the group. Every email sent to hr@ also lands there, and the tool reads only that mailbox, never anyone's personal mail.

A Microsoft 365 admin does this once:

**A. Create the shared mailbox (free, no licence needed)**
1. In the **Microsoft 365 admin center**, open **Teams & groups → Shared mailboxes → Add a shared mailbox**.
2. Name it `Attendance Desk`, with the address `attendance@amipi.com` (any address works; put the same one in `config.json`).

**B. Add it to the hr@ group**
1. Open **Teams & groups → Active teams & groups**, and find **hr@amipi.com** (it may be under *Distribution list* or *Microsoft 365*).
2. Under **Members**, add `attendance@amipi.com`.
3. If the group only accepts mail from people inside the company, nothing else changes. Employees and managers keep writing to hr@ as before.

**C. Register the app that reads and sends from it**
1. Go to **portal.azure.com**, then **Microsoft Entra ID**, then **App registrations**, then **New registration**.
2. Name it `Attendance Desk`, choose "Accounts in this organizational directory only", and click **Register**.
3. On the app's page, copy the **Application (client) ID** and the **Directory (tenant) ID**.
4. Open **Certificates & secrets**, then **New client secret**. Copy the **Value** straight away; it is shown only once.
5. Open **API permissions**, then **Add a permission**, then **Microsoft Graph**, then **Application permissions**. Add `Mail.Read` and `Mail.Send`, then click **Grant admin consent**.
6. **Recommended:** limit the app to the `attendance@amipi.com` mailbox only, so it cannot read anyone else's mail. In Exchange Online this is done with an application access policy, or RBAC for Applications.

**D. Put it in `config.json`**
- Under `microsoft`, fill in `tenantId`, `clientId` and `clientSecret`.
- Set `mailbox` and `sender` to `attendance@amipi.com`, and keep `replyTo` as `hr@amipi.com`.
- Reminders and reports are then sent from attendance@, and replies go to the hr@ group, so HR sees them and the tool reads them too.
- Restart the app (in **Setup Node.js App**, or with `touch ~/attendance-desk/tmp/restart.txt`), then click **Run checks now** on the Rules page. The Outlook line should say **Connected**.

**Test:** send an email to hr@amipi.com ("I'm on sick leave tomorrow"). Within 15 minutes it should appear on the **HR emails** page.

The tool reads mail from three days before it was connected onwards. It never deletes or moves anything in the mailbox.

## 7. Connect the AI that reads HR emails (Groq)

1. Go to **console.groq.com** and sign in (or create a free account for the company).
2. Open **API Keys**, click **Create API Key**, give it a name such as "Attendance Desk", and copy it. It starts with `gsk_`. The key is shown only once.
3. Put it into `config.json` under `ai.apiKey`, restart the app, and click **Run checks now** on the Rules page. The AI line should say **Connected**.

The AI only reads each email and reports who it is about, which days, what kind of absence it is, and how sure it is. The tool's own rules decide what changes.

**Good to know:**
- **Limits.** The free key has a limit on requests and words per minute and per day. The tool waits 10 seconds between emails and reads at most 20 per 15-minute run. If Groq says it is busy, the rest are read on the next run. You can change this with `"maxPerRun"` and `"pauseSeconds"` under `ai` in `config.json`. If the limits are too tight, Groq's paid Developer plan raises them.
- **Model.** `openai/gpt-oss-120b` is one of Groq's main production models. If Groq retires it, pick another from the **Models** page in console.groq.com (for example `llama-3.3-70b-versatile`) and put its name in `ai.model`.
- **Privacy.** HR emails, including sick-leave details, are sent to Groq's service to be read. Check that Groq's terms suit company HR data, and that the founder is happy with it.

**Using another AI instead:**
- NVIDIA Nemotron (free key from build.nvidia.com): set `"ai": { "provider": "nvidia", "apiKey": "nvapi-...", "model": "nvidia/nemotron-3-ultra-550b-a55b", "baseUrl": "https://integrate.api.nvidia.com/v1" }` and restart.
- Claude: set `"ai": { "provider": "anthropic", "apiKey": "sk-ant-...", "model": "claude-opus-5-5" }` and restart.

## 8. Before switching email on

On the screens:
- **People:** add joining and leaving dates, and emails (they help match HR emails to the right person).
- **Rules & calendars, Shift timings:** the times are estimated from September data. Check them with Jainam, correct them, and tick "Confirmed".
- **Rules & calendars, Holiday calendars:** check the dates marked "Check date".
- **Rules & calendars, Month close and reports:** add the people who should receive the monthly report.

By default the tool sends **no emails during the month**: it only reads the emails sent to hr@amipi.com. At month end it emails the PDF report and the attendance Excel to the report recipients. Use **Preview** on the **Emails sent** page to see the report email. Then set `"sendEmail": true` in `config.json` and restart the app.

Reminders to employees and alerts to HR can be turned on later under **Rules & calendars → HR emails**. `docs/CHECKLISTS.md` has short lists to forward to each person involved.

## Everyday use

There is nothing to do except bring in the files. On **Attendance files**, upload:
- the punch system's monthly file. It can also be emailed to hr@amipi.com as an attachment, with `monthdatewiseperformance` in its name.
- Mumbai's monthly attendance sheet (first column "Date", one column per person, OK / L1 / A).
- the team list, whenever it changes (NAME, MANAGER, Work Hours, LOCATION, email, role). People marked NA are not tracked.

The tool recognises which file is which. At month end it makes the PDF report (summary, comparison with the previous month, charts, each person's month) and the attendance Excel, saves both under **Monthly report**, and emails them to the report recipients. Earlier months can be uploaded the same way; every month is listed on **Past months**, with its saved reports. New York has no attendance system: its leave and late arrivals come from emails to hr@amipi.com.

## Updating to a new version

1. Run `node deploy/build.mjs` again.
2. Upload the new zip to your home directory and extract it there, over the old files. `config.json` and `storage/` are not in the zip, so they are kept.
3. Click **Restart** in Setup Node.js App.

## Backups

- **Database:** cPanel's **Backup** page, or JetBackup if your plan has it.
- **Files:** the `storage/` folder holds every uploaded file and every monthly report. Include it in backups.

## Server commands

From cPanel's **Terminal**, after running the `source ... && cd ...` command from step 5:

```bash
node cli.cjs import /path/to/monthdatewiseperformance.xls
```

```bash
node cli.cjs add-user someone@amipi.com "Their Name" viewer "a-starting-password"
```

```bash
node cli.cjs reset-password someone@amipi.com "a-new-password1"
```

```bash
node cli.cjs run
```

Normally, an admin resets passwords on **Rules & calendars → Who can sign in → Set password**. Anyone can change their own password in **Settings**: click the round badge with your initials at the top right, then **Settings**. Sign out is in the same menu.

## Security built in

- **Passwords** need at least 8 characters, including a number. They are stored scrambled (scrypt), never as plain text.
- **Sign-in pauses for 15 minutes** after 5 wrong passwords for one account, or 20 from one address.
- **Viewers can see but not change** anything; only admins can upload files, edit people, change rules and manage accounts.
- **`config.json`, uploaded files and reports** stay outside the public website.
