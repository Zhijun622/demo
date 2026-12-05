"""Batch real-video validation through the production preview and local MediaPipe Lite.

This tool does not upload video and does not manufacture missing references. It only executes records
with consentConfirmed=true, a matching filename and a matching SHA-256.
"""
from __future__ import annotations
import argparse, hashlib, json, pathlib, shutil, socket, subprocess, tempfile, time, urllib.request
import websocket

ROOT=pathlib.Path(__file__).resolve().parents[1]
DEFAULT_REFERENCE=ROOT/'docs'/'assessment'/'PHASE5_2_REFERENCE_DATA_TEMPLATE.json'

def sha256(path:pathlib.Path):
    digest=hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b''): digest.update(chunk)
    return digest.hexdigest()

def wait_server(port:int):
    for _ in range(240):
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=.3): return
        except Exception: time.sleep(.1)
    raise RuntimeError('production preview server unavailable')

def open_cdp(profile:pathlib.Path):
    port_file=profile/'DevToolsActivePort'
    for _ in range(240):
        if port_file.exists() and port_file.stat().st_size: break
        time.sleep(.1)
    port=port_file.read_text().splitlines()[0]
    page=next(value for value in json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list')) if value['type']=='page')
    return websocket.create_connection(page['webSocketDebuggerUrl'],suppress_origin=True,timeout=300)

class Browser:
    def __init__(self,socket): self.socket=socket;self.message_id=0
    def call(self,method,**params):
        self.message_id+=1;current=self.message_id
        self.socket.send(json.dumps({'id':current,'method':method,'params':params}))
        while True:
            response=json.loads(self.socket.recv())
            if response.get('id')==current:
                if 'error' in response: raise RuntimeError(response['error'])
                return response['result']
    def js(self,expression):
        result=self.call('Runtime.evaluate',expression=expression,awaitPromise=True,returnByValue=True)
        if 'exceptionDetails' in result: raise RuntimeError(result['exceptionDetails'])
        return result['result'].get('value')
    def wait(self,expression,label,loops=6000):
        for _ in range(loops):
            if self.js(expression): return
            time.sleep(.05)
        raise AssertionError(label)

def select(browser:Browser,label_text:str,value:str):
    payload=json.dumps({'label':label_text,'value':value},ensure_ascii=False)
    return browser.js(f"""(()=>{{const p={payload};const control=[...document.querySelectorAll('label')].find(x=>x.textContent.includes(p.label))?.querySelector('select,input,textarea');if(!control)return false;const proto=control instanceof HTMLSelectElement?HTMLSelectElement.prototype:control instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(control,p.value);control.dispatchEvent(new Event('input',{{bubbles:true}}));control.dispatchEvent(new Event('change',{{bubbles:true}}));return true}})()""")

def compare_references(snapshot:dict,references:list[dict]):
    outputs={item['metric']:item['result'] for item in snapshot.get('results',[])}
    comparisons=[]
    for reference in references:
        metric=reference.get('metricId');result=outputs.get(metric);actual=result.get('value') if result else None
        expected=reference.get('value');error=None if actual is None or not isinstance(expected,(int,float)) else actual-expected
        comparisons.append({'metricId':metric,'expected':expected,'unit':reference.get('unit'),'actual':actual,
            'absoluteError':None if error is None else abs(error),'method':result.get('method') if result else None,
            'status':'BLOCKED' if actual is None else 'MEASURED_NOT_INDEPENDENTLY_ACCEPTED'})
    return comparisons

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--reference',type=pathlib.Path,default=DEFAULT_REFERENCE)
    parser.add_argument('--video-root',type=pathlib.Path,required=True)
    parser.add_argument('--output',type=pathlib.Path,default=ROOT/'.npm-cache'/'final-real-validation')
    parser.add_argument('--port',type=int,default=4324)
    args=parser.parse_args();args.reference=args.reference.resolve();args.video_root=args.video_root.resolve();args.output=args.output.resolve();args.output.mkdir(parents=True,exist_ok=True)
    payload=json.loads(args.reference.read_text(encoding='utf-8-sig'));records=payload.get('records',payload if isinstance(payload,list) else [])
    profile=pathlib.Path(tempfile.mkdtemp(prefix='edge-',dir=args.output));node=shutil.which('node')
    if not node: raise RuntimeError('node unavailable')
    server=subprocess.Popen([node,str(ROOT/'node_modules'/'vite'/'bin'/'vite.js'),'preview','--host','127.0.0.1','--port',str(args.port),'--strictPort'],cwd=ROOT)
    edge=pathlib.Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
    browser_process=None;sock=None;report={'generatedAt':time.strftime('%Y-%m-%dT%H:%M:%S%z'),'records':[]}
    try:
        wait_server(args.port);browser_process=subprocess.Popen([str(edge),'--headless=new','--disable-background-networking','--disable-extensions','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+str(profile),'about:blank'],stderr=subprocess.DEVNULL)
        sock=open_cdp(profile);browser=Browser(sock)
        for record in records:
            base={'recordId':record.get('recordId'),'participantCode':record.get('participantCode'),'videoFilename':record.get('videoFilename')}
            if record.get('consentConfirmed') is not True:
                report['records'].append({**base,'status':'SKIPPED','reason':'consentConfirmed is not true'});continue
            video=(args.video_root/record.get('videoFilename','')).resolve()
            if not video.is_file(): report['records'].append({**base,'status':'BLOCKED','reason':'video file missing'});continue
            actual_hash=sha256(video);expected_hash=record.get('videoSha256','').lower()
            if not expected_hash or actual_hash!=expected_hash:
                report['records'].append({**base,'status':'BLOCKED','reason':'SHA-256 missing or mismatch','actualSha256':actual_hash,'expectedSha256':expected_hash});continue
            browser.call('Page.navigate',url=f'http://127.0.0.1:{args.port}/assessment/phase51-preview')
            browser.wait("document.querySelector('h1')?.textContent.includes('Phase 5.2')",'preview unavailable')
            select(browser,'任务',record['taskId'])
            handle=browser.call('Runtime.evaluate',expression="document.querySelector('input[type=file]')")
            browser.call('DOM.setFileInputFiles',objectId=handle['result']['objectId'],files=[str(video)])
            browser.wait("![...document.querySelectorAll('button')].find(x=>x.textContent.includes('运行一次'))?.disabled",'video hash binding unavailable')
            if record.get('nearSide') in ('left','right'): select(browser,'近镜侧',record['nearSide'])
            if record.get('travelDirection') in ('left','right'): select(browser,'前进/前伸方向',record['travelDirection'])
            browser.js("[...document.querySelectorAll('button')].find(x=>x.textContent.includes('运行一次'))?.click()")
            browser.wait("document.body.textContent.includes('姿态分析完成') && !!window.__finalValidationSnapshot",'analysis did not finish')
            snapshot=json.loads(browser.js("JSON.stringify(window.__finalValidationSnapshot)"))
            result={'record':record,'videoSha256':actual_hash,'snapshot':snapshot,
                'referenceComparisons':compare_references(snapshot,record.get('metricReferences',[])),
                'independentReferenceStatus':'AVAILABLE' if record.get('metricReferences') else 'BLOCKED_NO_REFERENCE'}
            result_path=args.output/f"{record['recordId']}-{actual_hash[:12]}.json";result_path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
            report['records'].append({**base,'status':'ANALYZED','sha256':actual_hash,'resultFile':str(result_path),'comparisons':result['referenceComparisons']})
        report['summary']={'total':len(records),'analyzed':sum(row['status']=='ANALYZED' for row in report['records']),
            'blocked':sum(row['status']=='BLOCKED' for row in report['records']),'skipped':sum(row['status']=='SKIPPED' for row in report['records'])}
        (args.output/'batch-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(json.dumps(report['summary'],ensure_ascii=False))
    finally:
        if sock:sock.close()
        if browser_process: browser_process.terminate();browser_process.wait(timeout=10)
        server.terminate();server.wait(timeout=10)
        resolved=profile.resolve()
        if args.output.resolve() not in resolved.parents: raise RuntimeError('unsafe profile path')
        shutil.rmtree(resolved,ignore_errors=True)

if __name__=='__main__': main()
