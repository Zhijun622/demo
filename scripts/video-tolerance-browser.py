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


 import base64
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

 root=pathlib.Path('.npm-cache/stage82-real-videos')
 for pattern in ['01_*/LJMU-side-bright-walk.mp4','01_*/LJMU-side-left-walk.mp4','01_*/LJMU-side-walk.mp4','01_*/side-crop.mp4','99_*/side-walk.mp4','02_*/LJMU-front-walk.mp4','04_*/standing.mp4','07_*/cone-weave-fast.mp4']:
  file=next(root.glob(pattern))
  call('Runtime.evaluate',expression='localStorage.clear()')
  visit(0)
  check_input('M02 ')
  click('开始训练前评估')
  check_input('成年人同意')
  select_metric('M02')
  click('查看拍摄教程并导入视频')
  upload('.motor-video',file.resolve())
  wait("!!document.querySelector('.measurement-card')||document.body.innerText.includes('请核对侧面行走方向')||document.body.innerText.includes('移动方向与本指标的拍摄视角不符')",180)
  body=js("[...document.querySelectorAll('.motor-video-panel')].find(p=>p.querySelector('h2')?.textContent.includes('前测'))?.innerText||document.body.innerText")
  report[file.name]={'video':file.relative_to(root).as_posix(),'screen':body,'reading':js("document.querySelector('.measurement-card strong')?.innerText"),'contacts':js("[...document.querySelectorAll('.gait-events li')].map(x=>x.innerText)")}
  if js("!!document.querySelector('.measurement-card')"):
   report[file.name]['phaseEstimate']=js("document.querySelector('.measurement-card').innerText")
   if file.name=='LJMU-side-bright-walk.mp4':
    expected=report[file.name]['reading']
    assert expected and 'B 级技术估计' in report[file.name]['phaseEstimate']
    assert not js("document.body.innerText.includes('画面前进或前伸方向')")
    js("(()=>{const s=document.querySelector('input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,4);s.dispatchEvent(new Event('input',{bubbles:true}))})()")
    wait("!"+button('标记动作结束')+".disabled && Number(document.querySelector('input[type=range]').value)===4")
    click('标记动作结束')
    assert not js("document.querySelector('.measurement-card strong')?.innerText")
    report[file.name]['shortWindow']=js("document.querySelector('.video-review').innerText")
    click('使用系统推荐的完整行走片段')
    assert js("document.querySelector('.measurement-card strong')?.innerText")==expected
    rect=js("(()=>{const el=document.querySelector('.measurement-card');el.scrollIntoView();const r=el.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()")
    png=call('Page.captureScreenshot',format='png',captureBeyondViewport=True,clip=rect)
    pathlib.Path('docs/assessment/VIDEO_TOLERANCE_CADENCE.png').write_bytes(base64.b64decode(png['data']))
    click('保存复核摘要')
    wait("document.body.innerText.includes('摘要已保存')")
    report[file.name]['saved']=json.loads(js("Object.entries(localStorage).find(([k])=>k.startsWith('rehab_motor_review_v1:'))[1]"))
  if file.name in ('standing.mp4','LJMU-front-walk.mp4','cone-weave-fast.mp4'):
   assert report[file.name]['reading'] is None
  print(file.name,report[file.name]['reading'],flush=True)
finally:
 pathlib.Path('docs/assessment/VIDEO_TOLERANCE_BROWSER_RESULTS.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 b.terminate()
 server.shutdown()
 server.server_close()
