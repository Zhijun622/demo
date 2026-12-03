"""Phase 8.6 Phase 2: run production-chain preprocessing experiments in Edge."""

import hashlib
import json
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket


ROOT = pathlib.Path('.').resolve()
VIDEO_ROOT = ROOT / '.npm-cache' / 'stage82-real-videos'
MODEL_ROOT = ROOT / '.npm-cache' / 'stage86-models'
OUTPUT = ROOT / '.npm-cache' / 'stage86-phase2' / 'preprocessing'
PHASE1 = ROOT / '.npm-cache' / 'stage86-model-benchmark' / 'raw' / 'full'
VIDEOS = [
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-bright-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-left-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'side-crop.mp4',
    VIDEO_ROOT / '99_异常视频测试样本' / 'LJMU-oblique-45deg.mp4',
]
MODELS = {
    'lite': ROOT / 'public/models/pose_landmarker_lite.task',
    'full': MODEL_ROOT / 'pose_landmarker_full.task',
    'heavy': MODEL_ROOT / 'pose_landmarker_heavy.task',
}
SCHEMES = {
    'V0_production': {'originalResolution': False, 'crop': False, 'enhance': False},
    'V1_original_resolution': {'originalResolution': True, 'crop': False, 'enhance': False},
    'V2_stable_crop': {'originalResolution': True, 'crop': True, 'enhance': False},
    'V3_moderate_enhance': {'originalResolution': True, 'crop': False, 'enhance': True},
    'V4_crop_enhance': {'originalResolution': True, 'crop': True, 'enhance': True},
}


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def cache_path(directory, video):
    """Use content identity as part of the cache key so equal basenames cannot overwrite each other."""
    return directory / f'{video.stem}-{sha256(video)[:12]}.json'


def cache_contains(directory, video):
    digest = sha256(video)
    for candidate in directory.glob('*.json') if directory.exists() else ():
        try:
            if json.loads(candidate.read_text(encoding='utf8')).get('videoSha256') == digest:
                return True
        except (OSError, ValueError):
            continue
    return False


def model_url(path):
    if path == MODELS['lite']:
        return '/models/pose_landmarker_lite.task'
    return '/@fs/' + path.resolve().as_posix()


def stable_crop(video):
    raw_path = PHASE1 / (video.stem + '.json')
    raw = json.loads(raw_path.read_text(encoding='utf8'))
    xs, ys = [], []
    for frame in raw['frames']:
        if not frame['landmarks']:
            continue
        for point in frame['landmarks'][0]:
            if point.get('visibility', 0) >= .5 and 0 <= point.get('x', -1) <= 1 and 0 <= point.get('y', -1) <= 1:
                xs.append(point['x'])
                ys.append(point['y'])
    if not xs:
        return {'x': 0, 'y': 0, 'width': 1, 'height': 1, 'source': 'no-landmarks-fallback'}
    x0, x1 = max(0, min(xs) - .08), min(1, max(xs) + .08)
    y0, y1 = max(0, min(ys) - .08), min(1, max(ys) + .08)
    if x1 - x0 < .35:
        mid = (x0 + x1) / 2
        x0, x1 = max(0, mid - .175), min(1, mid + .175)
    if y1 - y0 < .55:
        mid = (y0 + y1) / 2
        y0, y1 = max(0, mid - .275), min(1, mid + .275)
    return {'x': x0, 'y': y0, 'width': x1 - x0, 'height': y1 - y0,
            'source': 'fixed-full-trajectory-box-with-0.08-margin'}


