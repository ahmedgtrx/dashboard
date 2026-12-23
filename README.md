# MedUp · 402

Double-click **Start MedUp.cmd** in this folder. It opens http://127.0.0.1:4162 on this PC. Keep its server window open while using the desk. Use the same browser for an active timer. The server listens only on loopback. Other processes under your Windows account can read the local files.

## Daily use

- Choose Adjust plan to set available focus minutes and the GPA aim. Open Planner to see recurring Group B commitments. The queue is flexible and does not reserve clock times.
- Check the 402 topic matches under Curriculum. Use Studied or Unmark to correct the initial classifications. Add new lectures and assessment dates as they arrive.
- Start a timed session, pause for breaks and log one result. Scores under 80% prompt a next-day review. Strong results prompt a three-day review. Two qualifying scores at least three days apart unlock a ten-day interval. Clinical sessions and individual bank questions cannot establish mastery.
- Practice answers are logged automatically. Exclude these items from manual score totals. Open mistakes increase the module priority until resolved. Review incorrect answers against original sources.
- Use Codex for teach-back. The companion instructions are in [School Brain](https://app.notion.com/p/43e0d7ff3b47815680d5fe5680a676bc). No embedded chat or cloud sync runs in the background.

## Local data

Private data lives in %LOCALAPPDATA%\MedUp. Back up this directory privately while the server is stopped. The project folder alone does not contain the academic records. The semester.json snapshot holds Notion notes and university figures. study.sqlite stores preferences, session results and the searchable library. The timer state lives in the current browser.

The base snapshot covers weeks 1–4. Notion history is separate from graded practice. The 64 remaining graded hours in the simulator are provisional. Dates, notes, university records and RxFlow changes do not sync automatically.

Place additional authorized PDF, TXT, Markdown, VTT, SRT or media files under %LOCALAPPDATA%\MedUp\Materials. Run **Refresh library.cmd** and reload the page. This rebuilds the local index from G:\rx_flow\content\402, the saved Notion snapshot, E:\study\books, E:\study\402 vids and Materials. Media are indexed by title only. OCR uses installed English Tesseract. Check symbols, numbers and charts against the original pages. Refresh preserves logged sessions.

## Static build for the phone

The dashboard also runs with no server, straight from GitHub Pages. `python export-static.py` writes the data it needs into `data/` and `figures/`:

- `data/state.json` holds topics, exams, timetable, preferences, logged results and the question bank. Writes made on the phone (preferences, logged sessions) stay in that browser's localStorage; export again to fold them into the PC copy by hand.
- `data/lectures/index.json` is the catalog and `data/lectures/<id>.json` holds one Markdown lecture each. `figures/` holds the PNGs they reference.
- `data/search.json` is the same passages medup.py indexes, searched in the browser because SQLite FTS5 does not run there.

Left out on purpose: grades, GPA and quality points, the Notion page links, the Drive folder link and the MUST transcript link. The page therefore has no GPA screen. The export never writes to study.sqlite; it rebuilds the index in a throwaway copy.

Publishing: run the export, then commit `data/`, `figures/`, `app.js` and the manifest, and push. Turn on Pages for the repository root. The site is then at `https://<user>.github.io/dashboard/` and installs to a home screen from Safari (Share, Add to Home Screen) or Chrome (Install app).

The page checks for `data/state.json` on load: if it is there the static data layer and service worker take over, otherwise the local server is used exactly as before.

## Companion commands

- `python medup.py context` shows today's campus commitments and the most recent results.
- `python medup.py search head trauma` retrieves four short excerpts.
- `python medup.py passage 123` retrieves one excerpt by the current search result ID.
- `python test.py` exercises the app at desktop and mobile widths on a temporary database. It uses the installed browser and Codex runtime.

## React task editor

Today and Planner share the same daily schedule. Use the dotted handle to drag, or focus it and use Space, arrow keys and Space. Use the pencil to change a task. Renaming a scheduled topic keeps its curriculum link. High priority moves to the top and Low to the end. Dragging can override the order. Locked tasks reserve their full duration, even above the budget. Unscheduled edits stay visible. Reset restores recommendations and clears today’s pending customizations. Logged sessions stay intact.

Edit desk.js, tasks.jsx or reader.jsx, then run `npm run build`. The generated app.js contains React and dnd-kit. The local server does not need npm at runtime.

## RxFlow semester 402

The Library browser opens local Markdown from %LOCALAPPDATA%\MedUp\RxFlow\402. README.md links the catalog by subject, index.json maps lecture IDs to paths, source contains the downloaded structured data, and images holds the referenced figures. For quick retrieval, search via medup.py, then open the returned file near the cited heading or slide.

Use Refresh RxFlow 402.cmd to fetch the current public catalog and rebuild the search index. Refresh replaces generated copies. Keep your own notes separate. Run `python rx402.py --offline` to regenerate Markdown from downloaded source. Full-text search indexes the same source blocks and points to the generated files.
