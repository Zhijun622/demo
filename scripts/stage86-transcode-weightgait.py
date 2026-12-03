"""Create browser-decodable VP8 derivatives of the official WeightGait sample MP4 files.

The source files are retained. Derived files are never counted as independent subjects.
"""
from pathlib import Path
import cv2


ROOT = Path('.npm-cache/stage82-real-videos/99_异常视频测试样本/weightgait-public-samples')


def transcode(source: Path) -> Path:
    target = source.with_name(source.stem + '-browser.webm')
    if target.exists() and target.stat().st_size > 0:
        return target
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise RuntimeError(f'cannot decode {source}')
    fps = capture.get(cv2.CAP_PROP_FPS)
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    writer = cv2.VideoWriter(str(target), cv2.VideoWriter_fourcc(*'VP80'), fps, (width, height))
    if not writer.isOpened():
        capture.release()
        raise RuntimeError(f'cannot create VP8 WebM {target}')
    frames = 0
    while True:
        ok, frame = capture.read()
        if not ok:
            break
        writer.write(frame)
        frames += 1
    capture.release()
    writer.release()
    if not frames or not target.exists() or not target.stat().st_size:
        raise RuntimeError(f'empty derivative {target}')
    print(source.name, '->', target.name, frames, 'frames', fps, 'fps')
    return target


if __name__ == '__main__':
    for video in sorted(ROOT.glob('*.mp4')):
        transcode(video)