def browser_expression(model, scheme, crop):
    return f"""
(async()=>{{
  const {{createPoseLandmarker}}=await import('/src/services/pose/poseLandmarker.ts');
  const {{openVideo}}=await import('/src/features/motorAssessment/videoAnalysis/videoDecoder.ts');
  const {{scanDecodedVideo}}=await import('/src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer.ts');
  const {{walkingDirection,recommendWindow}}=await import('/src/features/motorAssessment/catalog/walkingTracks.ts');
  const {{detectContacts,readGait}}=await import('/src/features/motorAssessment/catalog/gaitDetection.ts');
  const file=document.querySelector('#stage86-file').files[0];
  const objectUrl=URL.createObjectURL(file),abort=new AbortController();
  const settings={json.dumps(scheme)},crop={json.dumps(crop)};
  const cleanup={{sourceClosed:false,modelClosed:false,objectUrlRevoked:false}};
  const allRaw=[];
  const endToEndStarted=performance.now(),initStarted=performance.now();
  const created=await createPoseLandmarker({{numPoses:2,signal:abort.signal,modelUrl:{json.dumps(model_url(model))}}});
  const initMs=performance.now()-initStarted;
  const original=await openVideo(file,objectUrl,abort.signal,settings.originalResolution?{{maxWidth:8192}}:{{}});
  function transform(frame){{
    if(!settings.crop&&!settings.enhance)return frame;
    const canvas=document.createElement('canvas');canvas.width=frame.canvas.width;canvas.height=frame.canvas.height;
    const context=canvas.getContext('2d');
    context.filter=settings.enhance?'brightness(1.12) contrast(1.08)':'none';
    if(settings.crop)context.drawImage(frame.canvas,crop.x*frame.canvas.width,crop.y*frame.canvas.height,
      crop.width*frame.canvas.width,crop.height*frame.canvas.height,0,0,canvas.width,canvas.height);
    else context.drawImage(frame.canvas,0,0);
    context.filter='none';
    return {{...frame,canvas}};
  }}
  const source={{metadata:original.metadata,close:()=>{{cleanup.sourceClosed=true;original.close()}},
    async *frames(){{for await(const frame of original.frames())yield transform(frame)}},
    async sample(time){{const frame=await original.sample(time);return frame?transform(frame):null}}}};
  function remap(point){{return settings.crop?{{...point,x:crop.x+point.x*crop.width,y:crop.y+point.y*crop.height}}:point}}
  const detector=(frame,modelTime)=>{{
    const started=performance.now(),result=created.model.detectForVideo(frame.canvas,modelTime),completed=performance.now();
    const people=result.landmarks.map(pose=>pose.map(point=>remap({{x:point.x,y:point.y,z:point.z,visibility:point.visibility,presence:point.presence}})));
    allRaw.push({{time:original.metadata.firstTime+modelTime/1000,inferenceMs:completed-started,
      canvasWidth:frame.canvas.width,canvasHeight:frame.canvas.height,landmarks:people}});
    return people;
  }};
  try{{
    const setup={{task:'walk_10m',metric:'M02',nearSide:'left',hand:'right',lightPoint:null,buttonPoint:null}};
    const analysis=await scanDecodedVideo(source,setup,false,abort.signal,()=>{{}},detector,created.delegate);
    const direction=walkingDirection(analysis.frames),window=recommendWindow(analysis);
    let gait=null,readings={{}};
    if(direction==='left'||direction==='right'){{
      gait=detectContacts(analysis,window.start,window.end,direction==='left'?-1:1);
      for(const id of ['M02','M03','M04','M05'])readings[id]=readGait(id,gait,null);
    }}
    return {{metadata:analysis.metadata,quality:analysis.quality,frames:analysis.frames,raw:allRaw,
      direction,window,gait,readings,delegate:created.delegate,initMs,endToEndMs:performance.now()-endToEndStarted,
      cleanup,settings,crop}};
  }}finally{{source.close();created.model.close();cleanup.modelClosed=true;URL.revokeObjectURL(objectUrl);cleanup.objectUrlRevoked=true}}
}})()
"""


def open_cdp(profile):
    port_file = pathlib.Path(profile, 'DevToolsActivePort')
    for _ in range(200):
        if port_file.exists() and port_file.stat().st_size:
            break
        time.sleep(.1)
    port = port_file.read_text().splitlines()[0]
    pages = json.load(urllib.request.urlopen('http://127.0.0.1:' + port + '/json/list'))
    return websocket.create_connection(next(page['webSocketDebuggerUrl'] for page in pages if page['type'] == 'page'), suppress_origin=True, timeout=1800)


def run_browser(origin, jobs):
    profile = pathlib.Path(tempfile.mkdtemp(prefix='edge-', dir=OUTPUT))
    browser = subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', '--headless=new',
        '--disable-background-networking', '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
        '--user-data-dir=' + str(profile), 'about:blank'], stderr=subprocess.DEVNULL)
    sock = None
    try:
        sock = open_cdp(profile)
        message_id = 0
        def call(method, **params):
            nonlocal message_id
            message_id += 1
            current = message_id
            sock.send(json.dumps({'id': current, 'method': method, 'params': params}))
            while True:
                response = json.loads(sock.recv())
                if response.get('id') == current:
                    if 'error' in response:
                        raise RuntimeError(response['error'])
                    return response['result']
        def js(expression):
            result = call('Runtime.evaluate', expression=expression, awaitPromise=True, returnByValue=True)
            if 'exceptionDetails' in result:
                raise RuntimeError(result['exceptionDetails'])
            return result['result'].get('value')
        call('Page.navigate', url=origin)
        for _ in range(150):
            if js('location.origin===' + json.dumps(origin) + '&&!!document.body'):
                break
            time.sleep(.1)
        results = []
        for model_name, scheme_name, video, crop in jobs:
            js("if(!document.querySelector('#stage86-file'))document.body.insertAdjacentHTML('beforeend','<input id=stage86-file type=file>')")
            document = call('DOM.getDocument')['root']['nodeId']
            node = call('DOM.querySelector', nodeId=document, selector='#stage86-file')['nodeId']
            call('DOM.setFileInputFiles', nodeId=node, files=[str(video.resolve())])
            started = time.perf_counter()
            raw = js(browser_expression(MODELS[model_name], SCHEMES[scheme_name], crop))
            raw['browserWallSeconds'] = time.perf_counter() - started
            raw['model'] = model_name
            raw['scheme'] = scheme_name
            raw['video'] = video.relative_to(VIDEO_ROOT).as_posix()
            raw['videoSha256'] = sha256(video)
            raw['modelSha256'] = sha256(MODELS[model_name])
            destination = OUTPUT / 'raw' / model_name / scheme_name
            destination.mkdir(parents=True, exist_ok=True)
            cache_path(destination, video).write_text(json.dumps(raw, ensure_ascii=False, indent=2), encoding='utf8')
            print(model_name, scheme_name, video.name, len(raw['frames']), raw['quality']['confidence'], flush=True)
            results.append(raw)
        return results
    finally:
        if sock:
            sock.close()
        browser.terminate(); browser.wait()
        shutil.rmtree(profile, ignore_errors=True)


