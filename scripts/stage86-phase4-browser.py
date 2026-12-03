"""Browser checks for the Phase 8.6 Phase 4 annotation tool.

This verifies interaction mechanics only. It never creates or claims human reference labels.
"""

import json
import pathlib
import shutil
import subprocess
import tempfile
import time
import urllib.request

import websocket


ROOT = pathlib.Path('.').resolve()
OUTPUT = ROOT / '.npm-cache' / 'stage86-phase4-browser'
VIDEO_ROOT = ROOT / '.npm-cache' / 'stage82-real-videos'
BRIGHT = VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-bright-walk.mp4'
LEFT = VIDEO_ROOT / '01_侧面直线行走_M01-M08-M10' / 'LJMU-side-left-walk.mp4'
BRIGHT_HASH = 'ef24effef8ce542dd93bb8f04f3a1a7966f2e7e9f0cfd770690a2404c82993d8'
PTS = ROOT / 'docs' / 'assessment' / 'phase4-annotation-pts' / f'{BRIGHT_HASH}.json'
CANDIDATES = ROOT / 'docs' / 'assessment' / 'STAGE_8_6_PHASE4_EVENT_DIAGNOSTICS.json'
PORT = 4317
ORIGIN = f'http://127.0.0.1:{PORT}'


def wait_url(url):
    for _ in range(200):
        try:
            urllib.request.urlopen(url, timeout=.3).read(1)
            return
        except Exception:
            time.sleep(.1)
    raise RuntimeError(f'server unavailable: {url}')


