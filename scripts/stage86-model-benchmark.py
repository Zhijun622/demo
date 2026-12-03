"""Run the Phase 8.6 Lite/Full/Heavy benchmark in Edge with original source PTS."""

import csv
import json
import pathlib
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request

import psutil
import websocket


ROOT = pathlib.Path('.').resolve()
VIDEO_ROOT = ROOT / '.npm-cache' / 'stage82-real-videos'
MODEL_ROOT = ROOT / '.npm-cache' / 'stage86-models'
OUTPUT_ROOT = ROOT / '.npm-cache' / 'stage86-model-benchmark'
RAW_ROOT = OUTPUT_ROOT / 'raw'
CSV_PATH = ROOT / 'docs' / 'assessment' / 'STAGE_8_6_MODEL_BENCHMARK.csv'

VIDEOS = [
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-bright-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-left-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-walk.mp4',
    VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'side-crop.mp4',
    VIDEO_ROOT / '99_异常视频测试样本' / 'LJMU-oblique-45deg.mp4',
]

MODELS = {
    'lite': ROOT / 'public' / 'models' / 'pose_landmarker_lite.task',
    'full': MODEL_ROOT / 'pose_landmarker_full.task',
    'heavy': MODEL_ROOT / 'pose_landmarker_heavy.task',
}


def percentile(values, proportion):
    values = sorted(values)
    if not values:
        return None
    at = proportion * (len(values) - 1)
    lower = int(at)
    upper = min(lower + 1, len(values) - 1)
    return values[lower] + (at - lower) * (values[upper] - values[lower])


def model_url(path):
    if path == MODELS['lite']:
        return '/models/pose_landmarker_lite.task'
    return '/@fs/' + path.resolve().as_posix()


def process_snapshot(root_pid):
    try:
        root = psutil.Process(root_pid)
        processes = [root, *root.children(recursive=True)]
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        return {}
    snapshot = {}
    for process in processes:
        try:
            command = ' '.join(process.cmdline())
            times = process.cpu_times()
            snapshot[process.pid] = {
                'cpu': times.user + times.system,
                'rss': process.memory_info().rss,
                'gpu': '--type=gpu-process' in command,
            }
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    return snapshot


class ResourceMonitor:
    def __init__(self, pid):
        self.pid = pid
        self.samples = []
        self.running = False
        self.thread = None

    def start(self):
        self.running = True
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self):
        while self.running:
            self.samples.append(process_snapshot(self.pid))
            time.sleep(.05)

    def stop(self):
        self.running = False
        self.thread.join()
        self.samples.append(process_snapshot(self.pid))
        first = {}
        last = {}
        peak_rss = 0
        peak_gpu_rss = 0
        for sample in self.samples:
            peak_rss = max(peak_rss, sum(item['rss'] for item in sample.values()))
            peak_gpu_rss = max(peak_gpu_rss, sum(item['rss'] for item in sample.values() if item['gpu']))
            for pid, item in sample.items():
                first.setdefault(pid, item)
                last[pid] = item
        cpu = sum(max(0, last[pid]['cpu'] - first[pid]['cpu']) for pid in last if pid in first)
        gpu_cpu = sum(max(0, last[pid]['cpu'] - first[pid]['cpu']) for pid in last if pid in first and last[pid]['gpu'])
        return {
            'processCpuSeconds': cpu,
            'gpuProcessCpuSeconds': gpu_cpu,
            'peakProcessRssMb': peak_rss / 1024 / 1024,
            'peakGpuProcessRssMb': peak_gpu_rss / 1024 / 1024,
        }