def row(raw):
    detected = sum(bool(frame['points']) for frame in raw['frames'])
    foot = [point for frame in raw['frames'] for point in frame['points'][27:33] if point]
    foot_visibility = sum(point['visibility'] for point in foot) / len(foot) if foot else 0
    inference = [frame['inferenceMs'] for frame in raw['raw']]
    return {
        'model': raw['model'], 'scheme': raw['scheme'], 'video': raw['video'], 'group':
            'wrong_view' if 'oblique' in raw['video'].lower() else 'stress' if raw['video'].endswith(('LJMU-side-walk.mp4', 'side-crop.mp4')) else 'standard',
        'frames': len(raw['frames']), 'detectedFrames': detected, 'detectionRate': detected / len(raw['frames']),
        'qualityCoverage': raw['quality']['coverage'], 'qualityConfidence': raw['quality']['confidence'],
        'footVisibility': foot_visibility, 'direction': raw['direction'], 'gaitGrade': raw['gait']['grade'] if raw['gait'] else None,
        'm02': (raw['readings'].get('M02') or {}).get('reading'), 'initMs': raw['initMs'],
        'coldInferenceMs': inference[0] if inference else None,
        'warmMeanInferenceMs': sum(inference[1:]) / len(inference[1:]) if len(inference) > 1 else None,
        'endToEndMs': raw['endToEndMs'], 'browserWallSeconds': raw['browserWallSeconds'],
        'videoSha256': raw['videoSha256'], 'modelSha256': raw['modelSha256'], 'delegate': raw['delegate'],
        'cleanup': raw['cleanup'], 'crop': raw['crop'], 'settings': raw['settings'],
    }


def select_scheme(rows):
    full = [item for item in rows if item['model'] == 'full']
    by_scheme = {}
    for scheme in SCHEMES:
        sample = [item for item in full if item['scheme'] == scheme and item['group'] != 'wrong_view']
        by_scheme[scheme] = sum(item['detectionRate'] + item['qualityCoverage'] + item['footVisibility'] for item in sample) / len(sample)
    return max(by_scheme, key=by_scheme.get), by_scheme


def main():
    missing = [path for path in [*VIDEOS, *MODELS.values()] if not path.exists()]
    if missing:
        raise FileNotFoundError('\n'.join(map(str, missing)))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    crops = {video: stable_crop(video) for video in VIDEOS}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort', '--port', str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close(); break
            except OSError:
                time.sleep(.1)
        full_jobs = [('full', scheme, video, crops[video]) for scheme in SCHEMES for video in VIDEOS]
        raw_results = run_browser(origin, full_jobs)
        rows = [row(raw) for raw in raw_results]
        selected, scores = select_scheme(rows)
        validation_jobs = [(model, selected, video, crops[video]) for model in ('lite', 'heavy') for video in VIDEOS]
        raw_results += run_browser(origin, validation_jobs)
        rows = [row(raw) for raw in raw_results]
    finally:
        vite.terminate(); vite.wait()
    payload = {
        'runId': time.strftime('phase2-%Y%m%d-%H%M%S'), 'selectedScheme': selected, 'selectionScores': scores,
        'mediapipeVersion': json.loads((ROOT / 'node_modules/@mediapipe/tasks-vision/package.json').read_text())['version'],
        'gitCommit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
        'modelFiles': {name: {'path': str(path.relative_to(ROOT)), 'sha256': sha256(path), 'bytes': path.stat().st_size} for name, path in MODELS.items()},
        'videoFiles': {str(path.relative_to(VIDEO_ROOT)).replace('\\', '/'): {'sha256': sha256(path), 'bytes': path.stat().st_size} for path in VIDEOS},
        'parameters': {'enhancement': {'brightness': 1.12, 'contrast': 1.08}, 'crop': 'fixed full-trajectory box + 0.08 normalized margin', 'productionWidthCap': 960},
        'rows': rows,
    }
    (OUTPUT / 'summary.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf8')
    print('PASS', len(rows), 'runs; selected', selected)


