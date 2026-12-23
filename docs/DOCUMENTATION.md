# Sprint Slayer documentation

How the system is designed, how it works, and how to run, build and change it. Written for version 1.5.

**Contents**

1. [Overview](#1-overview)
2. [How it follows Scrum](#2-how-it-follows-scrum)
3. [Users and use cases](#3-users-and-use-cases)
4. [Architecture](#4-architecture)
5. [How it works](#5-how-it-works)
6. [Task and sprint states](#6-task-and-sprint-states)
7. [Database design](#7-database-design)
8. [Privacy and security](#8-privacy-and-security)
9. [Game rules](#9-game-rules)
10. [Screens](#10-screens)
11. [Setup](#11-setup)
12. [Building and releasing](#12-building-and-releasing)
13. [Testing](#13-testing)
14. [Limits](#14-limits)
15. [Troubleshooting](#15-troubleshooting)

## 1. Overview

Sprint Slayer is a Scrum board for one person or a small team. Each sprint is a boss. The tasks in the sprint are the
boss's health, so finishing a task hits the boss, and finishing all of them defeats it.

The problem it solves: people plan work and then lose the motivation to finish it. The app keeps the useful parts of
Scrum (small plans, daily check-ins, honest reviews) and rewards finishing with points, levels, streaks and badges.
A task only counts as done when the person adds proof: a photo, a note or a link.

It runs on Windows, on Android 7 or newer, and in a web browser. All of them share one online database, so a change on
the PC shows on the phone.

## 2. How it follows Scrum

| In the app | In Scrum |
|---|---|
| Backlog | Product backlog |
| Boss fight, 1 or 2 weeks | Sprint |
| Sprint goal | Sprint goal |
| To do, Doing, Done | Scrum board |
| Boss health | Work left (burndown) |
| Check-in | Daily standup |
| Finish sprint notes | Sprint retrospective |
| Points per sprint | Velocity |
| Private roles | Product Owner, Scrum Master, developers |

```mermaid
flowchart LR
  A[Write tasks in the backlog] --> B[Start a sprint: goal, length, boss, tasks]
  B --> C[Work: To do, Doing, Done]
  C --> D[Daily check-in]
  D --> C
  C --> E[Finish sprint and write a retro]
  E -- unfinished tasks --> A
  E -- one thing to change --> B
```

*Figure 1. The Scrum cycle in the app.*

## 3. Users and use cases

- **Solo user:** plans and finishes their own work. Nobody else can see it.
- **Team member:** shares one board with their team, and still has a private solo board.

```mermaid
flowchart LR
  U((Solo user))
  T((Team member))
  subgraph App[Sprint Slayer]
    A([Create an account and sign in])
    B([Manage the backlog])
    C([Start and finish sprints])
    D([Move tasks and add proof])
    E([Write a daily check-in])
    F([See stats and badges])
    G([Create, join or leave a team])
    H([Assign tasks to members])
    I([Keep private notes on roles])
  end
  U --- A & B & C & D & E & F
  T --- A & B & C & D & E & F & G & H & I
```

*Figure 2. Use cases.*

## 4. Architecture

There is one app, written once in plain HTML, CSS and JavaScript. The Windows and Android programs are thin shells
that show those same files from inside the program. There is no server code to run: the app talks directly to Supabase,
and the database itself decides who may see or change each row.

```mermaid
flowchart TB
  subgraph Devices
    W["Windows app<br/>C# window + Edge WebView2"]
    P["Android app<br/>Java activity + WebView"]
    B["Web browser<br/>any static host"]
  end
  UI["Shared app files<br/>index.html, online.js"]
  W --> UI
  P --> UI
  B --> UI
  subgraph Supabase
    AU[Auth: accounts and sign-in]
    API[Data API]
    RT[Realtime: live changes]
    ST[Storage: proof photos]
    DB[("Postgres with row level security")]
  end
  UI -- HTTPS --> AU
  UI -- HTTPS --> API
  UI -- WebSocket --> RT
  UI -- HTTPS --> ST
  API --> DB
  RT --> DB
  ST --> DB
  AU --> DB
```

*Figure 3. System architecture.*

### Parts of the app

```mermaid
flowchart LR
  subgraph index.html
    R["render, stats, burn, boss<br/>draw the screen"]
    M["move, addTask, actions<br/>handle taps"]
    G["xp, level, streak, badges<br/>work out the game"]
    S["subscribe, save, repair<br/>read and write data"]
  end
  subgraph Stores["Store: five methods"]
    L["localStore<br/>this browser only"]
    O["online store<br/>Supabase"]
    C["cloudStore<br/>Claude artifact"]
  end
  M --> S
  S --> R
  G --> R
  S --> L
  S --> O
  S --> C
  K["online.js<br/>connect, sign in, teams"] --> O
```

*Figure 4. Parts of the app.*

Everything that saves goes through a small **store** object: `watch`, `write`, `upload`, `removeFile` and `fileUrl`.
The rest of the app doesn't know where the data lives. To use another backend, write one more store.

| File | What it does |
|---|---|
| `app/index.html` | The whole interface, styles and game logic |
| `app/online.js` | Connect screen, sign-in, teams, and the Supabase store |
| `app/config.js` | Your Supabase address and public key |
| `app/supabase.js` | Supabase's client library, unchanged |
| `app/sw.js`, `app/manifest.webmanifest` | Make the web version installable |
| `database/schema.sql` | Tables, functions and privacy rules |
| `windows/SprintSlayer.cs` | The Windows window |
| `android/src/.../MainActivity.java` | The Android screen |

### Technology

| Part | Used | Why |
|---|---|---|
| Interface | Plain HTML, CSS, JavaScript | One codebase, no build step |
| Windows | C# on .NET Framework 4.7.2, WebView2 | Small file; both parts come with Windows 11 |
| Installer | NSIS | Start menu, desktop and uninstall, without admin rights |
| Android | Java, system WebView | Under 1 MB, no extra libraries |
| Backend | Supabase | Accounts, Postgres, live updates and files in one free plan |

## 5. How it works

### Data flow

```mermaid
flowchart TB
  U[User] -- tasks, check-ins, proof --> P1(("1. Manage<br/>board"))
  U -- email and password --> P2(("2. Sign in"))
  P2 -- who this is --> P1
  P1 -- tasks, sprints, logs --> D1[(docs)]
  P1 -- photos --> D2[(photo storage)]
  D1 -- live changes --> P1
  D1 --> P3(("3. Work out<br/>stats"))
  P3 -- XP, level, streak, badges --> U
  P1 -- board --> U
```

*Figure 5. Data flow.*

XP, levels, streaks and badges are never stored. They are worked out from the finished tasks each time, so they can't
drift from the real data, and reopening a task takes its points back.

### Opening the app

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant L as This device
  participant S as Supabase
  U->>A: Open
  A->>L: Saved sign-in?
  alt Not signed in
    A->>U: Sign in screen
    U->>S: Email and password
    S-->>A: Session
  end
  A->>L: Last board
  L-->>A: Tasks as last seen
  A->>U: Show it at once
  A->>S: Get the newest rows
  S-->>A: Rows this person may see
  A->>U: Update the screen
  A->>L: Keep as the new last board
```

*Figure 6. Opening the app. Without internet it stops after showing the last board, and saving waits for a connection.*

### Finishing a task

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant F as Photo storage
  participant D as Database
  U->>A: Finish
  A->>U: Ask for proof
  U->>A: Photo, note or link
  opt Photo added
    A->>A: Shrink to 1400 px JPEG
    A->>F: Upload to this person's folder
    F-->>A: Photo id
  end
  A->>D: patch_doc: done, time, proof
  D->>D: Check the privacy rule
  D-->>A: Saved
  A->>U: Boss is hit, XP goes up
```

*Figure 7. Finishing a task. With no proof, the task can't be finished.*

### Syncing two devices

```mermaid
sequenceDiagram
  participant P as PC
  participant D as Supabase
  participant M as Phone
  M->>D: Listen for changes
  P->>P: Show the change at once
  P->>D: Save it
  D-->>M: Row changed
  M->>D: Get the newest rows
  D-->>M: Rows
  M->>M: Update the screen
  Note over P,M: If live updates drop, each device also checks every 60 seconds and when reopened
```

*Figure 8. Syncing.*

- **Two people editing one task:** only the changed fields are sent (`patch_doc`), so changing the title on one device
  and the priority on another keeps both. For the same field, the last save wins.
- **If a save fails:** the app says so and goes back to what is really in the database.
- **If the app closes halfway through starting or finishing a sprint:** `repair` completes the job next time.

## 6. Task and sprint states

```mermaid
stateDiagram-v2
  [*] --> Backlog: added in Backlog
  [*] --> ToDo: added on the Board
  Backlog --> ToDo: added to a sprint
  ToDo --> Doing: Start
  Doing --> ToDo: Move back
  Doing --> Done: Finish, with proof
  ToDo --> Done: dragged, with proof
  Done --> Doing: Reopen, loses the XP
  ToDo --> Backlog: To backlog
  ToDo --> Backlog: sprint ends
  Doing --> Backlog: sprint ends
  state "To do" as ToDo
```

*Figure 9. Task states. A task can be deleted from any state.*

```mermaid
stateDiagram-v2
  [*] --> Active: Start a sprint
  Active --> Defeated: every task done
  Defeated --> Active: task added or reopened
  Active --> Closed: Finish sprint
  Defeated --> Closed: Claim the win, +50 XP
  Closed --> [*]
```

*Figure 10. Sprint states. Only one sprint is active at a time on each board.*

## 7. Database design

```mermaid
erDiagram
  AUTH_USERS ||--o{ TEAM_MEMBERS : "joins"
  TEAMS ||--|{ TEAM_MEMBERS : "has"
  AUTH_USERS ||--o{ DOCS : "owns solo space"
  TEAMS ||--o{ DOCS : "owns team space"
  AUTH_USERS {
    uuid id PK
    text email
  }
  TEAMS {
    uuid id PK
    text name
    text code UK "join code"
    timestamptz created_at
  }
  TEAM_MEMBERS {
    uuid team_id PK, FK
    uuid user_id PK, FK
    timestamptz joined_at
  }
  DOCS {
    uuid space PK "a person or a team"
    text kind PK "tasks, sprints, logs, members, roles"
    text id PK
    jsonb data
    timestamptz updated_at
  }
```

*Figure 11. Entity relationship diagram. `auth.users` belongs to Supabase.*

`docs` holds one row for each task, sprint, check-in, member or role. `space` says whose it is: a person's id for a
solo board, or a team's id for a team board. It isn't a foreign key, because it can point to either one.

### What is inside `data`

| Kind | Fields |
|---|---|
| `tasks` | `title`, `notes`, `points` (1, 2, 3, 5, 8), `prio` (1 low to 3 high), `status`, `sprint`, `who`, `due`, `created`, `doneAt`, `proof`, `photo` |
| `sprints` | `goal`, `boss`, `start`, `end`, `open`, `focus`, `pick`, and once closed `closed`, `done`, `total`, `well`, `bad`, `change` |
| `logs` | `date`, `who`, `y` (yesterday), `t` (today), `b` (blocked by) |
| `members` | `name` |
| `roles` | `role`. Always in the space of the person who wrote it |

### Functions

| Function | What it does |
|---|---|
| `can_use(space)` | True if the space is yours or your team's. Every rule uses it |
| `patch_doc(...)` | Changes only the fields sent |
| `create_team(name, me)` | Makes a team and its join code, and adds you |
| `join_team(code, me)` | Adds you to the team with that code |
| `leave_team()` | Removes you. When the last person leaves, the team and its board are deleted |

## 8. Privacy and security

The app's own key is public, so the app can't be trusted to hide anything. Postgres checks every request instead.

```mermaid
flowchart TD
  Q[A request for a row or photo] --> S{Signed in?}
  S -- No --> X[Refused]
  S -- Yes --> O{Is the space this person's own?}
  O -- Yes --> Y[Allowed]
  O -- No --> T{Are they in the team that owns it?}
  T -- Yes --> Y
  T -- No --> N[Treated as if it doesn't exist]
```

*Figure 12. How access is decided.*

| Data | Who can see and change it |
|---|---|
| Solo tasks, sprints, check-ins and photos | Only their owner |
| Private roles | Only the person who wrote them |
| Team board and team photos | Everyone in that team |
| Team name and join code | Everyone in that team |

- **Photos** are in a private bucket. The app gets links that expire after one hour.
- **Passwords** are handled by Supabase Auth. The app never stores them.
- **Text from users** is escaped before it is shown, and only `https://` links become clickable.
- **The apps** open outside links in the normal browser, never inside the app.
- **On each device**, the sign-in and a copy of the last board are kept so the app opens quickly. Signing out removes
  both.
- **The Supabase secret key** is never used. The Connect screen refuses it.

Supabase's security check lists four warnings about `SECURITY DEFINER` functions. They are expected: `can_use` and the
three team functions need extra rights to read team membership, and each one only acts for the signed-in person.

## 9. Game rules

| Rule | How it works |
|---|---|
| XP | Points × 10 for each finished task |
| Sprint bonus | +50 XP when a sprint ends with every task done |
| Levels | 100 XP for level 2, then 50 more for each next level (150, 200...) |
| Boss health | Points left ÷ points in the sprint |
| Streak | Days in a row with at least one finished task. Today still counts as open until midnight |
| Next boss | Backlog Blob, Deadline Dragon, Scroll Goblin, Snooze Sloth, Bug King, then again. You can pick another |

| Badge | How to earn it |
|---|---|
| First hit | Finish 1 task |
| Combo | Finish 5 tasks in one day |
| Sprint slayer | Clear a whole sprint |
| Early bird | Finish a task between 4 and 8 am |
| Night owl | Finish a task after 10 pm |
| Heavy hitter | Finish an 8-point task |
| On fire | Reach a 7-day streak |
| Honest talk | Save 5 check-ins |
| Boss hunter | Clear 5 sprints |
| Centurion | Finish 100 tasks |

The app doesn't check that proof is real. Agree on what "done" means before a task starts.

## 10. Screens

| Screen | What it is for |
|---|---|
| Board | The boss, the sprint goal and the three columns |
| Backlog | Everything not in a sprint, with search |
| Check-in | Yesterday, today and blockers |
| Stats | Burndown, points per sprint, badges, finished work with proof, past retros |
| Team | Join code, members and your private notes on roles (Team mode only) |

![The board on a PC](images/board-desktop.png)

*Figure 13. The board on Windows, with sample data.*

The Windows app opens filling the screen. Press **F11** to hide the title bar and taskbar, and **F11** again to bring
them back.

| Board | Task details | Stats | Sign in |
|---|---|---|---|
| ![Board on a phone](images/board-phone.png) | ![Task details on a phone](images/details-phone.png) | ![Stats on a phone](images/stats-phone.png) | ![Sign in on a phone](images/signin-phone.png) |

*Figure 14. The Android layout, with sample data.*

## 11. Setup

### Database, once

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [`database/schema.sql`](../database/schema.sql) and press **Run**.
3. Copy the project address, and the publishable key from **Settings > API Keys**.

### Connect the app

Either way works:

- **On the Connect screen:** paste the address and key when the app first opens. Then use **Account > Copy setup code**
  to connect your other devices.
- **Built in:** put them in `app/config.js` before building or hosting, and the Connect screen is skipped.

### Accounts for other people

Supabase's free email sender only writes to people in your own Supabase organization. To let others sign up, open
**Authentication** in Supabase and either turn off **Confirm email**, or add your own SMTP email service. With
confirmation off, people can sign up with an email that isn't theirs.

For **Forgot password** in the Windows and Android apps, add `{{ .Token }}` to the **Reset password** email template,
because the apps ask for a code instead of a link.

### Host it as a website

Upload the `app` folder to any static host, such as GitHub Pages, Netlify or Cloudflare Pages. Then set **Authentication >
URL Configuration > Site URL** in Supabase to that address, so email links open your site.

## 12. Building and releasing

The build scripts run on Ubuntu, Debian or WSL on Windows. The tools to install are listed at the top of each script.

```bash
bash windows/build.sh    # SprintSlayer.exe and SprintSlayer-Setup.exe
bash android/build.sh    # SprintSlayer.apk
```

```mermaid
flowchart LR
  A["app/<br/>shared files"] --> W[windows/build.sh]
  C["config.js<br/>yours or empty"] --> W
  A --> N[android/build.sh]
  C --> N
  K["Signing key<br/>private"] --> N
  W --> E[SprintSlayer.exe]
  E --> I[SprintSlayer-Setup.exe]
  N --> P[SprintSlayer.apk]
  A --> H[Static web host]
```

*Figure 15. Build and deployment.*

To build your own database details in without putting them in this folder:

```bash
CONFIG=../private/config.js SIGNING=../private/signing bash android/build.sh
```

**For each new version**

1. Raise `versionCode` and `versionName` in `android/AndroidManifest.xml`. Phones refuse an update without it.
2. Change the version in `windows/SprintSlayer.cs`, `windows/app.rc`, `windows/installer.nsi`, and in the Account
   window in `app/index.html`.
3. Change `CACHE` in `app/sw.js` if you host the web version.
4. Build, then attach the `.apk` and `Setup.exe` to a GitHub Release.

> **Keep your Android signing key.** The first build makes one in `android/signing`. Without the same key, phones that
> have the app can't update it. Back it up, and never upload it.

## 13. Testing

| What | How | Result |
|---|---|---|
| Privacy rules | `cd database && npm install && npm test`: 23 checks on a Postgres engine as three different people and a signed-out visitor | All pass |
| Same rules on a live Supabase project | 9 checks inside a transaction that was rolled back | All pass |
| App flows | Scripted browser runs: sprint, proof, undo, retro, teams, slow and lost connection, sign-out | All pass |
| Phone layout | Widths of 320, 360, 392 and 430 px | No sideways scrolling |

The browser runs used a simulated server and aren't in this repository. The Windows installer was checked for its
contents, but not run automatically.

## 14. Limits

- One team per person at a time.
- No live presence: you can't see who else is looking at the board.
- Saving needs internet.
- Free Supabase projects pause after about a week without use.
- Photos are limited to 3 MB each after shrinking.
- The apps aren't signed with paid certificates, so Windows and Android warn about an unknown publisher.
- Each team member can edit everything on the team board.

## 15. Troubleshooting

| Problem | What to do |
|---|---|
| "Can't reach your saved board yet" | Check your internet. If it stays, open supabase.com and press **Restore** if the project is paused |
| "The database is empty" | Run `database/schema.sql` in Supabase |
| The email link opens an error page | Your email is still confirmed. Go back to the app and sign in |
| Sign-up says the email isn't authorized | See [Accounts for other people](#accounts-for-other-people) |
| "Windows protected your PC" | **More info > Run anyway** |
| Android says the app wasn't installed | It was signed with a different key. Uninstall the old one first. Tasks in your account stay online |
| Windows app won't start and mentions WebView2 | Install Microsoft Edge WebView2 from the page it offers |
