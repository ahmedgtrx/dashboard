"""Private 402 study desk. python medup.py [index | search WORDS | serve]"""
import json, os, sys, re, sqlite3, uuid, datetime, webbrowser
import rx402
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parent
HOME = Path(os.environ.get("MEDUP_HOME", Path(os.environ["LOCALAPPDATA"])/"MedUp"))
RX = Path("G:/rx_flow/content/402")
PORT = int(os.environ.get("MEDUP_PORT", "4162"))
ORIGIN = f"http://127.0.0.1:{PORT}"
db = sqlite3.connect(HOME/"study.sqlite")
db.row_factory = sqlite3.Row
db.executescript("""
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, body TEXT);
CREATE TABLE IF NOT EXISTS log(id TEXT PRIMARY KEY, body TEXT);
CREATE VIRTUAL TABLE IF NOT EXISTS library USING fts5(title,body,ref UNINDEXED,link UNINDEXED,tokenize='porter unicode61');
CREATE TABLE IF NOT EXISTS bank(id TEXT PRIMARY KEY, body TEXT);
""")
def read(path):
    return path.read_text(encoding='utf-8-sig')

def assigned(path):
    return json.loads(read(path).split('=',1)[1].strip().rstrip(';'))

def chunks(title,body,ref,link):
    for i in range(0,len(body),1100):
        part=body[i:i+1250].strip()
        if part:
            db.execute("INSERT INTO library VALUES(?,?,?,?)",(title,part,ref+f' · excerpt {i//1100+1}',link))

def index():
    seed=json.loads(read(HOME/'semester.json'))
    lectures=rx402.read(rx402.MANIFEST)
    with db:
        db.execute('DELETE FROM library')
        db.execute('DELETE FROM bank')
        if (HOME/'extras.json').exists():
            for item in json.loads(read(HOME/'extras.json')):
                for ref,body in item['passages']:
                    chunks(item['name'],body,ref,item['file'])
        for row in seed['rows']:
            chunks(row['name']+' · Study notes',row['body'],'Notion · personal summary',row['url'])
        for record in lectures:
            f=rx402.RAW/(record['id']+'.json')
            o=rx402.read(f)
            title=record['title']
            link=str(rx402.ROOT/record['path'])
            warn=' · check OCR/source' if o.get('contentWarnings') else ''
            ref=f.stem+warn
            body=[]
            for b in o['blocks']:
                t=b.get('text') or ''
                if b.get('type')=='citation' or re.match(r'^(Slide|Page) \d+',t):
                    chunks(title,'\n'.join(body),ref,link)
                    body=[]
                    ref=f.stem+warn+' · '+t[:65]
                body.append(t)
                for k in ('items','rows','columns'):
                    body.extend(x if isinstance(x,str) else json.dumps(x,ensure_ascii=False) for x in b.get(k) or [])
            chunks(title,'\n'.join(body),ref,link)
        for q in assigned(RX/'mcqs.js'):
            if q.get('correctOptionId') in [a['id'] for a in q['options']]:
                db.execute('INSERT INTO bank VALUES(?,?)',(q['id'],json.dumps(q)))
        schedule=assigned(RX/'schedule.js')['entries']
        (HOME/'classes.json').write_text(json.dumps([r for r in schedule if r.get('group') in (None,'B')]),encoding='utf8')
    print(len(lectures),'lectures,',db.execute('SELECT COUNT(*) FROM library').fetchone()[0],'passages,',db.execute('SELECT COUNT(*) FROM bank').fetchone()[0],'questions')

def search(q):
    terms=re.findall(r'\w+',q)[:9]
    if not terms:return []
    expr=' AND '.join('"'+t+'"*' for t in terms)
    return [dict(r) for r in db.execute("SELECT rowid,title,ref,link,snippet(library,1,'','',' … ',42) AS excerpt FROM library WHERE library MATCH ? ORDER BY bm25(library,2,1) LIMIT 12",(expr,))]

def items(table):
    return [json.loads(row[0]) for row in db.execute(f'SELECT body FROM {table} ORDER BY rowid')]

