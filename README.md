<h1 align="center">Jobtrack</h1>

<p align="center">
  Paste a job description, get an honest one-page CV and cover letter for it, and keep track of every application. Runs entirely on your own Mac.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/LaTeX-008080?style=for-the-badge&logo=latex&logoColor=white" alt="LaTeX" />
  <img src="https://img.shields.io/badge/Claude-D97757?style=for-the-badge&logo=claude&logoColor=white" alt="Claude" />
</p>

<p align="center">
  <img src="docs/cv.png" width="820" alt="A tailored CV with its changes marked, and the old wording of one line shown at the side" />
</p>

<p align="center"><em>The person and companies in these screenshots are made up.</em></p>

---

## ✨ Features

- **🔎 Finds jobs** — say which roles, places and pay you want, and it looks once a day, the first time you open the app. Jobs are rated against what you asked for. Graduate schemes at companies you pick come first, and Jobtrack can read many big companies’ careers sites itself. Any it hides are listed with the sentence that ruled them out.
- **🔍 Fit check first** — compares the posting with your profile and points out catches, such as a job title that doesn't match the duties.
- **🛂 Visa check** — for people on a UK visa. Shows what the posting says about sponsorship, whether a contract ends before your visa does, and whether the company is on the government's sponsor register. You can set it aside for any job.
- **💬 Asks what you forgot** — if the job wants something your profile lacks, it asks. Your answer is saved for every future CV.
- **✅ CVs that stay yours** — Claude suggests a few small changes for each job, and you tick the ones you want. The CV updates as you tick, and everything else stays as you wrote it.
- **🧾 CVs you can trace** — every line links to facts you have confirmed. Changes from your usual CV are marked on the page. Click a line to see what it said before and where it came from.
- **🚩 Flags made-up claims** — code, not the model, checks that each number, tool and company name appears in the facts behind the line.
- **📄 One page, your layout** — the model picks and words the content. The app builds the LaTeX, makes the PDF and trims it to fit.
- **✉️ Cover letters** — asks why you want the role and the company, and uses only your answers. Each paragraph shows what it is based on, and invented reasons are flagged.
- **❓ Application questions** — paste a question from the form, with its word or character limit. It answers from your confirmed facts and your notes, asks you for anything only you know, and rewrites phrases that sound machine-written.
- **🎤 Interview and HireVue prep** — paste questions or let it suggest likely ones, and get short notes to speak from. Then practise against a timer.
- **📋 Saved answers** — keep answers to questions that keep coming up. Paste several at once, copy them while you apply, and get a warning if one names a different company.
- **✅ To-do list** — each job shows its next step, with assessment deadlines and a nudge after two weeks without a reply.
- **📊 Applications table** — see how far each job has got and its next date. Filter by stage or CV, search, and sort by any column.
- **🌗 Light and dark** — follows your Mac until you press the button at the bottom of the menu, then remembers your choice.
- **🔒 Local and private** — your data stays in a database on your Mac. Job postings and profile facts are sent to Claude. Your contact details and visa date aren't. The sponsor register is downloaded from GOV.UK, and job links and companies’ careers sites are opened directly from your Mac. Find jobs sends search words made from your roles and places, and the names of companies you pick, to the free [career-ops](https://github.com/career-ops-hq/career-ops) online search, never your name or profile. You can switch that off. With an Apify key, it also searches LinkedIn’s public job pages once a day, and sends Apify the same kind of search words, places and company names. It never uses a LinkedIn login. LinkedIn’s terms don’t allow this kind of collecting, so it’s off unless you add a key.

It never submits an application for you.

## 🧭 How it works

1. **Add a job** — pick one from Find jobs, or paste a link, or the whole posting with its small print. Some sites don't let apps read their pages. If that happens, the link is kept and you paste the description.
2. **Check the fit** — see what matches, what's missing and any catches, then answer a few questions.
3. **Finish the CV** — tick the changes you want, edit any line and clear any flags.
4. **Apply** — save the CV, add a cover letter if they want one, answer the form's questions, apply on the company's site, and mark it as applied.
5. **Prepare** — draft notes for a video assessment or interview, and practise out loud.

<p align="center">
  <img src="docs/fit.png" width="410" alt="The fit check, with ratings, matches and questions" />
  <img src="docs/home.png" width="410" alt="The home page, with a to-do list and the day’s top jobs" />
  <img src="docs/letter.png" width="410" alt="A cover letter in the dark look, with the facts behind one paragraph shown at the side" />
  <img src="docs/prepare.png" width="410" alt="Notes for a likely interview question in the dark look, with a button to practise it" />
</p>

## 🧱 Tech stack

