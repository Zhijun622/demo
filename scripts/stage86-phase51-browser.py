"""Phase 8.6 Phase 5.1 experimental preview browser check.

Uses an adult public test video and verifies the local-only preview does not write formal histories.
"""
import json, pathlib, shutil, socket, subprocess, tempfile, time, urllib.request
import websocket

ROOT=pathlib.Path('.').resolve();OUT=ROOT/'.npm-cache'/'stage86-phase51-browser'
VIDEO=ROOT/'.npm-cache'/'stage82-real-videos'/'01_侧面直线行走_M01-M08-M10'/'side-crop.mp4'
PORT=4321;ORIGIN=f'http://127.0.0.1:{PORT}'

def wait_url(url):
    for _ in range(240):
        try:
            with socket.create_connection(('127.0.0.1',PORT),timeout=.3): return
        except Exception: time.sleep(.1)
    raise RuntimeError('server unavailable')

def open_cdp(profile):
    port_file=pathlib.Path(profile,'DevToolsActivePort')
    for _ in range(240):
        if port_file.exists() and port_file.stat().st_size: break
        time.sleep(.1)
    port=port_file.read_text().splitlines()[0]
    pages=json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list'))
    page=next(value for value in pages if value['type']=='page')
    return websocket.create_connection(page['webSocketDebuggerUrl'],suppress_origin=True,timeout=180)

def main():
    OUT.mkdir(parents=True,exist_ok=True);profile=pathlib.Path(tempfile.mkdtemp(prefix='edge-',dir=OUT))
    server=subprocess.Popen(['npm.cmd','run','dev','--','--host','127.0.0.1','--port',str(PORT)],cwd=ROOT)
    browser=sock=None
    try:
        wait_url(ORIGIN)
        browser=subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','--headless=new','--disable-background-networking',
          '--disable-extensions','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+str(profile),'about:blank'],stderr=subprocess.DEVNULL)
        sock=open_cdp(profile);message_id=0
        def call(method,**params):
            nonlocal message_id
            message_id+=1;current=message_id;sock.send(json.dumps({'id':current,'method':method,'params':params}))
            while True:
                response=json.loads(sock.recv())
                if response.get('id')==current:
                    if 'error' in response: raise RuntimeError(response['error'])
                    return response['result']
        def js(expression):
            result=call('Runtime.evaluate',expression=expression,awaitPromise=True,returnByValue=True)
            if 'exceptionDetails' in result: raise RuntimeError(result['exceptionDetails'])
            return result['result'].get('value')
        def wait_js(expression,label,loops=2400):
            for _ in range(loops):
                if js(expression): return
                time.sleep(.05)
            raise AssertionError(label)
        call('Page.navigate',url=ORIGIN+'/assessment/phase51-preview')
        wait_js("document.querySelector('h1')?.textContent.includes('Phase 5.1')",'preview unavailable')
        before=js('JSON.stringify(localStorage)')
        handle=call('Runtime.evaluate',expression="document.querySelector('input[type=file]')")
        call('DOM.setFileInputFiles',objectId=handle['result']['objectId'],files=[str(VIDEO.resolve())])
        wait_js("document.querySelector('video')?.src.startsWith('blob:')",'video preview unavailable')
        js("[...document.querySelectorAll('button')].find(x=>x.textContent.includes('运行一次'))?.click()")
        wait_js("document.body.textContent.includes('姿态分析完成')",'analysis did not finish')
        js("[...document.querySelectorAll('button')].find(x=>x.textContent.includes('计算当前指标'))?.click()")
        wait_js("document.body.textContent.includes('结果与原因')",'metric result unavailable')
        text=js("[...document.querySelectorAll('section')].find(x=>x.textContent.includes('结果与原因'))?.textContent")
        after=js('JSON.stringify(localStorage)')
        call('Page.reload',ignoreCache=True)
        wait_js("document.querySelector('h1')?.textContent.includes('Phase 5.1')",'reload failed')
        cleared=js("!document.querySelector('video')")
        checks={'previewLoaded':True,'realVideoAnalyzed':True,'metricResultRendered':'M02' in text and 'steps/min' in text,
          'formalStorageUnchanged':before==after,'refreshRequiresReselect':cleared,'localLifecycleText':js("document.body.textContent.includes('原始视频不会上传或保存')")}
        result={'status':'PASS' if all(checks.values()) else 'FAIL','checks':checks,'resultText':text}
        (OUT/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(result,ensure_ascii=False,indent=2))
        if result['status']!='PASS': raise AssertionError(checks)
    finally:
        if sock:sock.close()
        if browser:browser.terminate();browser.wait(timeout=10)
        server.terminate();server.wait(timeout=10)
        resolved=profile.resolve()
        if OUT.resolve() not in resolved.parents: raise RuntimeError('unsafe profile path')
        shutil.rmtree(resolved,ignore_errors=True)

if __name__=='__main__':main()