def browser_script(url):
    return f"""
(async()=>{{
  const {{createPoseLandmarker}}=await import('/src/services/pose/poseLandmarker.ts');
  const {{openVideo}}=await import('/src/features/motorAssessment/videoAnalysis/videoDecoder.ts');
  const {{identityIssue}}=await import('/src/features/motorAssessment/catalog/footIdentity.ts');
  const file=document.querySelector('#stage86-file').files[0];
  const objectUrl=URL.createObjectURL(file);
  const abort=new AbortController();
  const initStarted=performance.now();
  const created=await createPoseLandmarker({{numPoses:2,signal:abort.signal,modelUrl:{json.dumps(url)}}});
  const initMs=performance.now()-initStarted;
  const source=await openVideo(file,objectUrl,abort.signal);
  const frames=[];
  let rejectedTimestamps=0;
  let last=-Infinity;
  const runStarted=performance.now();
  try{{
    for await(const frame of source.frames()){{
      if(!Number.isFinite(frame.timestamp)||frame.timestamp<=last){{rejectedTimestamps++;continue}}
      last=frame.timestamp;
      const modelTime=Math.max(0,(frame.timestamp-source.metadata.firstTime)*1000);
      const startedAt=performance.now();
      const result=created.model.detectForVideo(frame.canvas,modelTime);
      const completedAt=performance.now();
      const mapPoint=p=>({{x:p.x,y:p.y,z:p.z,visibility:p.visibility,presence:p.presence}});
      frames.push({{
        time:frame.timestamp,duration:frame.duration,modelTime,
        inferenceMs:completedAt-startedAt,
        landmarks:result.landmarks.map(pose=>pose.map(mapPoint)),
        worldLandmarks:result.worldLandmarks.map(pose=>pose.map(mapPoint)),
        canvasWidth:frame.canvas.width,canvasHeight:frame.canvas.height,
      }});
      if(frames.length%30===0)await new Promise(resolve=>setTimeout(resolve,0));
    }}
    const analyzed=frames.map(frame=>({{
      time:frame.time,duration:frame.duration,startedAt:0,completedAt:frame.inferenceMs,
      points:frame.landmarks[0]??[],issues:frame.landmarks.length?[]:['absent'],light:null,
    }}));
    const analysis={{metadata:source.metadata,frames:analyzed,delegate:created.delegate,
      quality:{{status:'ready',confidence:'A',reasons:[],coverage:1,gaps:0,rejectedTimestamps,intervals:[],processedRate:null}}}};
    const identity=analyzed.map((_,index)=>({{
      left:index>0&&index+1<analyzed.length?identityIssue(analysis,index,'left'):'',
      right:index>0&&index+1<analyzed.length?identityIssue(analysis,index,'right'):'',
    }}));
    return {{metadata:source.metadata,delegate:created.delegate,initMs,
      processingWallMs:performance.now()-runStarted,rejectedTimestamps,frames,identity}};
  }}finally{{
    source.close();created.model.close();URL.revokeObjectURL(objectUrl);
  }}
}})()
"""


