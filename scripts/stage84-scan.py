"""Run with a local Vite server on port 5184. Each byte-identical file is inferred once per pass."""
import gzip
import socket
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

root = pathlib.Path('.npm-cache/stage82-real-videos')
out = pathlib.Path('.npm-cache/stage84-diagnostics', sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
files = sorted(p for p in root.rglob('*') if p.suffix.lower() in {'.mp4','.mov','.webm','.mkv','.y4m','.avi'})
manifest = {str(p.relative_to(root).as_posix()): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
(out/'paths.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
script = """
(async()=>{
 const {analyzeVideo}=await import('/src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer.ts');
 const {detectContacts,readGait}=await import('/src/features/motorAssessment/catalog/gaitDetection.ts');
 const {recommendWindow,walkingDirection}=await import('/src/features/motorAssessment/catalog/walkingTracks.ts');
 const f=document.querySelector('#local').files[0],url=URL.createObjectURL(f);
 try{
 const a=await analyzeVideo(f,url,{task:'stand_quiet',metric:'M02',nearSide:'left',hand:'right',lightPoint:null,buttonPoint:null},false,new AbortController().signal,()=>{});
 const window=recommendWindow(a),dir=walkingDirection(a.frames);
 const trace=[];
 const gait=detectContacts(a,window.start,window.end,dir==='left'?-1:1,trace);
 const results=Object.fromEntries(['M02','M03','M04','M05'].map(id=>[id,
 ['left','right'].includes(dir)?readGait(id,gait,null):{reading:null,reason:'侧面移动方向无法确认：'+dir}]));
 globalThis.scanFrames=a.frames;
 return {metadata:a.metadata,quality:a.quality,delegate:a.delegate,window,dir,gait,trace,results,frames:a.frames.length}
 }catch(e){return {error:String(e)}}finally{URL.revokeObjectURL(url)}
})()
"""
with socket.socket() as listener:
    listener.bind(('127.0.0.1',0))
    http_port=listener.getsockname()[1]
origin=f'http://127.0.0.1:{http_port}'
vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--strictPort','--port',str(http_port)],stdout=subprocess.DEVNULL)
profile = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
browser = subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','--headless=new',
 '--disable-background-networking','--disable-extensions','--no-proxy-server','--remote-debugging-port=0',
 '--user-data-dir='+profile.name,'about:blank'],stderr=subprocess.DEVNULL)
try:
    port_file=pathlib.Path(profile.name,'DevToolsActivePort')
    for _ in range(150):
        if port_file.exists() and port_file.stat().st_size: break
        time.sleep(.1)
    port=port_file.read_text().splitlines()[0]
    pages=json.load(urllib.request.urlopen('http://127.0.0.1:'+port+'/json/list'))
    sock=websocket.create_connection(next(p['webSocketDebuggerUrl'] for p in pages if p['type']=='page'),suppress_origin=True,timeout=900)
    def call(method,**params):
        sock.send(json.dumps(dict(id=1,method=method,params=params)))
        while True:
            response=json.loads(sock.recv())
            if response.get('id')==1:
                if 'error' in response: raise RuntimeError(response['error'])
                return response['result']
    def js(expr):
        res=call('Runtime.evaluate',expression=expr,awaitPromise=True,returnByValue=True)
        if 'exceptionDetails' in res: raise RuntimeError(res['exceptionDetails'])
        return res['result'].get('value')
    for _ in range(100):
        try:
            urllib.request.urlopen(origin,timeout=2).close()
            break
        except OSError:time.sleep(.1)
    call('Page.navigate',url=origin)
    for _ in range(100):
        if js("location.origin==="+json.dumps(origin)+" && !!document.body"): break
        time.sleep(.1)
    else: raise RuntimeError('Browser could not open '+origin)
    for p in files:
        digest=manifest[p.relative_to(root).as_posix()]
        result=out/(digest+'.json')
        if result.exists():continue
        js("if(!document.querySelector('#local'))document.body.insertAdjacentHTML('beforeend','<input id=local type=file>')")
        node=call('DOM.querySelector',nodeId=call('DOM.getDocument')['root']['nodeId'],selector='#local')['nodeId']
        call('DOM.setFileInputFiles',nodeId=node,files=[str(p.resolve())])
        row=js(script)
        if 'frames' in row:
            with gzip.open(out/(digest+'.frames.gz'),'wt',encoding='utf8') as dest:
                dest.write('[')
                for i in range(0,row['frames'],50):
                    chunk=js('JSON.stringify(scanFrames.slice('+str(i)+','+str(i+50)+'))')
                    dest.write((',' if i else '')+chunk[1:-1])
                dest.write(']')
            js('globalThis.scanFrames=null')
        result.write_text(json.dumps(row,ensure_ascii=False),encoding='utf8')
        print(p.name,row.get('frames',row.get('error')),flush=True)
finally:
    vite.terminate()
    browser.terminate()
    browser.wait()
    profile.cleanup()