def brain_snapshot(write=True):
    import subprocess
    seed=json.loads(read(HOME/'semester.json'))
    payload=dict(topics=seed['topics'],exams=seed['exams'],classes=json.loads(read(HOME/'classes.json')),
                 prefs=next(iter(items('settings')),{}),logs=items('log'))
    result=subprocess.run(['node',str(ROOT/'brain.mjs')],input=json.dumps(payload),encoding='utf8',
                          capture_output=True,check=True,timeout=8,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    text=result.stdout
    if write:
        vault=(HOME/'TestVault') if 'MEDUP_HOME' in os.environ else Path.home()/'Ahmed Brain'
        folder=vault/'Academic'
        folder.mkdir(parents=True,exist_ok=True)
        dest=folder/'Current state.md'
        if not dest.exists() or read(dest)!=text:
            temp=folder/(str(uuid.uuid4())+'.tmp')
            temp.write_text(text,encoding='utf8')
            temp.replace(dest)
    return text

def state():
    seed=json.loads(read(HOME/'semester.json'))
    notes=seed.pop('rows')
    return dict(**seed,notes=[dict(name=n['name'],url=n['url']) for n in notes],
        classes=json.loads(read(HOME/'classes.json')),prefs=next(iter(items('settings')),{}),
        logs=items('log'),bank=items('bank'),count=db.execute('SELECT COUNT(*) FROM library').fetchone()[0])

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,data,kind='application/json',status=200):
        payload=data if isinstance(data,bytes) else (json.dumps(data,ensure_ascii=False) if kind=='application/json' else data).encode()
        self.send_response(status)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(payload)))
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(payload)
    def do_GET(self):
        if self.headers.get('Host')!=ORIGIN[7:]:return self.send_error(403)
        url=urlsplit(self.path)
        if url.path in ('/','/app.js','/style.css'):
            file=url.path[1:] or 'index.html'
            return self.send(read(ROOT/file),{'index.html':'text/html','app.js':'text/javascript','style.css':'text/css'}[file])
        if url.path=='/health':return self.send('MedUp402')
        if re.fullmatch(r'/figures/[A-Za-z0-9_-]+\.png',url.path):
            figure=rx402.ROOT/'images'/Path(url.path).name
            if figure.is_file():return self.send(figure.read_bytes(),'image/png')
            return self.send_error(404)
        if self.headers.get('X-Desk')!='402':return self.send_error(403)
        args=parse_qs(url.query)
        if url.path=='/lectures':
            return self.send(rx402.read(rx402.MANIFEST))
        if url.path=='/lecture':
            uid=args.get('id',[''])[0]
            record=next((r for r in rx402.read(rx402.MANIFEST) if r['id']==uid),None)
            if not record:return self.send_error(404)
            path=rx402.ROOT/record['path']
            return self.send(dict(body=read(path),path=str(path)))
        if url.path=='/state':return self.send(state())
        if url.path=='/search':return self.send(search(args.get('q',[''])[0]))
        if url.path=='/passage':
            r=db.execute('SELECT body FROM library WHERE rowid=?',(args.get('id',[''])[0],)).fetchone()
            return self.send(r[0] if r else '')
        self.send_error(404)
    def do_POST(self):
        if self.headers.get('Host')!=ORIGIN[7:] or self.headers.get('Origin')!=ORIGIN or self.headers.get('X-Desk')!='402':return self.send_error(403)
        try:
            n=int(self.headers['Content-Length'])
            if not 0<n<500000:raise ValueError
            data=json.loads(self.rfile.read(n))
            if not isinstance(data,dict):raise ValueError
            with db:
                if self.path=='/prefs':
                    db.execute('INSERT OR REPLACE INTO settings VALUES(1,?)',(json.dumps(data),))
                elif self.path=='/log':
                    if not data.get('topic') or not 0<=data['minutes']<=1440 or not 0<=data['right']<=data['total']<=1000:raise ValueError
                    datetime.date.fromisoformat(data['day'])
                    db.execute('INSERT OR IGNORE INTO log VALUES(?,?)',(str(uuid.UUID(data['id'])),json.dumps(data)))
                else:raise ValueError
            self.send(True)
            try:
                brain_snapshot()
            except Exception as exc:
                # The user's record is already committed. Never repeat that write.
                print('Brain snapshot deferred:',type(exc).__name__,file=sys.stderr)
        except (TypeError,ValueError,KeyError):self.send_error(400)

if __name__=='__main__':
    cmd=sys.argv[1] if len(sys.argv)>1 else 'serve'
    if cmd=='index' or not (HOME/'classes.json').exists(): index()
    if cmd in ('brain','brief'):
        sys.stdout.reconfigure(encoding='utf-8')
        print(brain_snapshot(write=cmd=='brain'))
    if cmd=='search':
        sys.stdout.reconfigure(encoding='utf-8')
        print(json.dumps(search(' '.join(sys.argv[2:]))[:4],ensure_ascii=False,indent=2))
    if cmd=='context':
        sys.stdout.reconfigure(encoding='utf-8')
        data=state()
        print(json.dumps(dict(date=str(datetime.date.today()), preferences=data['prefs'],
            exams=data['prefs'].get('dates',data['exams']), recent=data['logs'][-6:],
            classes=[x for x in data['classes'] if x['day']==datetime.date.today().strftime('%A')]),
            ensure_ascii=False,indent=2))
    if cmd=='passage':
        sys.stdout.reconfigure(encoding='utf-8')
        row=db.execute("SELECT * FROM library WHERE rowid=?",(int(sys.argv[2]),)).fetchone()
        print(json.dumps(dict(row),ensure_ascii=False) if row else 'Missing passage')
    if cmd=='serve':
        try: http=HTTPServer(('127.0.0.1',PORT),Handler)
        except OSError:
            import urllib.request
            if json.load(urllib.request.urlopen(ORIGIN+'/health',timeout=2))!='MedUp402':raise
            webbrowser.open(ORIGIN)
        else:
            if '--open' in sys.argv:webbrowser.open(ORIGIN)
            http.serve_forever()