def lower_chain_metrics(raw):
    all_points = []
    foot_points = []
    missing = 0
    foot_missing = 0
    coordinate_anomalies = 0
    expected = len(raw['frames']) * 33
    expected_feet = len(raw['frames']) * 6
    segment_lengths = {'thigh_left': [], 'thigh_right': [], 'shank_left': [], 'shank_right': []}
    jump_checks = 0
    jump_count = 0

    def valid(point):
        return point and all(isinstance(point.get(key), (int, float)) for key in ('x', 'y', 'visibility'))

    def distance(a, b, width, height):
        return ((a['x'] - b['x']) ** 2 * width ** 2 + (a['y'] - b['y']) ** 2 * height ** 2) ** .5

    previous = [None, None]
    for frame in raw['frames']:
        pose = frame['landmarks'][0] if frame['landmarks'] else []
        width, height = frame['canvasWidth'], frame['canvasHeight']
        for index in range(33):
            point = pose[index] if index < len(pose) else None
            if not valid(point):
                missing += 1
                if index >= 27:
                    foot_missing += 1
                continue
            all_points.append(point)
            if index >= 27:
                foot_points.append(point)
            if not 0 <= point['x'] <= 1 or not 0 <= point['y'] <= 1:
                coordinate_anomalies += 1
        for side, suffix in ((0, 'left'), (1, 'right')):
            indices = [23 + side, 25 + side, 27 + side, 29 + side, 31 + side]
            if len(pose) <= max(indices) or not all(valid(pose[index]) for index in indices):
                previous[side] = None
                continue
            hip, knee, ankle, heel, toe = [pose[index] for index in indices]
            thigh = distance(hip, knee, width, height)
            shank = distance(knee, ankle, width, height)
            segment_lengths['thigh_' + suffix].append(thigh)
            segment_lengths['shank_' + suffix].append(shank)
            leg = thigh + shank
            center = ((heel['x'] + toe['x']) * width / 2 - hip['x'] * width,
                      (heel['y'] + toe['y']) * height / 2 - hip['y'] * height)
            previous_point = previous[side]
            if previous_point and leg >= 20:
                dt = frame['time'] - previous_point['time']
                if 0 < dt <= .2:
                    jump_checks += 1
                    displacement = ((center[0] - previous_point['center'][0]) ** 2 +
                                    (center[1] - previous_point['center'][1]) ** 2) ** .5 / leg
                    if displacement > min(.28, 5 * dt + .05):
                        jump_count += 1
            previous[side] = {'time': frame['time'], 'center': center}

    def average(key, points):
        values = [point.get(key) for point in points if isinstance(point.get(key), (int, float))]
        return sum(values) / len(values) if values else None

    cvs = []
    for values in segment_lengths.values():
        if len(values) > 1 and sum(values) > 0:
            mean = sum(values) / len(values)
            variance = sum((value - mean) ** 2 for value in values) / (len(values) - 1)
            cvs.append(100 * variance ** .5 / mean)

    swap_flags = [bool(item['left'] == '双侧运动链疑似交换' or item['right'] == '双侧运动链疑似交换')
                  for item in raw['identity']]
    swap_runs = []
    start = None
    for index, flag in enumerate([*swap_flags, False]):
        if flag and start is None:
            start = index
        elif not flag and start is not None:
            end = index - 1
            times = raw['frames']
            duration = times[end]['time'] - times[start]['time'] if end > start else (times[start]['duration'] or 0)
            swap_runs.append({'startFrame': start + 1, 'endFrame': end + 1, 'durationSeconds': duration})
            start = None

    inference = [frame['inferenceMs'] for frame in raw['frames']]
    source_span = raw['frames'][-1]['time'] - raw['frames'][0]['time'] if len(raw['frames']) > 1 else 0
    return {
        'frames': len(raw['frames']),
        'detectedFrames': sum(bool(frame['landmarks']) for frame in raw['frames']),
        'sourceFps': (len(raw['frames']) - 1) / source_span if source_span > 0 else None,
        'meanVisibility': average('visibility', all_points),
        'meanPresence': average('presence', all_points),
        'footMeanVisibility': average('visibility', foot_points),
        'footMeanPresence': average('presence', foot_points),
        'landmarkMissingRate': missing / expected if expected else None,
        'footMissingRate': foot_missing / expected_feet if expected_feet else None,
        'coordinateAnomalyRate': coordinate_anomalies / expected if expected else None,
        'footJumpRate': jump_count / jump_checks if jump_checks else None,
        'lowerChainLengthCvPct': sum(cvs) / len(cvs) if cvs else None,
        'identitySwapFrames': sum(swap_flags),
        'identitySwapRuns': len(swap_runs),
        'identitySwapDurationSeconds': sum(run['durationSeconds'] for run in swap_runs),
        'identitySwapDetails': swap_runs,
        'totalInferenceMs': sum(inference),
        'meanInferenceMs': sum(inference) / len(inference) if inference else None,
        'p50InferenceMs': percentile(inference, .5),
        'p95InferenceMs': percentile(inference, .95),
        'processingFps': len(inference) / (sum(inference) / 1000) if inference and sum(inference) else None,
    }


def open_cdp(browser, origin, profile_path):
    port_file = pathlib.Path(profile_path, 'DevToolsActivePort')
    for _ in range(200):
        if port_file.exists() and port_file.stat().st_size:
            break
        time.sleep(.1)
    port = port_file.read_text().splitlines()[0]
    pages = json.load(urllib.request.urlopen('http://127.0.0.1:' + port + '/json/list'))
    socket_url = next(page['webSocketDebuggerUrl'] for page in pages if page['type'] == 'page')
    return websocket.create_connection(socket_url, suppress_origin=True, timeout=1800)


