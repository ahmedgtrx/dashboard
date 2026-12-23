"""Exercise the dashboard on a throwaway database only."""
import os, shutil, subprocess, tempfile, time, urllib.request
from pathlib import Path
home=Path(os.environ['LOCALAPPDATA'])/'MedUp'
chrome=next((Path.home()/'.cache/puppeteer/chrome').rglob('chrome.exe'))
with tempfile.TemporaryDirectory(dir=home) as dest:
    for name in ('semester.json','extras.json'):
        if (home/name).exists(): shutil.copy(home/name,dest)
    env={**os.environ,'MEDUP_HOME':dest,'MEDUP_PORT':'4163','QA_CHROME':str(chrome)}
    import socket
    with socket.socket() as probe: probe.bind(('127.0.0.1',4163))
    server=subprocess.Popen(['python','medup.py','serve'],env=env)
    try:
        for _ in range(60):
            if server.poll() is not None:raise RuntimeError('Test server exited')
            try:
                if urllib.request.urlopen('http://127.0.0.1:4163/health',timeout=.5).read()==b'"MedUp402"':break
            except OSError:time.sleep(.3)
        else:raise RuntimeError('No test server')
        subprocess.run(['node','check.cjs'],env=env,check=True)
        urllib.request.urlopen('http://127.0.0.1:4163/health',timeout=5).read()
        note=(Path(dest)/'TestVault'/'Academic'/'Current state.md').read_text('utf8')
        assert '4/10' in note and 'QA gap' not in note and 'minutes available' in note
        print('Snapshot verified in isolated test vault')
    finally:
        server.terminate()
        server.wait()
