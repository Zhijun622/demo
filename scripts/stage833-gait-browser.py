import re,subprocess as sp,tempfile,pathlib,time,json,urllib.request,websocket

import http.server, threading, urllib.parse, sys
mode=sys.argv[1]
assert mode in ('online','offline')
network_flags=['--no-proxy-server'] if mode=='online' else ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--proxy-server=http://127.0.0.1:1']
fail_model=threading.Event()
missing_requests=0
class Preview(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kwargs):
  super().__init__(*args,directory='dist',**kwargs)
 def log_message(self,*args): pass
 def do_GET(self):
  global missing_requests
  request=urllib.parse.urlsplit(self.path).path
  if request.endswith('/pose_landmarker_lite.task') and fail_model.is_set():
   missing_requests+=1
   self.send_error(404)
   return
  if not pathlib.PurePosixPath(request).suffix:
   self.path='/index.html'
  super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Preview)
server_port=str(server.server_port)
threading.Thread(target=server.serve_forever,daemon=True).start()
clip=pathlib.Path('.npm-cache/stage7-fix-black.y4m').resolve()

p=tempfile.mkdtemp()
b=sp.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','--headless=new','--window-size=1366,1000',*network_flags,'--disable-background-networking','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+p,'about:blank'],stderr=sp.DEVNULL)
requests={};errors=[];warnings=set()
try:
 f=pathlib.Path(p,'DevToolsActivePort')
 for i in range(100):
  if f.exists() and f.stat().st_size:break
  time.sleep(.1)
 port=f.read_text().splitlines()[0]
 targets=json.load(urllib.request.urlopen('http://127.0.0.1:'+port+'/json/list'))
 w=websocket.create_connection(next(t['webSocketDebuggerUrl'] for t in targets if t['type']=='page'),suppress_origin=True,timeout=65)
 errors=[];warnings=set();requests={};phase='cold-start'
 origin='http://127.0.0.1:'+server_port
 def call(m,**args):
  w.send(json.dumps(dict(id=1,method=m,params=args)))
  while True:
   a=json.loads(w.recv());k=a.get('method');v=a.get('params',{})
   if k=='Network.requestWillBeSent':
    q=v['request']
    u=q['url']
    scope='loopback HTTP' if u.startswith(origin+'/') else 'browser-local' if u.startswith(('blob:','data:')) else 'external'
    requests[v['requestId']]={'phase':phase,'method':q['method'],'url':u,'scope':scope,'type':v.get('type')}
   if k in ('Network.responseReceived','Network.loadingFailed','Network.loadingFinished') and v['requestId'] in requests:
    row=requests[v['requestId']]
    if k=='Network.responseReceived':
     response=v['response']
     row.update(status=response['status'],cache=response.get('fromDiskCache',False))
    elif k=='Network.loadingFailed':row.update(error=v.get('errorText'),canceled=v.get('canceled',False))
    else:row['transferBytes']=v.get('encodedDataLength')
   if 'id' in a:return a.get('result',{})
   if k=='Runtime.exceptionThrown' or k=='Runtime.consoleAPICalled' and v['type']=='error' or k=='Log.entryAdded' and v['entry']['level']=='error':
    errors.append({'phase':phase,'source':k,'message':v.get('entry',{}).get('text') or (v.get('args') or [{}])[0].get('value') or v.get('exceptionDetails',{}).get('text')})
   if k=='Runtime.consoleAPICalled' and v['type']=='warning':warnings.add(v['args'][0].get('value'))
 def js(e):return call('Runtime.evaluate',expression=e,returnByValue=True,userGesture=True).get('result',{}).get('value')
 paths=['/assessment']
 titles=['运动功能评估']
 def check(i):
  for _ in range(500):
   if js("location.pathname+' '+document.querySelector('main h1')?.innerText")==paths[i]+' '+titles[i]:break
   time.sleep(.1)
  else:raise AssertionError((paths[i],js('document.body.innerText'),js('JSON.stringify(window.auditEngine)'),errors))
  print('OK',paths[i],flush=True)
 for d in ['Runtime','Log','Page']:call(d+'.enable')
 time.sleep(2)
 assert server.server_port>0

 def visit(i):
  call('Page.navigate',url=('http://127.0.0.1:'+server_port)+paths[i]);check(i)
 def click(label):
  assert js('Array.from(document.querySelectorAll("button")).find(b=>b.textContent==='+json.dumps(label)+').click(),true')
  time.sleep(.2)
 def wait(expression, seconds=20):
  for _ in range(seconds*10):
   if js(expression):return
   time.sleep(.1)
  raise AssertionError((expression,js('document.body.innerText'),js('JSON.stringify(window.auditEngine)'),errors))
 call('Network.enable')
 call('Network.setCacheDisabled',cacheDisabled=True)
 call('Page.addScriptToEvaluateOnNewDocument',source="""window.cameraCalls=0;window.revoked=0;
 navigator.mediaDevices.getUserMedia=()=>{cameraCalls++;return Promise.reject(new Error('unexpected camera access'))};
 const revoke=URL.revokeObjectURL;URL.revokeObjectURL=function(url){revoked++;return revoke.call(this,url)};
 """)
 phase='tutorial'
 visit(0)
 assert js("document.querySelectorAll('.video-task-card').length===20&&document.querySelectorAll('.video-task-card.available').length===3")
 def button(text):
  return "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==="+json.dumps(text)+")"
 def check_input(part):
  assert js("(()=>{const x=[...document.querySelectorAll('label')].find(e=>e.textContent.includes("+json.dumps(part)+")).querySelector('input');x.click();return x.checked})()")
  time.sleep(.1)


 import hashlib
 report={}
 def select_metric(id):
  assert js("[...document.querySelectorAll('.video-task-card')].find(c=>c.querySelector('small')?.textContent.startsWith("+json.dumps(id)+")).querySelector('button').click(),true")
  wait("document.body.innerText.includes('本动作评估什么能力')")
 def upload(container,name):
  doc=call('DOM.getDocument')['root']['nodeId']
  target=call('DOM.querySelector',nodeId=doc,selector=container+" input[type=file]")['nodeId']
  call('DOM.setFileInputFiles',nodeId=target,files=[str(pathlib.Path('.npm-cache/stage82-real-videos',name).resolve())])
  wait("document.querySelector("+json.dumps(container+" .video-resource-id")+")!==null")
 def rid():
  return js("document.querySelector('.video-resource-id')?.textContent")
 for id in ['M01','M02','M03','M04','M05','M12']:
  check_input(id+' ')
 click('开始训练前评估')
 check_input('成年人同意')
 js("[...document.querySelectorAll('summary')].find(b=>b.textContent.startsWith('V01')).click()")
 upload('details[open]:has(summary)', 'side-crop.mp4')
 original=rid()
 assert original
 for id in ['M01','M02','M03','M04','M05']:
  select_metric(id)
  assert rid()==original,(id,rid(),original)
  click('视频评估')
 select_metric('M02')
 click('查看拍摄教程并导入视频')
 wait("!!document.querySelector('.measurement-card')",160)
 assert not js('!!'+button('左侧')+"||!!"+button('右侧'))
 wait("document.querySelector('video')?.readyState>=2")
 report['screen']=js("document.querySelector('.measurement-card').innerText")
 report['events']=js("[...document.querySelectorAll('.gait-events li')].map(x=>({side:x.dataset.side,text:x.innerText}))")
 report['body']=js("document.querySelector('.video-review').innerText")
 click('保存复核摘要')
 wait("document.body.innerText.includes('摘要已保存')")
 serialized=js("Object.entries(localStorage).find(([k])=>k.startsWith('rehab_motor_review_v1:'))")
 assert json.loads(serialized[1])['videoId']==original
 click('视频评估')
 select_metric('M03')
 assert rid()==original
 click('查看拍摄教程并导入视频')
 wait("!!document.querySelector('.measurement-card')",160)
 for index,label in [(9,'标记动作开始'),(54,'标记动作结束')]:
  js("(()=>{const s=document.querySelector('input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,"+str(index)+");s.dispatchEvent(new Event('input',{bubbles:true}));})()")
  wait("!"+button(label)+".disabled && Number(document.querySelector('input[type=range]').value)==="+str(index))
  click(label)
 click('保存复核摘要')
 wait("document.body.innerText.includes('摘要已保存')")
 row3=js("Object.values(localStorage).filter(v=>v.includes('gait-auto.2')).map(JSON.parse).find(r=>r.metric==='M03')")
 assert row3['videoId']==original and row3['gait']['start']>0 and row3['gait']['end']<json.loads(serialized[1])['gait']['end']
 assert js("localStorage.getItem("+json.dumps(serialized[0])+")")==serialized[1]
 click('视频评估')
 select_metric('M12')
 # V04 is independent of V01.
 upload('.motor-video','standing.mp4')
 standing=rid()
 click('视频评估')
 select_metric('M03')
 js('window.confirm=()=>true')
 upload('.motor-video','side-walk.mp4')
 wait("document.querySelector('.video-resource-id').textContent!=="+json.dumps(original))
 replacement=rid()
 click('视频评估')
 for id in ['M01','M02','M03','M04','M05','M12']:
  select_metric(id)
  assert rid()==(standing if id=='M12' else replacement), (id,rid())
  click('视频评估')
 assert js("localStorage.getItem("+json.dumps(serialized[0])+")")==serialized[1]
 visit(0)
 assert js("document.body.innerText.includes('进行前测') && [...document.querySelectorAll('.video-task-card')].find(c=>c.querySelector('small')?.textContent.startsWith('M02')).innerText.includes('未开始')")
 assert not errors and not [row for row in requests.values() if row['scope']=='external'],errors
 print('PASS shared videoId, separate V04, replacement, immutable summary and refreshed cycle',flush=True)
finally:
 pathlib.Path('.npm-cache/stage833-gait-browser.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 b.terminate()
 server.shutdown()
 server.server_close()