def run():
    missing = [path for path in [*VIDEOS, *MODELS.values()] if not path.exists()]
    if missing:
        raise FileNotFoundError('\n'.join(map(str, missing)))
    RAW_ROOT.mkdir(parents=True, exist_ok=True)
    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    vite = subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--strictPort',
                             '--port', str(port)], stdout=subprocess.DEVNULL)
    rows = []
    try:
        for _ in range(150):
            try:
                urllib.request.urlopen(origin, timeout=2).close()
                break
            except OSError:
                time.sleep(.1)
        for model_name, path in MODELS.items():
            model_output = RAW_ROOT / model_name
            model_output.mkdir(parents=True, exist_ok=True)
            profile_path = pathlib.Path(tempfile.mkdtemp(prefix='edge-profile-', dir=OUTPUT_ROOT))
            browser = subprocess.Popen([
                r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', '--headless=new',
                '--disable-background-networking', '--disable-extensions', '--no-proxy-server',
                '--remote-debugging-port=0', '--user-data-dir=' + str(profile_path), 'about:blank',
            ], stderr=subprocess.DEVNULL)
            sock = None
            try:
                sock = open_cdp(browser, origin, profile_path)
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
                    if js('location.origin===' + json.dumps(origin) + ' && !!document.body'):
                        break
                    time.sleep(.1)
                for video in VIDEOS:
                    js("if(!document.querySelector('#stage86-file'))document.body.insertAdjacentHTML('beforeend','<input id=stage86-file type=file>')")
                    document = call('DOM.getDocument')['root']['nodeId']
                    node = call('DOM.querySelector', nodeId=document, selector='#stage86-file')['nodeId']
                    call('DOM.setFileInputFiles', nodeId=node, files=[str(video.resolve())])
                    monitor = ResourceMonitor(browser.pid)
                    monitor.start()
                    wall_started = time.perf_counter()
                    raw = js(browser_script(model_url(path)))
                    resources = monitor.stop()
                    resources['benchmarkWallSeconds'] = time.perf_counter() - wall_started
                    metrics = lower_chain_metrics(raw)
                    relative = video.relative_to(VIDEO_ROOT).as_posix()
                    record = {
                        'model': model_name,
                        'modelFile': path.name,
                        'modelBytes': path.stat().st_size,
                        'video': relative,
                        'delegate': raw['delegate'],
                        'initMs': raw['initMs'],
                        'decodeAndProcessMs': raw['processingWallMs'],
                        'rejectedTimestamps': raw['rejectedTimestamps'],
                        **metrics,
                        **resources,
                    }
                    raw_path = model_output / (video.stem + '.json')
                    raw_path.write_text(json.dumps({
                        'model': model_name,
                        'modelFile': path.name,
                        'video': relative,
                        'delegate': raw['delegate'],
                        'initMs': raw['initMs'],
                        'metadata': raw['metadata'],
                        'rejectedTimestamps': raw['rejectedTimestamps'],
                        'identity': raw['identity'],
                        'frames': raw['frames'],
                        'metrics': metrics,
                        'resources': resources,
                    }, ensure_ascii=False, indent=2), encoding='utf8')
                    rows.append(record)
                    print(model_name, video.name, metrics['frames'], f"{metrics['meanInferenceMs']:.1f} ms", flush=True)
            finally:
                if sock:
                    sock.close()
                browser.terminate()
                browser.wait()
                shutil.rmtree(profile_path, ignore_errors=True)
    finally:
        vite.terminate()
        vite.wait()

    timestamp_sequences = {}
    for model_name in MODELS:
        for raw_path in (RAW_ROOT / model_name).glob('*.json'):
            raw = json.loads(raw_path.read_text(encoding='utf8'))
            key = raw['video']
            timestamps = [frame['time'] for frame in raw['frames']]
            if key in timestamp_sequences and timestamps != timestamp_sequences[key]:
                raise AssertionError('Source PTS differ between models: ' + key)
            timestamp_sequences[key] = timestamps
    fieldnames = list(rows[0])
    with CSV_PATH.open('w', newline='', encoding='utf-8-sig') as destination:
        writer = csv.DictWriter(destination, fieldnames=fieldnames, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(rows)
    (OUTPUT_ROOT / 'summary.json').write_text(json.dumps({
        'models': {name: {'file': path.name, 'bytes': path.stat().st_size} for name, path in MODELS.items()},
        'videos': [path.relative_to(VIDEO_ROOT).as_posix() for path in VIDEOS],
        'sameSourcePtsAcrossModels': True,
        'rows': rows,
    }, ensure_ascii=False, indent=2), encoding='utf8')
    print('PASS', len(rows), 'runs', CSV_PATH)


if __name__ == '__main__':
    run()
