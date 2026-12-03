"""Decode every unique stream fully and extract original pictures at four positions."""
import csv
import json
import pathlib
import re
import subprocess
import cv2
from PIL import Image,ImageDraw
import numpy as np

root=pathlib.Path('.npm-cache/stage82-real-videos')
out=pathlib.Path('.npm-cache/stage84-diagnostics')
paths=json.loads((out/'before/paths.json').read_text(encoding='utf8'))
ffmpeg=str(pathlib.Path('.npm-cache/qa82-ffmpeg.exe').resolve())
unique={}
rows=[]
for name,digest in paths.items():
    if digest not in unique:
        path=root/name
        proc=subprocess.run([ffmpeg,'-nostdin','-hide_banner','-v','info','-xerror','-i',str(path),'-map','0:v:0','-an','-fps_mode','passthrough','-f','null','-'],capture_output=True)
        log=proc.stderr.decode('utf8','replace')
        (out/(digest[:12]+'.decode.log')).write_text(log,encoding='utf8')
        cap=cv2.VideoCapture(str(path))
        fps=cap.get(cv2.CAP_PROP_FPS); n=round(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        count=re.findall(r'frame=\s*(\d+)',log)
        row={'width':int(cap.get(3)),'height':int(cap.get(4)),'fps_container':fps,'total_frames':n,'duration_seconds':n/fps if fps else None,
             'decoded_frames':int(count[-1]) if count else 0,'full_decode':proc.returncode==0,
             'damaged_frames':'未发现解码错误' if proc.returncode==0 else log.strip().splitlines()[-1],
             'rotation':next((line.strip() for line in log.splitlines() if 'rotation' in line.lower()),'无旋转标签')}
        tiles=[]
        for fraction in [.04,.33,.62,.91]:
            cap.set(cv2.CAP_PROP_POS_FRAMES,int(max(0,n-1)*fraction))
            ok,frame=cap.read()
            if ok:
                thumb=Image.fromarray(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB));thumb.thumbnail((195,103));tiles.append(thumb)
        cap.release()
        unique[digest]=row,tiles,path.name
    rows.append(dict(file=name,folder=str(pathlib.PurePosixPath(name).parent),format=pathlib.Path(name).suffix,sha256=digest,**unique[digest][0]))
with (out/'video_inventory.csv').open('w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,rows[0]);w.writeheader();w.writerows(rows)
for page,start in enumerate(range(0,len(unique),8)):
    items=list(unique.values())[start:start+8]
    sheet=Image.new('RGB',(800,130*len(items)),'white');draw=ImageDraw.Draw(sheet)
    for i,(_,tiles,name) in enumerate(items):
        draw.text((4,i*130+1),name,fill='black')
        for j,tile in enumerate(tiles):sheet.paste(tile,(j*200,i*130+20))
    sheet.save(out/f'visual-{page+1}.jpg')
print(len(paths),'paths;',len(unique),'unique streams')