| Layer | Choice |
|---|---|
| UI | React 19, plain CSS (no component library) |
| Framework | Next.js 16, App Router and Server Actions |
| Language | TypeScript |
| Database | SQLite, through Node's built-in `node:sqlite` |
| AI | Claude, through the Claude Code command line with all tools off |
| PDF | LaTeX, compiled by Tectonic |
| Mac app | Swift and WebKit, in one file |
| Testing | Node's built-in test runner |

## 🚀 Quick start

### 1. Install what it needs

- [Node.js](https://nodejs.org) 26
- [Claude Code](https://claude.com/claude-code), signed in to your own account
- [Tectonic](https://tectonic-typesetting.github.io), on your PATH

### 2. Try it with a made-up profile

```bash
npm install
npm run demo
```

Runs at `http://127.0.0.1:4318`.

### 3. Use your own profile

Create `private/seed.json` in the same shape as [`seed/demo.json`](./seed/demo.json), then double-click `Jobtrack.command`. The file is read once, the first time the app starts. After that, everything lives in `data/jobtrack.db`.

Git ignores both `private/` and `data/`.

### 4. Make it a Mac app

```bash
./mac/build.sh
```

Needs Xcode or its command line tools. It puts Jobtrack in the Applications folder in your home folder, with its own window and Dock icon. Opening it starts Jobtrack, and closing the window stops it. Job links still open in your browser. Run it again if you move this folder.

### 5. Settings

All optional.

| Variable | What it does |
|---|---|
| `JOBTRACK_MODEL` | Claude model to use. Default: `opus` |
| `JOBTRACK_DATA` | Folder for the database. Default: `data` |
| `JOBTRACK_SAVE_TO` | Set in `.env.local`, in quotes. Full path of a folder to save finished PDFs in, instead of downloading them |
| `TECTONIC` | Location of Tectonic, if it isn't on your PATH |
| `APIFY_TOKEN` | Set in `.env.local`. Your own [Apify](https://apify.com) key, for searching LinkedIn through [this tool](https://apify.com/valig/linkedin-jobs-scraper). Jobtrack takes at most 200 jobs a day, about 9 cents |
| `JOBTRACK_BROWSER` | Set in `.env.local`. `Jobtrack.command` brings this browser forward instead of opening a new tab |

### 6. Test

```bash
npm test
npm run typecheck
```

## 🛡 Keeping it honest

- **Only confirmed facts** are given to the model when it writes a CV.
- **Job titles, employers and dates** come from your profile, never from the model.
- **Reasons and feelings** in a cover letter or an answer come only from what you typed.
- **Quotes are checked.** What the visa check says a posting states has to appear in it word for word.
- **Numbers are compared by value**, so "10M+" matches "10 million" but "50%" doesn't match "50 people".
- **Postings are untrusted.** They are passed as data, and the model has no tools to act with.
- **Local requests only.** The app has no login, so it refuses requests from other websites and other machines.

The check can't catch every generous turn of phrase, so read each CV and letter before you send it.

## 📁 Project structure

```
app/                  pages, Server Actions and the PDF download
components/           menu, table, CV and letter editors, saved answers, profile facts and job steps
lib/
  check.ts            checks each CV line and letter paragraph against its facts
  prompts.ts          what Claude is asked, and how replies become a fit check or letter
  tailor.ts           matches a job to a CV and suggests changes, and the rules they must pass
  claude.ts           runs Claude Code
  latex.ts, pdf.ts    CV or letter to LaTeX to PDF
  visa.ts             decides what the visa check says
  sponsors.ts         reads the sponsor register and matches company names
  register.ts         downloads the register and keeps a copy
  find.ts             the daily check for jobs, and what Find jobs shows
  boards.ts           reads a job from the careers system it was posted on
  companies.ts        the companies you would most like to work for
  online.ts           asks the career-ops online search
  linkedin.ts         searches LinkedIn through Apify, if there is a key
  listings.ts         reads the jobs on companies’ own careers sites
  searches.ts         turns what you want into searches
  match.ts            decides which found jobs fit, and why one is hidden
  places.ts           works out where a job is
  wording.ts          finds visa, nationality and pay wording in a posting
  rate.ts             rates a job against what you want
  answers.ts          splits pasted answers and spots other company names
  todo.ts             next step for each job
  progress.ts         how far a job has got, and its next date
  look.ts             shows light or dark before the page appears
  work.ts             fit checks, CV and letter writing in the background
  db.ts               SQLite tables and queries
seed/                 the made-up demo profile
test/                 tests
proxy.ts              refuses requests from outside this Mac
Jobtrack.command      double-click to start
```

`assets/resume.cls` is the résumé class by Trey Hunner, from LaTeXTemplates.com, under its own licence.

`lib/listings.ts` uses parts of [career-ops](https://github.com/career-ops-hq/career-ops), under [its MIT licence](./licenses/career-ops.txt).

---

<p align="center">
  Built by <a href="https://github.com/Dxksh">Daksh Singhvi</a>
</p>
