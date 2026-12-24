"""Dump the local MedUp data into ./data so the dashboard can run without the server.

Run once, from this folder, on the PC that holds %LOCALAPPDATA%\\MedUp:

    python export-static.py

Then commit and push. The private study.sqlite is never modified: the index is
rebuilt in a throwaway copy, and grades, GPA figures and the Notion/Drive/MUST
links are left out on the way out.

The repository is public, so his own study record stays out of the export too:
the logged sessions (including the note text), the Notion history and the day
plan are not written, and neither are the passages taken from his Notion notes.
Pass --with-notes only for a private build that never leaves this PC.
"""
import json, re, shutil, sqlite3, sys, tempfile
from pathlib import Path

import medup
import rx402

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'data'
WITH_NOTES = '--with-notes' in sys.argv   # opt in; the public build never carries them

# Anything matching these is never written to the public build.
PRIVATE = ('app.notion.com', 'notion.so', 'notion.com', 'drive.google.com', 'b9ss.must.edu.eg')

def write(path, obj, indent=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, indent=indent,
                      separators=None if indent else (',', ':'))
    path.write_text(text, encoding='utf8', newline='\n')
    return len(text)

def scrub(value, dropped):
    """Blank any private link anywhere in the exported structure."""
    if isinstance(value, str):
        if any(host in value for host in PRIVATE):
            dropped.add(value.split('?')[0][:80])
            return ''
        return value
    if isinstance(value, list):
        return [scrub(v, dropped) for v in value]
    if isinstance(value, dict):
        return {k: scrub(v, dropped) for k, v in value.items()}
    return value

def rebuild_index():
    """Index into a throwaway copy of study.sqlite so the real one is untouched.

    medup.py has already opened and created the real database by now, so there is
    always a file to copy; the index it writes lands only in the copy.
    """
    temp = Path(tempfile.mkdtemp(prefix='medup-export-')) / 'study.sqlite'
    medup.db.close()
    shutil.copy(medup.HOME / 'study.sqlite', temp)
    medup.db = sqlite3.connect(temp)
    medup.db.row_factory = sqlite3.Row
    medup.index()
    return temp

def lecture_link(link):
    """Turn the absolute Markdown path into a RxFlow-relative one the browser can match."""
    if not link:
        return ''
    if Path(link).is_absolute():
        try:
            return '/' + Path(link).resolve().relative_to(rx402.ROOT.resolve()).as_posix()
        except ValueError:
            return ''
    return link

def main():
    dropped = set()
    # Start clean so a lecture or figure removed from the library never lingers.
    for folder in (OUT, ROOT / 'figures'):
        if folder.exists():
            shutil.rmtree(folder)
    rebuild_index()

    # 1. State: topics, exams, timetable, preferences, log, question bank.
    state = medup.state()
    for key in ('points', 'hours', 'earned', 'notes'):   # grades, GPA and Notion notes
        state.pop(key, None)
    state['prefs'].pop('target', None)                   # GPA aim
    if not WITH_NOTES:
        # His own study record: the app reads these from the database when he is signed in,
        # and shows nothing when he is not. The public copy must not carry them.
        for key in ('logs', 'history'):
            state.pop(key, None)
        state['prefs'].pop('dayPlan', None)
    state = scrub(state, dropped)

    # 2. Lectures and their Markdown.
    records = rx402.read(rx402.MANIFEST)
    write(OUT / 'lectures' / 'index.json', records)
    figures = set()
    for record in records:
        body = medup.read(rx402.ROOT / record['path'])
        write(OUT / 'lectures' / (record['id'] + '.json'), dict(body=body, path=record['path']))
        figures.update(re.findall(r'images/([\w.-]+\.png)', body))

    # 3. Figures the lectures reference. They sit in figures/ so the reader uses
    #    the same ./figures/name.png path here and on the local server.
    copied = missing = 0
    for name in sorted(figures):
        source = rx402.ROOT / 'images' / name
        if source.is_file():
            (ROOT / 'figures').mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, ROOT / 'figures' / name)
            copied += 1
        else:
            missing += 1

    # 4. Search index: the same passages medup.py builds, as plain JSON.
    rows = medup.db.execute('SELECT rowid,title,body,ref,link FROM library ORDER BY rowid').fetchall()
    passages, skipped = [], 0
    for row in rows:
        link = lecture_link(row['link'])
        if not WITH_NOTES and row['ref'].startswith('Notion'):
            skipped += 1
            continue
        passages.append(dict(id=len(passages) + 1, title=row['title'], ref=row['ref'],
                             link=scrub(link, dropped), text=row['body']))
    state['count'] = len(passages)

    write(OUT / 'state.json', state, indent=1)
    size = write(OUT / 'search.json', dict(passages=passages))

    # 5. Refuse to ship anything private that slipped through.
    for path in OUT.rglob('*.json'):
        text = path.read_text('utf8')
        for host in PRIVATE:
            if host in text:
                raise SystemExit('Private link still present in ' + str(path) + ' · ' + host)
        for local in ('G:/rx_flow', 'G:\\\\rx_flow', 'LOCALAPPDATA', '/workspace'):
            if local in text:
                raise SystemExit('Local path still present in ' + str(path) + ' · ' + local)

    print('data/state.json', len(state['topics']), 'topics,', len(state['bank']), 'questions'
          + ('' if WITH_NOTES else ', log and history left out'))
    print('data/lectures/', len(records), 'lectures')
    print('figures/', copied, 'figures' + (', ' + str(missing) + ' missing' if missing else ''))
    print('data/search.json', len(passages), 'passages,', round(size / 1024), 'KB'
          + (', ' + str(skipped) + ' personal notes left out' if skipped else ''))
    if dropped:
        print('blanked', len(dropped), 'private links (Notion, Drive, MUST transcript)')
    total = sum(f.stat().st_size for folder in (OUT, ROOT / 'figures') if folder.exists()
                for f in folder.rglob('*') if f.is_file())
    print('Total', round(total / 1024), 'KB of data and figures')

if __name__ == '__main__':
    try:
        main()
    except FileNotFoundError as exc:
        raise SystemExit('Missing file: ' + str(exc) + '\nConnect the G: drive, run Refresh RxFlow 402.cmd, then run this again.')
