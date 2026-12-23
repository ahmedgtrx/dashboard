"""Extract only searchable page text and media filenames. No source is edited."""
from pathlib import Path
import os, json, hashlib
import pypdfium2 as pdf
import subprocess,io
from concurrent.futures import ThreadPoolExecutor

home=Path(os.environ['LOCALAPPDATA'])/'MedUp'
folder=home/'Materials'
folder.mkdir(exist_ok=True)
output=home/'extras.json'
docs=[]
cache=home/'ocr'
cache.mkdir(exist_ok=True)
engine=Path('C:/Program Files/Tesseract-OCR/tesseract.exe')
def recognize(image,dest):
    result=subprocess.run([str(engine),'stdin','stdout','-l','eng'],input=image,
        env={**os.environ,'OMP_THREAD_LIMIT':'1'},capture_output=True,timeout=90)
    if result.returncode==0:dest.write_bytes(result.stdout)

def scan(book,f):
    key=hashlib.sha256(f.read_bytes()).hexdigest()
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs=[]
        for i in range(len(book)):
            dest=cache/f'{key}-{i}.txt'
            if dest.exists():continue
            page=book[i]
            if len(page.get_textpage().get_text_bounded().strip())<35:
                buf=io.BytesIO()
                page.render(scale=1840/max(page.get_size())).to_pil().convert('L').save(buf,format='PNG')
                jobs.append(pool.submit(recognize,buf.getvalue(),dest))
                if len(jobs)>6:jobs.pop(0).result()
            page.close()
        for j in jobs:j.result()
    return key
seen=set()
for root in [folder,Path('E:/study/books'),Path('E:/study/402 vids')]:
    for f in root.rglob('*'):
        ext=f.suffix.lower()
        if ext not in {'.pdf','.txt','.md','.mkv','.mp4','.mp3','.webm','.m4a','.wav','.vtt','.srt'} or not f.is_file():continue
        key=(f.name,f.stat().st_size)
        if key in seen:continue
        seen.add(key)
        entry={'name':f.stem,'file':str(f),'passages':[],'missing':[]}
        docs.append(entry)
        try:
            if ext=='.pdf':
                with pdf.PdfDocument(f) as book:
                    cachekey=scan(book,f) if engine.exists() else ''
                    for i in range(len(book)):
                        page=book[i]
                        text=page.get_textpage().get_text_bounded().strip()
                        dest=cache/f'{cachekey}-{i}.txt'
                        if len(text)<35 and dest.exists() and len(dest.read_text(encoding='utf8').strip())>=35:
                            entry['passages'].append([f'PDF page {i+1} · unverified OCR',dest.read_text(encoding='utf8')])
                        elif len(text)<35:entry['missing'].append(i+1)
                        else:entry['passages'].append([f'PDF page {i+1}',text])
                        page.close()
            elif ext in {'.txt','.md','.srt','.vtt'}:
                entry['passages'].append(['Local text',f.read_text(encoding='utf-8-sig')])
            else:
                entry['passages'].append(['Recording title only',f.parent.name+' · '+f.stem])
        except Exception as e:
            entry['error']=str(e)
print(len(docs),'resources')
for d in docs:
    if d['missing'] or d.get('error') or d['file'].lower().endswith('.pdf'):
        print(d['name'],len(d['passages']),'indexed,',len(d['missing']),'pages need review',d.get('error',''))
output.write_text(json.dumps(docs,ensure_ascii=False),encoding='utf8')
