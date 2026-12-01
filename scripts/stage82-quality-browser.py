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
  assert js("(()=>{const x=[...document.querySelectorAll('label')].find(e=>e.textContent.includes("+json.dumps(part)+")).querySelector('input');if(!x.checked)x.click();return x.checked})()")
  time.sleep(.1)
 for metric_id in ['M01','M13','M20']:
  check_input(metric_id)
 click('开始训练前评估')
 def go_task(index):
  js("document.querySelectorAll('.video-task-card.available button')["+str(index)+"].click()")
  click('查看拍摄教程并导入视频')
  wait("document.querySelectorAll('.video-guide-art').length===2 && !document.querySelector('input[type=file]')")
  click('我知道怎么拍摄了，开始上传视频')
  check_input('成年人同意')

 import base64
 fixture=pathlib.Path('.npm-cache/stage82-real-videos').resolve()
 screenshot=pathlib.Path('.npm-cache/stage82-fix-evidence')
 screenshot.mkdir(exist_ok=True)
 ffmpeg=pathlib.Path('.npm-cache/qa82-ffmpeg.exe').resolve()
 def derivative(name, vf):
  sp.run([str(ffmpeg),'-loglevel','error','-y','-stream_loop','-1','-t','10.034','-i',str(fixture/'standing.mp4'),
   '-t','10.034','-vf',vf,'-fps_mode','vfr','-c:v','libx264','-pix_fmt','yuv420p','-an',str(screenshot/name)],check=True,timeout=40)
 derivative('standing-gap.mp4',"fps=30,drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='gte(t,2)*lt(t,4)'")
 derivative('slow.mp4',"fps=10,select='lt(n,30)+gte(n,40)*lte(n,90)*not(mod(n,10))'")
 derivative('mixed.mp4',"fps=30,select='not(between(n,88,89))'")
 js('window.confirm=()=>true')
 def upload(name):
  doc=call('DOM.getDocument')['root']['nodeId']
  target=call('DOM.querySelector',nodeId=doc,selector='input[type=file]')['nodeId']
  call('DOM.setFileInputFiles',nodeId=target,files=[str(name if name.is_absolute() else fixture/name)])
 def open_preview(name):
  upload(name)
  wait("document.body.innerText.includes('已读取本地视频') && !document.body.innerText.includes('正在检查文件与首帧')")
  wait("document.querySelector('video').readyState>=2")
 def overview():
  for width in [390,768,1920]:
   call('Emulation.setDeviceMetricsOverride',width=width,height=1100,deviceScaleFactor=1,mobile=width==390)
   for i in range(3):
    js("document.querySelectorAll('.video-task-card.available button')["+str(i)+"].click()")
    click('查看拍摄教程并导入视频')
    wait("document.querySelectorAll('.video-guide-art').length===2")
    assert js("document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll('.video-guide-art')].every(e=>e.getBoundingClientRect().width>0)")
    if i==1:
     assert js("[...document.querySelectorAll('.video-meta dd')].every(e=>e.getBoundingClientRect().width>innerWidth*.40 || e.getBoundingClientRect().width>400)")
     js("document.querySelector('.video-meta').scrollIntoView({block:'center'})")
     (screenshot/f'guide-{width}.png').write_bytes(base64.b64decode(call('Page.captureScreenshot',format='png')['data']))
    click('视频评估')
   print('LAYOUT',width,'3 tutorials each 2 SVG',flush=True)
  call('Emulation.clearDeviceMetricsOverride')
 def pick_frame(index):
  js("(()=>{const slider=document.querySelector('input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,"+str(index)+");slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));})()")
  wait("!!Array.from(document.querySelectorAll('button')).find(b=>['标记动作开始','以当前帧新增绿灯'].includes(b.textContent)&&!b.disabled) && Number(document.querySelector('input[type=range]').value)==="+str(index))

 def analyze(task,name,condition):
  go_task(task)
  assert js("document.body.innerText.includes('重新分析需要重新选择视频')")
  open_preview(name)
  if task==2:
   for label in ['标记刺激灯中心','标记按钮位置']:
    click(label)
    js("document.querySelector('.video-pick').click()")
  check_input(condition)
  click('预检查画面')
  start="Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('开始完整分析')||b.textContent.includes('继续分析，仅用于人工复核'))"
  wait("!"+start+".disabled",60)
  js(start+".click()")
  wait("!!document.querySelector('input[type=range]')",240)
 def latest(task):
  return js("Object.keys(localStorage).filter(k=>k.startsWith('rehab_motor_video_v1:')).map(k=>JSON.parse(localStorage.getItem(k))).filter(r=>r.taskId==="+json.dumps(task)+").sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]")
 overview()
 analyze(1,screenshot.resolve()/'standing-gap.mp4','双脚及地面均可见')
 pick_frame(1);click('标记动作开始')
 pick_frame(298);click('标记动作结束')
 assert js("!document.querySelector('.video-result strong') && document.body.innerText.includes('持续缺失')")
 pick_frame(140);click('标记动作开始')
 assert js("parseFloat(document.querySelector('.video-result strong').textContent)>5")
 click('保存评估摘要')
 js("(()=>{const e=[...document.querySelectorAll('select')].find(s=>s.parentElement.textContent.includes('站立结束原因'));e.value='达到协议时长上限';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
 click('保存评估摘要')
 rec=latest('stand_quiet')
 assert rec['endReason']=='达到协议时长上限'
 assert len(rec['reviewActions'])==3 and rec['metricResults'][0]['status']=='valid'
 print('M13 revised', rec['metricResults'],flush=True)
 click('视频评估')
 analyze(2,screenshot.resolve()/'slow.mp4','刺激、响应手和实际按钮')
 for start,end in [(10,12),(20,23)]:
  pick_frame(start);click('以当前帧新增绿灯')
  pick_frame(end);click('设为按下帧');click('确认该试次')
 assert js("!document.querySelector('.video-result strong') && document.body.innerText.includes('整段实际采样率不足')")
 click('保存评估摘要')
 rec=latest('seated_go_no_go')
 assert rec['metricResults'][0]['status']=='needs_review' and sum(t['reason']=='整段实际采样率不足' for t in rec['trialTiming'])>=2
 assert abs(rec['quality']['processedRate']-35/9)<.01,rec['quality']
 print('M20 rejected',rec['quality']['processedRate'],rec['trialTiming'],flush=True)
 click('视频评估')
 analyze(2,screenshot.resolve()/'mixed.mp4','刺激、响应手和实际按钮')
 for start,end in [(15,21),(30,42),(88,95)]:
  pick_frame(start);click('以当前帧新增绿灯')
  pick_frame(end);click('设为按下帧');click('确认该试次')
 click('保存评估摘要')
 rec=latest('seated_go_no_go')
 assert rec['metricResults'][0]['status']=='valid' and abs(rec['metricResults'][0]['value']-300)<.1,rec
 assert [row['status'] for row in rec['trialTiming'] if row['response']] == ['eligible','eligible','needs_review']
 print('M20 mixed',rec['metricResults'],flush=True)
 click('视频评估')
 analyze(0,pathlib.Path('occlusion-crop.mp4'),'实测 10 米两线')
 assert js("document.body.textContent.includes('远侧足部检查不完整')")
 pick_frame(2);click('标记动作开始')
 js("(()=>{const e=document.querySelector('input[maxlength]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'技术测试中止');e.dispatchEvent(new Event('input',{bubbles:true}))})()")
 click('因不适或安全原因中止任务')
 rec=latest('walk_10m')
 assert rec['safetyReason']=='技术测试中止' and rec['analysisStatus']=='safety-aborted' and rec['eventAnnotations']['start'] is not None and 'value' not in rec['metricResults'][0]
 visit(0);click('评估历史')
 assert js("document.body.textContent.includes('安全中止') && document.body.innerText.includes('重新选择视频') && !document.querySelector('video')")
 click('返回任务')
 go_task(1);open_preview(screenshot.resolve()/'standing-gap.mp4')
 check_input('双脚及地面均可见');click('预检查画面')
 wait("!!document.querySelector('.video-result')",80)
 js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('开始完整分析')||b.textContent.includes('继续分析，仅用于人工复核')).click()")
 wait("document.querySelector('.video-progress p')?.textContent==='正在分析视频帧'",80)
 click('因不适或安全原因中止任务')
 time.sleep(2)
 assert js("!document.querySelector('video,.video-progress,input[type=range]') && document.body.innerText.includes('安全中止')")
 assert latest('stand_quiet')['metricResults'][0]['status']=='unsafe_stop' and latest('stand_quiet')['endReason']=='安全中止'
 assert not [r for r in requests.values() if r['scope']=='external']
 assert not errors,errors
 print('M01 far-foot, safety during review and scan, refresh, lifecycle and offline PASS',flush=True)
finally:
 b.terminate()
 server.shutdown()
 server.server_close()
