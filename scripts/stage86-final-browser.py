"""Production-build browser acceptance for the final layered multi-metric preview."""
import base64, json, pathlib, shutil, socket, subprocess, tempfile, time, urllib.request
import websocket

ROOT=pathlib.Path('.').resolve();OUT=ROOT/'.npm-cache'/'stage86-final-browser'
VIDEO=ROOT/'.npm-cache'/'stage82-real-videos'/'01_侧面直线行走_M01-M08-M10'/'side-crop.mp4'
PORT=51323;ORIGIN=f'http://127.0.0.1:{PORT}'

def wait_server():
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
    page=next(value for value in json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list')) if value['type']=='page')
    return websocket.create_connection(page['webSocketDebuggerUrl'],suppress_origin=True,timeout=240)

def main():
    if not VIDEO.is_file(): raise FileNotFoundError(VIDEO)
    OUT.mkdir(parents=True,exist_ok=True);profile=pathlib.Path(tempfile.mkdtemp(prefix='edge-',dir=OUT));node=shutil.which('node')
    server=subprocess.Popen([node,str(ROOT/'node_modules'/'vite'/'bin'/'vite.js'),'preview','--host','127.0.0.1','--port',str(PORT),'--strictPort'],cwd=ROOT)
    browser=sock=None
    try:
        wait_server();browser=subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','--headless=new','--disable-background-networking','--disable-extensions','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+str(profile),'about:blank'],stderr=subprocess.DEVNULL)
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
        def wait_js(expression,label,loops=5000):
            for _ in range(loops):
                if js(expression): return
                time.sleep(.05)
            raise AssertionError(label)
        call('Page.navigate',url=ORIGIN+'/assessment/phase51-preview');wait_js("document.querySelector('h1')?.textContent.includes('Phase 5.2')",'preview unavailable')
        storage_before=js('JSON.stringify(localStorage)');handle=call('Runtime.evaluate',expression="document.querySelector('input[type=file]')")
        call('DOM.setFileInputFiles',objectId=handle['result']['objectId'],files=[str(VIDEO.resolve())])
        wait_js("![...document.querySelectorAll('button')].find(x=>x.textContent.includes('运行一次'))?.disabled",'video hash unavailable')
        js("[...document.querySelectorAll('button')].find(x=>x.textContent.includes('运行一次'))?.click()")
        wait_js("document.body.textContent.includes('姿态分析完成') && !!window.__finalValidationSnapshot",'analysis unavailable')
        frame_stamp=js('window.__finalValidationSnapshot.analysis.frames[0].completedAt')
        js("[...document.querySelectorAll('.phase52-results button')].find(x=>x.textContent.includes('M06'))?.click()")
        wait_js("document.body.textContent.includes('全部已发现缺失条件')",'M06 diagnostics unavailable')
        checks={
          'productionPreviewLoaded':True,
          'singleInferenceSnapshot':js('window.__finalValidationSnapshot.analysis.frames.length>0'),
          'basicMotionLayer':js("document.body.textContent.includes('基础运动信息')"),
          'bilateralKneeCurves':js("[...document.querySelectorAll('.phase-final-chart figcaption')].some(x=>x.textContent.includes('左膝')) && [...document.querySelectorAll('.phase-final-chart figcaption')].some(x=>x.textContent.includes('右膝'))"),
          'bilateralHipCurves':js("[...document.querySelectorAll('.phase-final-chart figcaption')].some(x=>x.textContent.includes('左髋')) && [...document.querySelectorAll('.phase-final-chart figcaption')].some(x=>x.textContent.includes('右髋'))"),
          'wristTrajectories':js("[...document.querySelectorAll('.phase-final-chart figcaption')].filter(x=>x.textContent.includes('腕相对躯干二维轨迹')).length===2"),
          'skeletonOverlay':js("!!document.querySelector('.phase-final-pose-overlay line')"),
          'layeredResults':js("['formal','technical','proxy','missing'].every(id=>document.querySelector(`[data-result-layer=${id}]`))"),
          'specificFailureReasons':js("document.body.textContent.includes('全部已发现缺失条件')"),
          'nearSideNotAutoConfirmed':js("document.body.textContent.includes('近镜侧：尚未确认')"),
          'localProxyRecoveredWhileFormalBlocked':js("document.querySelector('[data-result-layer=proxy]')?.textContent.includes('M06')"),
          'eventCandidateStateVisible':js("document.body.textContent.includes('步态事件候选（研究状态）')"),
        }
        js("[...document.querySelectorAll('button')].find(x=>x.textContent.includes('左侧靠近镜头'))?.click()")
        wait_js("document.body.textContent.includes('近镜侧：已确认左侧')",'side confirmation did not recompute')
        checks['sideConfirmationRecomputes']=True
        checks['sideConfirmationReusesPoseCache']=js(f'window.__finalValidationSnapshot.analysis.frames[0].completedAt==={json.dumps(frame_stamp)}')
        checks['formalStorageUnchanged']=storage_before==js('JSON.stringify(localStorage)')
        screenshot=call('Page.captureScreenshot',format='png',captureBeyondViewport=True)['data'];(OUT/'preview.png').write_bytes(base64.b64decode(screenshot))
        result={'status':'PASS' if all(checks.values()) else 'FAIL','checks':checks,'video':str(VIDEO),
          'snapshotSummary':js("({frames:window.__finalValidationSnapshot.analysis.frames.length,proxies:window.__finalValidationSnapshot.basicMotion.localProxies.length,results:window.__finalValidationSnapshot.results.length})"),
          'notes':['使用生产构建、本地 Lite 模型和现有公开成人工程视频。','近镜侧确认只重算缓存结果；未重新执行模型推理。','没有独立距离或事件参考，因此不评价准确率。']}
        payload=json.dumps(result,ensure_ascii=False,indent=2);(OUT/'results.json').write_text(payload,encoding='utf8');(ROOT/'docs'/'assessment'/'FINAL_BROWSER_RESULTS.json').write_text(payload+'\n',encoding='utf8');print(payload)
        if result['status']!='PASS': raise AssertionError(checks)
    finally:
        if sock:sock.close()
        if browser:browser.terminate();browser.wait(timeout=10)
        server.terminate();server.wait(timeout=10)
        resolved=profile.resolve()
        if OUT.resolve() not in resolved.parents: raise RuntimeError('unsafe profile path')
        shutil.rmtree(resolved,ignore_errors=True)

if __name__=='__main__': main()
