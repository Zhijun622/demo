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
 evidence=pathlib.Path('.npm-cache/stage832-evidence')
 evidence.mkdir(exist_ok=True)
 call('Page.navigate',url=origin+'/motor-assessment')
 check(0)
 assert js("[...document.querySelectorAll('aside a, .shell > nav a')].filter(a=>a.textContent.trim()==='运动功能评估').length===1")
 for width,height in [(1366,768),(1920,1080),(390,844)]:
  call('Emulation.setDeviceMetricsOverride',width=width,height=height,deviceScaleFactor=1,mobile=False)
  js('window.scrollTo(0,0)')
  pos="(()=>{const r=document.querySelector('.motor-toolbar').getBoundingClientRect();return [r.left,r.top,r.bottom]})()"
  start=js(pos)
  js("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})")
  wait('Math.ceil(scrollY+innerHeight)>=document.documentElement.scrollHeight-1')
  assert start==js(pos) and height-35<start[2]<=height and js("getComputedStyle(document.querySelector('.motor-toolbar')).position==='fixed'")
  assert js("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.motor-toolbar button')].every(b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b})")
  assert js("document.querySelector('.video-task-grid').getBoundingClientRect().bottom<document.querySelector('.motor-toolbar').getBoundingClientRect().top"), (width, js("[scrollY,innerHeight,document.documentElement.scrollHeight,document.querySelector('.video-task-grid').getBoundingClientRect().bottom,document.querySelector('.motor-toolbar').getBoundingClientRect().top,getComputedStyle(document.querySelector('.motor-video')).paddingBottom]"))
  (evidence/f'toolbar-{width}.png').write_bytes(base64.b64decode(call('Page.captureScreenshot',format='png')['data']))
 call('Emulation.clearDeviceMetricsOverride')
 js('window.scrollTo(0,0)')
 def metric(index):
  js("document.querySelectorAll('.video-task-card button')["+str(index)+"].click()")
  wait("document.body.innerText.includes('怎么做')")
 for i in range(20):
  metric(i)
  assert js("document.querySelector('svg[role=img]') && document.body.textContent.includes('识别、计算和质量要求')")
  js("document.querySelector('.app-back').click()")
 click('加载完整演示案例')
 wait("document.querySelectorAll('.motor-report tbody button').length===20")
 for i in range(20):
  js("document.querySelectorAll('.motor-report tbody button')["+str(i)+"].click()")
  assert js("document.querySelector('td[colspan]')?.textContent.includes('虚构剧情目标')")
 visit(0)
 assert js("document.querySelectorAll('.motor-report tbody button').length===20 && document.body.innerText.includes('非真实儿童')")
 for stage in ['前测','后测','前后对比']:
  click(stage)
  assert js("document.querySelectorAll('.motor-report tbody button').length===20")
  assert js("document.querySelectorAll('.motor-report thead th').length")== (7 if stage=='前后对比' else 4)
 assert js("[...document.querySelectorAll('.motor-report tbody tr')].filter(r=>r.cells.length===7).every(r=>Number(r.cells[5].innerText)-Number(r.cells[4].innerText)===parseInt(r.cells[6].innerText))")
 assert js("(()=>{const rows=[...document.querySelectorAll('.motor-report tbody tr')].filter(r=>r.cells.length===7);const groups=[...document.querySelectorAll('.video-task-card')];return groups.length===7&&groups.every(g=>{const ids=g.querySelector('small').textContent.match(/M[0-9]{2}/g);const set=rows.filter(r=>ids.includes(r.cells[0].textContent.slice(0,3)));return [...g.querySelectorAll('meter')].every((m,i)=>m.value===Math.round(set.reduce((a,r)=>a+Number(r.cells[4+i].textContent),0)/set.length))})})()")
 js('window.confirm=()=>false')
 click('重置演示')
 assert js("!!document.querySelector('.motor-report')")
 js('window.confirm=()=>true')
 click('重置演示')
 check_input('M12 ')
 js("(()=>{const e=[...document.querySelectorAll('select')].find(s=>s.parentElement.textContent.includes('训练输入'));e.value='demo';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
 click('开始训练前评估')
 metric(11)
 click('查看拍摄教程并导入视频')
 check_input('成年人同意')
 doc=call('DOM.getDocument')['root']['nodeId']
 target=call('DOM.querySelector',nodeId=doc,selector='input[type=file]')['nodeId']
 call('DOM.setFileInputFiles',nodeId=target,files=[str(pathlib.Path('.npm-cache/stage82-real-videos/standing.mp4').resolve())])
 wait("!!document.querySelector('video')")
 click('分析本地视频')
 wait("!!document.querySelector('input[type=range]')",180)
 for index,label in [(2,'标记静态基线开始'),(10,'标记静态基线结束'),(20,'标记动作开始'),(45,'标记动作结束')]:
  js("(()=>{const s=document.querySelector('input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,"+str(index)+");s.dispatchEvent(new Event('input',{bubbles:true}));})()")
  wait("!"+button(label)+".disabled && Number(document.querySelector('input[type=range]').value)==="+str(index))
  click(label)
 check_input('已逐帧核对')
 click('保存复核摘要')
 wait("document.body.innerText.includes('摘要已保存')")
 record=js("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('rehab_motor_review_v1:'))))")
 assert record['status']=='已完成' and record['reading']['value']>=0,record
 print('M12 public adult clip, PTS',record,flush=True)
 click('视频评估')
 click('确认前测并开放训练')
 assert js("document.body.innerText.includes('请先完成本周期训练')")
 metric(11)
 assert js(button('查看拍摄教程并导入视频')+'.disabled')
 click('视频评估')
 js("[...document.querySelectorAll('a')].find(a=>a.textContent==='进入本周期康复训练').click()")
 wait("location.pathname==='/training'")
 js("[...document.querySelectorAll('a')].find(a=>a.textContent.includes('开始训练 · 小兔')).click()")
 wait("location.pathname.includes('rabbit-fruit')")
 assert js("[...document.querySelectorAll('select')].find(s=>s.parentElement.textContent.includes('输入模式')).value==='demo'")
 js("(()=>{const e=[...document.querySelectorAll('select')].find(s=>s.parentElement.textContent.includes('回合数'));e.value='1';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
 click('开始训练')
 click('静音')
 wait("document.body.innerText.includes('用小手碰')",50)
 js("""window.rabbitFixtureInput=setInterval(()=>{
  const c=document.querySelector('.game-area canvas')
  if(!c){clearInterval(window.rabbitFixtureInput);return}
  const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data
  let x=0,y=0,n=0
  for(let i=0;i<p.length;i+=4)if(p[i]===206&&p[i+1]===69&&p[i+2]===62){x+=i/4%c.width;y+=Math.floor(i/4/c.width);n++}
  if(n){const r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.left+x/n/c.width*r.width,clientY:r.top+y/n/c.height*r.height}))}
 },180)""")
 wait("document.body.innerText.includes('本次训练已保存到本地')",45)
 js('clearInterval(window.rabbitFixtureInput)')
 training_query=js('location.search')
 call('Page.navigate',url=origin+'/training/game/penguin-delivery'+training_query)
 wait("document.querySelector('h1')?.innerText==='小企鹅送星星'")
 js("(()=>{const e=[...document.querySelectorAll('select')].find(s=>s.parentElement.textContent.includes('回合数'));e.value='1';e.dispatchEvent(new Event('change',{bubbles:true}))})()")
 click('开始训练')
 click('静音')
 wait("document.body.innerText.includes('调整，靠近星星')",50)
 def pointer(horizontal):
  js("(()=>{const c=document.querySelector('.game-area canvas'),r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.left+"+str(horizontal)+"*r.width,clientY:r.top+.5*r.height}))})()")
 pointer(.764)
 wait("document.body.innerText.includes('看小企鹅把星星带回家')",40)
 pointer(.5)
 wait("document.body.innerText.includes('本次训练已保存到本地')",45)
 js("[...document.querySelectorAll('a')].find(a=>a.textContent==='返回同周期评估').click()")
 wait("document.body.innerText.includes('后测已开放')")
 metric(11)
 assert js("!"+button('查看拍摄教程并导入视频')+".disabled")
 click('查看拍摄教程并导入视频')
 check_input('成年人同意')
 doc=call('DOM.getDocument')['root']['nodeId']
 target=call('DOM.querySelector',nodeId=doc,selector='input[type=file]')['nodeId']
 call('DOM.setFileInputFiles',nodeId=target,files=[str(pathlib.Path('.npm-cache/stage82-real-videos/standing.mp4').resolve())])
 wait("!!document.querySelector('video')")
 click('分析本地视频')
 wait("!!document.querySelector('input[type=range]')",180)
 for index,label in [(2,'标记静态基线开始'),(10,'标记静态基线结束'),(20,'标记动作开始'),(45,'标记动作结束')]:
  js("(()=>{const s=document.querySelector('input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,"+str(index)+");s.dispatchEvent(new Event('input',{bubbles:true}));})()")
  wait("!"+button(label)+".disabled && Number(document.querySelector('input[type=range]').value)==="+str(index))
  click(label)
 check_input('已逐帧核对')
 click('保存复核摘要')
 wait("document.body.innerText.includes('摘要已保存')")
 click('视频评估')
 click('确认后测并生成报告')
 wait("document.body.innerText.includes('周期已完成')")
 assert js("(()=>{const rows=Object.keys(localStorage).filter(k=>k.startsWith('rehab_motor_review_v1:')).map(k=>JSON.parse(localStorage[k]));const game=Object.keys(localStorage).filter(k=>k.startsWith('rehab_demo_training_v1:')).map(k=>JSON.parse(localStorage[k])).filter(t=>t.motorCycleId);return game.length===2&&rows.length===2 && rows.every(r=>game.every(t=>r.cycle===t.motorCycleId&&r.profile===t.profileId))&&new Set(rows.map(r=>r.phase)).size===2})()")
 print('PASS shared cycle: M12 pre, both games, M12 post, unified report',flush=True)
 visit(0)
 assert js("document.body.innerText.includes('尚无经验证的评分标准') && document.body.innerText.includes('躯干长度比')")
 assert js("!document.querySelector('.motor-report thead').innerText.includes('演示分') && ['M10','M16'].every(id=>[...document.querySelectorAll('.motor-report tbody tr')].find(r=>r.cells[0].innerText.startsWith(id)).cells[2].innerText==='演示专用')")
 call('Page.navigate',url=origin+'/settings')
 wait("location.pathname==='/settings' && document.querySelector('main h1')?.innerText==='演示设置' && !!document.querySelector('.app-back')")
 js("document.querySelector('.app-back').click()")
 wait("location.pathname==='/'")
 click('载入完整演示案例')
 js("[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='运动功能评估').click()")
 check(0)
 click('评估历史')
 js("[...document.querySelectorAll('a')].find(a=>a.textContent.includes('旧版上肢触及')).click()")
 wait("document.body.innerText.includes('旧版评估与训练历史') && !!document.querySelector('.report-metrics')")
 js("document.querySelector('.app-back').click()")
 wait("location.pathname==='/assessment'")
 assert not errors and not [r for r in requests.values() if r['scope']=='external'],errors
 print('PASS 20 cards, 20 expanded rows, 7 dimensions, local analysis, persisted video and demo reports',flush=True)
finally:
 b.terminate()
 server.shutdown()
 server.server_close()