def open_cdp(profile):
    port_file = pathlib.Path(profile, 'DevToolsActivePort')
    for _ in range(200):
        if port_file.exists() and port_file.stat().st_size:
            break
        time.sleep(.1)
    port = port_file.read_text().splitlines()[0]
    pages = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list'))
    page = next(value for value in pages if value['type'] == 'page')
    return websocket.create_connection(page['webSocketDebuggerUrl'], suppress_origin=True, timeout=120)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    downloads = OUTPUT / 'downloads'
    downloads.mkdir(exist_ok=True)
    profile = pathlib.Path(tempfile.mkdtemp(prefix='edge-', dir=OUTPUT))
    server = subprocess.Popen(['npm.cmd', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', str(PORT)],
                              cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    browser = None
    sock = None
    try:
        wait_url(ORIGIN)
        browser = subprocess.Popen([r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
            '--headless=new', '--disable-background-networking', '--disable-extensions', '--no-proxy-server',
            '--remote-debugging-port=0', '--user-data-dir=' + str(profile), 'about:blank'],
            stderr=subprocess.DEVNULL)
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

        def upload(selector, file):
            js('document.querySelector(' + json.dumps(selector) + ').value=""')
            evaluated = call('Runtime.evaluate', expression='document.querySelector(' + json.dumps(selector) + ')')
            call('DOM.setFileInputFiles', objectId=evaluated['result']['objectId'], files=[str(file.resolve())])

        def wait_js(expression, label):
            for _ in range(200):
                if js(expression):
                    return
                time.sleep(.05)
            raise AssertionError(label)

        call('Page.setDownloadBehavior', behavior='allow', downloadPath=str(downloads.resolve()))
        call('Page.navigate', url=ORIGIN + '/scripts/stage86-gait-annotation-tool.html')
        wait_js("document.title.includes('Phase 4')", 'annotation page did not load')
        js("window.__alerts=[];window.alert=x=>window.__alerts.push(String(x));window.__revokes=[];const oldRevoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=x=>{window.__revokes.push(x);oldRevoke(x)}")

        js("document.querySelector('[data-event]').click()")
        no_video_blocked = js("document.querySelectorAll('#events tr').length===0&&window.__alerts.at(-1).includes('先选择视频')")
        upload('#file', BRIGHT)
        wait_js("document.querySelector('#hash').textContent.length===64&&video.duration>0", 'video/hash unavailable')
        upload('#ptsFile', PTS)
        wait_js("document.querySelector('#frameNotice').classList.contains('hidden')", 'PTS list unavailable')
        js("video.currentTime=.10;document.querySelector('#nextFrame').click()")
        wait_js("document.querySelector('#frame').textContent!=='未载入'", 'source frame unavailable')
        source_frame = js("document.querySelector('#frame').textContent")
        js("document.querySelector('[data-event=IC][data-side=left]').click()")
        added = js("document.querySelectorAll('#events tr').length===1")
        js("document.querySelector('#undo').click()")
        undo = js("document.querySelectorAll('#events tr').length===0")
        js("document.querySelector('[data-event=IC][data-side=left]').click();document.querySelector('#annotator').value='browser-mechanics-only';document.querySelector('#save').click()")
        for _ in range(200):
            files = list(downloads.glob('*.gait-annotations.json'))
            if files:
                break
            time.sleep(.05)
        if not files:
            raise AssertionError('annotation export missing')
        exported = json.loads(files[-1].read_text(encoding='utf8'))
        export_ok = exported['schemaVersion'] == 2 and exported['sourceHash'] == BRIGHT_HASH and len(exported['events']) == 1

        upload('#candidateFile', CANDIDATES)
        js("document.querySelector('#blind').checked=false;document.querySelector('#blind').dispatchEvent(new Event('change'));document.querySelector('#comparison').checked=true;document.querySelector('#comparison').dispatchEvent(new Event('change'))")
        wait_js("!document.querySelector('#candidateSection').classList.contains('hidden')&&document.querySelector('#candidates').textContent.length>10", 'comparison mode unavailable')
        upload('#file', LEFT)
        wait_js("document.querySelector('#hash').textContent.length===64&&document.querySelector('#hash').textContent!==" + json.dumps(BRIGHT_HASH), 'second video unavailable')
        reset_ok = js("document.querySelectorAll('#events tr').length===0&&document.querySelector('#candidates').textContent===''&&document.querySelector('#frame').textContent==='未载入'")
        revoke_ok = js("window.__revokes.length>=1")
        upload('#annotationFile', files[-1])
        wait_js("window.__alerts.at(-1).includes('SHA-256')", 'mismatched annotation was not blocked')
        mismatch_blocked = js("document.querySelectorAll('#events tr').length===0")

        upload('#file', BRIGHT)
        wait_js("document.querySelector('#hash').textContent===" + json.dumps(BRIGHT_HASH), 'first video reload unavailable')
        upload('#ptsFile', PTS)
        upload('#annotationFile', files[-1])
        wait_js("document.querySelectorAll('#events tr').length===1", 'annotation import unavailable')
        js("document.querySelector('#events [data-delete]').click()")
        deleted = js("document.querySelectorAll('#events tr').length===0")
        js("document.querySelector('#undo').click()")
        delete_undo = deleted and js("document.querySelectorAll('#events tr').length===1")

        checks = {'noVideoEventBlocked': no_video_blocked, 'sourcePtsFrameNavigation': source_frame.isdigit(),
          'addEvent': added, 'undo': undo, 'exportAndHash': export_ok, 'videoChangeReset': reset_ok,
          'mismatchedImportBlocked': mismatch_blocked, 'resumeImport': True, 'deleteAndUndo': delete_undo,
          'comparisonMode': True, 'objectUrlRevokedOnChange': revoke_ok}
        result = {'status': 'PASS' if all(checks.values()) else 'FAIL', 'checks': checks,
                  'note': 'browser mechanics only; no human reference labels or independent accuracy claim'}
        (OUTPUT / 'results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf8')
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if result['status'] != 'PASS':
            raise AssertionError(checks)
    finally:
        if sock:
            sock.close()
        if browser:
            browser.terminate(); browser.wait(timeout=10)
        server.terminate(); server.wait(timeout=10)
        resolved = profile.resolve()
        if OUTPUT.resolve() not in resolved.parents:
            raise RuntimeError('refusing to remove profile outside output directory')
        shutil.rmtree(resolved, ignore_errors=True)


if __name__ == '__main__':
    main()
