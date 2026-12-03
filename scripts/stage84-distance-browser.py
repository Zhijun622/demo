"""Exercise the production UI in a fresh local-only Chromium profile."""
import functools
import http.server
import json
import pathlib
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import websocket

phase=sys.argv[1]
class Preview(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/assessment': self.path='/index.html'
        super().do_GET()
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Preview,directory='dist'))
threading.Thread(target=server.serve_forever,daemon=True).start()
profile=tempfile.TemporaryDirectory()
browser=subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','--headless=new','--disable-background-networking','--disable-extensions','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+profile.name,'about:blank'],stderr=subprocess.DEVNULL)
report={}
try:
    portfile=pathlib.Path(profile.name,'DevToolsActivePort')
    for _ in range(150):
        if portfile.exists() and portfile.stat().st_size:break
        time.sleep(.1)
    pages=json.load(urllib.request.urlopen('http://127.0.0.1:'+portfile.read_text().splitlines()[0]+'/json/list'))
    sock=websocket.create_connection(next(p['webSocketDebuggerUrl'] for p in pages if p['type']=='page'),suppress_origin=True,timeout=240)
    def call(method,**params):
        sock.send(json.dumps(dict(id=1,method=method,params=params)))
        while True:
            r=json.loads(sock.recv())
            if r.get('id')==1:return r['result']
    def js(expr):
        r=call('Runtime.evaluate',expression=expr,returnByValue=True,userGesture=True)
        if 'exceptionDetails' in r:raise RuntimeError(r['exceptionDetails'])
        return r['result'].get('value')
    def wait(expr):
        for _ in range(1500):
            if js(expr):return
            time.sleep(.1)
        raise AssertionError((expr,js('document.body.innerText')))
    def click(label):
        button="[...document.querySelectorAll('button')].find(b=>b.textContent==="+json.dumps(label)+")"
        wait(button+" && !"+button+".disabled");js(button+'.click()')
    def upload(name):
        root=call('DOM.getDocument')['root']['nodeId']
        n=call('DOM.querySelector',nodeId=root,selector="input[type=file]")['nodeId']
        path=next(pathlib.Path('.npm-cache/stage82-real-videos').glob(name))
        call('DOM.setFileInputFiles',nodeId=n,files=[str(path.resolve())])
    def field(selector,value):
        js("(()=>{const x=document.querySelector("+json.dumps(selector)+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(x,"+json.dumps(value)+");x.dispatchEvent(new Event('input',{bubbles:true}))})()")
    call('Page.navigate',url='http://127.0.0.1:'+str(server.server_port)+'/assessment')
    wait("document.querySelectorAll('.video-task-card').length===20")
    js("[...document.querySelectorAll('label')].find(x=>x.textContent.includes('M03 ')).querySelector('input').click()")
    click('开始训练前评估')
    js("[...document.querySelectorAll('label')].find(x=>x.textContent.includes('成年人同意')).querySelector('input').click()")
    js("[...document.querySelectorAll('.video-task-card')].find(x=>x.querySelector('small').textContent.startsWith('M03')).querySelector('button').click()")
    click('查看拍摄教程并导入视频')
    upload('01_*/LJMU-side-bright-walk.mp4' if phase in ('positive','stage85') else 'side-crop.mp4')
    wait("!!document.querySelector('.measurement-card')")
    if phase=='before':
        report['inputDisabled']=js("document.querySelector('.video-review input[type=number]').disabled")
        assert report['inputDisabled']
    elif phase in ('positive','stage85'):
        js("[...document.querySelectorAll('label')].find(x=>x.textContent.includes('逐帧复核落脚')).querySelector('input').click()")
        for idx,label in [(6,'右'),(20,'左'),(35,'右'),(49,'左'),(63,'右')]:
            field('input[type=range]',str(idx))
            wait("document.querySelector('input[type=range]').value==="+json.dumps(str(idx)))
            click('标记'+label+'脚落地')
        if phase=='stage85':
            field('input[aria-label="实测距离（米）"]','9')
            click('删除第 64 帧事件')
            assert js("document.querySelector('[aria-label=\"实测距离（米）\"]').value")==''
            click('标记左脚落地')
            click('标记右脚落地')
            click('上一事件')
            wait("document.querySelector('input[type=range]').value==='49'")
            click('下一事件')
            wait("document.querySelector('input[type=range]').value==='63'")
        js("[...document.querySelectorAll('label')].find(x=>x.textContent.includes('已核对侧面机位')).querySelector('input').click()")
        field('input[aria-label="实测距离（米）"]','2.5')
        wait("document.querySelector('.measurement-card strong')?.innerText.includes('0.6')")
        click('保存复核摘要')
        wait("document.body.innerText.includes('摘要已保存')")
        item=js("Object.entries(localStorage).filter(([k])=>k.startsWith('rehab_motor_review_v1:')).map(([,v])=>JSON.parse(v))[0]")
        assert item['reading']['value']==.625 and item['gait']['steps']==4
        if phase=='stage85':
            rev=item['gait']['review']
            assert rev['original'] and rev['confirmed'] and rev['distanceEndpoints']==[7,64]
            assert any(c['before'] and c['after'] for c in rev['changes'])
            call('Page.reload',ignoreCache=True)
            wait("document.querySelectorAll('.video-task-card').length===20")
            assert js("Object.entries(localStorage).filter(([k])=>k.startsWith('rehab_motor_review_v1:')).map(([,v])=>JSON.parse(v))[0]")==item
        report.update(testOnlyDistance=2.5,actual=item)
    else:
        sel='input[aria-label="实测距离（米）"]'
        wait("!!document.querySelector("+json.dumps(sel)+")")
        for invalid in ['abc','0','-1']:
            field(sel,invalid)
            wait("!!document.querySelector('[aria-invalid=true]')")
        field(sel,'1.25')
        field('input[type=range]','7')
        click('标记动作开始')
        assert js("document.querySelector("+json.dumps(sel)+").value")== ''
        field(sel,'2.75')
        js('window.confirm=()=>true')
        upload('04_*/standing.mp4')
        wait("document.querySelector('.video-drop')?.textContent.includes('standing.mp4') && !!document.querySelector("+json.dumps(sel)+")")
        assert js("document.querySelector("+json.dumps(sel)+").value")== ''
        field(sel,'1.375')
        wait("!!document.querySelector('.measurement-card')")
        click('保存复核摘要')
        wait("document.body.innerText.includes('摘要已保存')")
        def saved():
            return js("Object.entries(localStorage).filter(([k])=>k.startsWith('rehab_motor_review_v1:')).map(([,v])=>JSON.parse(v))")
        rows=saved()
        assert len(rows)==1 and rows[0]['reading'] is None and rows[0]['gait']['distance']==1.375,rows
        call('Page.reload',ignoreCache=True)
        wait("document.querySelectorAll('.video-task-card').length===20")
        assert saved()==rows
        report.update(invalidRejected=True,intervalCleared=True,replacementCleared=True,afterRefresh=rows)
finally:
    pathlib.Path('.npm-cache/stage84-diagnostics',phase+'-distance-ui.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    browser.terminate()
    browser.wait()
    server.shutdown()
    server.server_close()
    try:
        profile.cleanup()
    except OSError:
        # Edge Crashpad can hold its metrics file briefly after the browser exits on Windows.
        pass
print('PASS',phase)
