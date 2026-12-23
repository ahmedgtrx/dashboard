"""Download only the public 402 catalog records and their referenced images."""
import concurrent.futures,json,re,time,os,hashlib,datetime,urllib.request
from pathlib import Path
from urllib.parse import quote

BASE='https://ahmedsayed.app/'
ROOT=Path(os.environ['LOCALAPPDATA'])/'MedUp'/'RxFlow'/'402'
RAW=ROOT/'source'
def read(path):
    return json.loads(path.read_text('utf-8-sig'))
def fetch(path):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(BASE+path,timeout=24) as r:
                return r.read()
        except OSError:
            if attempt==2:raise
            time.sleep(1+attempt)
def get_json(path):
    return json.loads(fetch(path).decode('utf-8-sig').split('=',1)[1].strip().rstrip(';'))
def safe(v):
    if not re.fullmatch(r'[\w-]+',v):raise ValueError(v)
    return v
def download(item):
    uid=safe(item['id'])
    folder='/'.join(safe(v) for v in (item['subjectId'],item.get('branch')) if v)
    data=get_json('content/402/lectures/'+folder+'/'+uid+'.js')
    if data['id']!=uid or not data['blocks']:raise ValueError(uid)
    for b in data['blocks']:
        if b['type']=='figure':
            path=b['assetPath']
            if not re.fullmatch(r'assets/lecture-images/[\w.-]+\.(png|jpg|webp)',path):raise ValueError(path)
            body=fetch(path)
            if not body.startswith((b'\x89PNG',b'\xff\xd8',b'RIFF')):raise ValueError(path)
            (ROOT/'images'/Path(path).name).write_bytes(body)
    (RAW/(uid+'.json')).write_text(json.dumps(data,ensure_ascii=False),'utf8')
def sync():
    RAW.mkdir(parents=True,exist_ok=True)
    (ROOT/'images').mkdir(exist_ok=True)
    catalog=get_json('content/402/catalog.js')
    if catalog['semester']!='402':raise ValueError('Unexpected semester')
    with concurrent.futures.ThreadPoolExecutor(4) as workers:
        list(workers.map(download,catalog['lectures']))
    (RAW/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False),'utf8')
    print(len(catalog['lectures']),'live records')


MANIFEST=ROOT/'index.json'

def markdown(b,image_prefix):
    kind=b['type']
    text=b.get('text') or ''
    if kind=='heading':return '#'*min(6,max(2,b.get('level') or 2))+' '+text
    if kind=='paragraph':return text
    if kind=='source':return '> '+text.replace('\n','\n> ')
    if kind=='citation':return '## '+text
    if kind=='details':return '### '+b['summary']+'\n\n'+text
    if kind=='list':
        numbers=b.get('itemNumbers') or []
        def prefix(i):
            if not b.get('ordered'):return '- '
            return str(numbers[i] if i<len(numbers) and numbers[i] else i+1)+'. '
        return '\n'.join(prefix(i)+str(v).replace('\n','\n  ') for i,v in enumerate(b['items']))
    if kind=='table':
        cols=b.get('columns') or []
        rows=b.get('rows') or []
        width=max([len(cols)]+[len(row) for row in rows])
        def row(cells):
            return '| '+' | '.join(str(x).replace('|',r'\|').replace('\n','<br>') for x in list(cells)+['']*(width-len(cells)))+' |'
        return '\n'.join([row(cols),row(['---']*width)]+[row(r) for r in rows])
    if kind=='figure':
        image=Path(b['assetPath']).name
        return '!['+b['alt'].replace(']',r'\]')+']('+image_prefix+image+')\n\n'+(b.get('caption') or '')
    raise ValueError(kind)

def compile_notes():
    catalog=read(RAW/'catalog.json')
    records=[]
    for item in catalog['lectures']:
        uid=safe(item['id'])
        doc=read(RAW/(uid+'.json'))
        module=item['subjectTitle']
        branch=(item.get('branch') or '').title()
        folder=Path(module)/branch
        title=item['title']
        slug=re.sub(r'[^\w-]+',' ',title).strip()[:78].strip() or uid
        path=folder/(f"{item['order']:02} - {slug} - {hashlib.sha256(uid.encode()).hexdigest()[:6]}.md")
        dest=(ROOT/path).resolve()
        if not dest.is_relative_to(ROOT.resolve()):raise ValueError(path)
        dest.parent.mkdir(parents=True,exist_ok=True)
        url=BASE+'lecture.html?id='+uid+'&semester=402'
        parts=['# '+title,' · '.join(filter(None,['Semester 402',module,branch])),
               '[RxFlow lecture]('+url+') · '+uid+' · '+item['reviewStatus']]
        for warn in doc['contentWarnings']:parts.append('> '+warn)
        parts.extend(markdown(b,'../'*len(folder.parts)+'images/') for b in doc['blocks'])
        body='\n\n'.join(parts)+'\n'
        dest.write_text(body,encoding='utf8',newline='\n')
        records.append(dict(id=uid,title=title,module=module,branch=branch,order=item['order'],
            path=path.as_posix(),url=url,blocks=len(doc['blocks']),warning=bool(doc['contentWarnings'])))
    records.sort(key=lambda r:(r['module'],r['branch'],r['order'],r['title']))
    assert len(records)==len({r['path'].lower() for r in records})
    lines=['# Semester 402 · RxFlow','Generated lecture files. Refreshing replaces these copies. Keep personal notes separately.']
    group=None
    for r in records:
        current=' / '.join(filter(None,[r['module'],r['branch']]))
        if current!=group:
            lines.append('\n## '+current+'\n')
            group=current
        lines.append('- ['+r['title']+']('+quote(r['path'])+')')
    (ROOT/'README.md').write_text('\n'.join(lines)+'\n','utf8')
    MANIFEST.write_text(json.dumps(records,ensure_ascii=False,indent=2),'utf8')
    print(len(records),'Markdown lectures,',sum(r['blocks'] for r in records),'blocks')

if __name__=='__main__':
    import sys
    if '--offline' not in sys.argv:sync()
    compile_notes()