def run_all_full():
    manifest = json.loads((ROOT / '.npm-cache/stage84-diagnostics/after/paths.json').read_text(encoding='utf8'))
    videos = []
    seen = set()
    for relative, digest in manifest.items():
        if '/' not in relative or digest in seen:
            continue
        diagnostic = ROOT / '.npm-cache/stage84-diagnostics/after' / (digest + '.json')
        path = VIDEO_ROOT / relative
        if not path.exists() or not diagnostic.exists() or json.loads(diagnostic.read_text(encoding='utf8')).get('error'):
            continue
        seen.add(digest); videos.append(path)
    existing = OUTPUT / 'raw/full/V0_production'
    jobs = [('full', 'V0_production', video, {'x': 0, 'y': 0, 'width': 1, 'height': 1, 'source': 'not-used'})
            for video in videos if not cache_contains(existing, video)]
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort', '--port', str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close(); break
            except OSError:
                time.sleep(.1)
        results = run_browser(origin, jobs) if jobs else []
    finally:
        vite.terminate(); vite.wait()
    payload = {'totalValidPublicVideos': len(videos), 'newRuns': len(results), 'videos': [str(path.relative_to(VIDEO_ROOT)).replace('\\', '/') for path in videos],
               'rows': [row(raw) for raw in results]}
    (OUTPUT / 'all-full-summary.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf8')
    print('PASS all-full', len(videos), 'valid videos,', len(results), 'new runs')


def phase5_weightgait():
    """Analyze the nine official WeightGait public samples once without changing experiment parameters."""
    directory = VIDEO_ROOT / '99_异常视频测试样本' / 'weightgait-public-samples'
    videos = sorted(directory.glob('*-browser.webm'))
    existing = OUTPUT / 'raw/full/V0_production'
    jobs = [('full', 'V0_production', video, {'x': 0, 'y': 0, 'width': 1, 'height': 1, 'source': 'not-used'})
            for video in videos if not cache_contains(existing, video)]
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort', '--port', str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close(); break
            except OSError:
                time.sleep(.1)
        results = run_browser(origin, jobs) if jobs else []
    finally:
        vite.terminate(); vite.wait()
    payload = {'source': 'WeightGait official samples', 'license': 'academic use only; citation required',
               'videos': [str(video.relative_to(VIDEO_ROOT)).replace('\\', '/') for video in videos],
               'newRuns': len(results), 'rows': [row(raw) for raw in results]}
    (OUTPUT / 'phase5-weightgait-summary.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf8')
    print('PASS phase5-weightgait', len(videos), 'videos,', len(results), 'new runs')


def cleanup_smoke():
    video = VIDEOS[0]
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort', '--port', str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close(); break
            except OSError:
                time.sleep(.1)
        result = run_browser(origin, [('full', 'V0_production', video, {'x': 0, 'y': 0, 'width': 1, 'height': 1, 'source': 'not-used'})])[0]
    finally:
        vite.terminate(); vite.wait()
    if not all(result['cleanup'].values()):
        raise AssertionError(result['cleanup'])
    (OUTPUT / 'cleanup-smoke.json').write_text(json.dumps({'video': result['video'], 'cleanup': result['cleanup']}, ensure_ascii=False, indent=2), encoding='utf8')
    print('PASS cleanup', result['cleanup'])


def phase3_missing_models():
    """Complete the Lite/Full/Heavy comparison for the visually confirmed A/B walking set."""
    video = VIDEO_ROOT / '99_异常视频测试样本' / 'side-walk.mp4'
    jobs = []
    for model in ('lite', 'heavy'):
        destination = OUTPUT / 'raw' / model / 'V0_production'
        if not cache_contains(destination, video):
            jobs.append((model, 'V0_production', video, {'x': 0, 'y': 0, 'width': 1, 'height': 1, 'source': 'not-used'}))
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort', '--port', str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close(); break
            except OSError:
                time.sleep(.1)
        results = run_browser(origin, jobs) if jobs else []
    finally:
        vite.terminate(); vite.wait()
    print('PASS phase3 missing models', len(results), 'new runs')


if __name__ == '__main__':
    phase3_missing_models() if '--phase3-missing-models' in sys.argv else cleanup_smoke() if '--cleanup-smoke' in sys.argv else phase5_weightgait() if '--phase5-weightgait' in sys.argv else run_all_full() if '--all-full' in sys.argv else main()
