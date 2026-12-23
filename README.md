# Sprint Slayer

A Scrum board where every sprint is a boss fight. Plan your tasks, start a sprint, and every task you finish hits the
boss. For one person or a small team, on Windows, Android and the web, all in sync.

### [▶ Try the live demo](https://neon1015.github.io/sprint-slayer/)

No account needed. It opens with sample tasks, and your changes stay in your browser.

![Demo: planning a sprint, finishing three tasks with proof, and defeating the boss](docs/images/demo.gif)

*A full sprint in 30 seconds, with sample tasks. [Watch it as a sharper video](docs/demo.mp4).*

![The board on a PC, with a sprint boss and three task columns](docs/images/board-desktop.png)

<p>
  <img src="docs/images/board-phone.png" width="24%" alt="Board on a phone">
  <img src="docs/images/details-phone.png" width="24%" alt="Task details on a phone">
  <img src="docs/images/stats-phone.png" width="24%" alt="Stats on a phone">
  <img src="docs/images/signin-phone.png" width="24%" alt="Sign in on a phone">
</p>

## Features

- **Real Scrum:** backlog, 1 or 2 week sprints, daily check-ins, retros, burndown and velocity
- **Boss fights:** five bosses, XP, levels, streaks and ten badges
- **Proof to finish:** a photo, a note or a link before a task counts as done
- **Solo and Team modes:** a private board for you, and a shared one your team joins with a code
- **Synced:** changes on the PC show on the phone, and the app opens to your last board even offline
- **Private by design:** the database checks every request, so people only see their own boards

## How it works

```mermaid
flowchart LR
  W[Windows app] --> A[One shared app<br/>HTML, CSS, JavaScript]
  P[Android app] --> A
  B[Web browser] --> A
  A <--> S[("Supabase<br/>accounts, database, live sync, photos")]
```

The [full documentation](docs/DOCUMENTATION.md) has the architecture, data flow, sequence, state and database diagrams.
It is also available as a [PDF](docs/Sprint-Slayer-Documentation.pdf).

## Get started

1. Create a free project at [supabase.com](https://supabase.com), open **SQL Editor**, paste
   [`database/schema.sql`](database/schema.sql) and press **Run**.
2. Copy the project address, and the publishable key from **Settings > API Keys**.
3. Build the apps, or open the `app` folder from any static web host.
4. Paste the address and key on the Connect screen, and create your account.

To try it without a database, open `app/index.html` and choose **Use without sync**. Everything then stays in that
browser.

## Build

On Ubuntu, Debian or WSL, after installing the tools listed at the top of each script:

```bash
bash windows/build.sh    # SprintSlayer.exe and SprintSlayer-Setup.exe
bash android/build.sh    # SprintSlayer.apk
```

The first Android build makes a signing key in `android/signing`. Back it up and never upload it.

## Folders

| Folder | What is in it |
|---|---|
| `app/` | The app itself, shared by every version |
| `database/` | Tables, privacy rules and their tests |
| `windows/` | Windows window, installer and build script |
| `android/` | Android screen and build script |
| `docs/` | Documentation and images |

## Put the live demo online

In this repository on GitHub, open **Settings > Pages**, choose **Deploy from a branch**, pick **main** and **/ (root)**,
then press **Save**. The root `index.html` opens the app in demo mode (`app/index.html?demo`), which never connects to
a database. The sample tasks are in `app/demo.js`.

## Test

```bash
cd database && npm install && npm test
```

## Built with

[Supabase](https://supabase.com), [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/),
[NSIS](https://nsis.sourceforge.io), and the fonts Anton, Instrument Serif and JetBrains Mono.
See [third-party notices](docs/THIRD-PARTY.md).
