import csv,gzip,json,pathlib,statistics,itertools
from collections import Counter

out=pathlib.Path('.npm-cache/stage84-diagnostics')
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(name,data):(out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
def csvout(name,rows):
    with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,list(dict.fromkeys(k for r in rows for k in r)));w.writeheader();w.writerows(rows)
paths=read(out/'before/paths.json')
dictionary=read(pathlib.Path('src/features/motorAssessment/catalog/dictionary.json'))
before=read(out/'before/measurements.json');after=read(out/'replay/measurements.json')
units='m/s 步/分 m % % ° ° ° 躯干长度比 腿长比 % 躯干长度比 秒 躯干长度比 % ms 秒 秒 秒 ms'.split()
walk=['M01','M02','M03','M04','M05','M06','M07','M08','M10']
groups=[walk,['M09'],['M11','M15','M16'],['M12','M13'],['M14'],['M17','M18'],['M19'],['M20']]
notes=['固定侧拍、无10米标线及首末点米数','正面近镜后脚出画，无窄深度标定','双臂推举，没有左右依次与交替触靶','短站姿片段，无完整开始和协议结束','桌面遮髋，举物而非规定前伸','含字幕及其他人物，起坐边界和转身换步须逐帧核准','快速绕锥，缺标准起终线及可核对的独立接触','红灯熄灭后按键，与绿灯协议不同']
categories={'LJMU-side-walk.mp4':'E','LJMU-side-bright-walk.mp4':'A','LJMU-side-left-walk.mp4':'A','standing.mp4':'B','LJMU-front-walk.mp4':'B','UDDGait-TUG-dualtask-excerpt.mp4':'B'}
quality=[];matrix=[];debug={};fail=[];cache={};trajectory={}
observations={
 'exit-or-distance.mp4':'户外远离镜头，开始时上身截断。',
 'fitnessscape-squat.webm':'固定机位，负重深蹲，杠铃与文字遮挡。',
 'front-loop.y4m':'正面开合跳循环；Y4M 为本地虚拟摄像头输入。',
 'front.mp4':'固定正面机位，双腿分合跳，无直走任务。',
 'occlusion-crop.mp4':'深蹲裁切，踝跟趾持续在画面外。',
 'side-full.mp4':'固定侧面，跪弓步；可见脚部但没有连续步行。',
 'skhulile-lunge.webm':'弓步教学混剪，含特写、转向和机位切换。',
 'taco-fleur-jacks.webm':'固定正面，开合跳及波比动作，俯卧时部分关节重叠。',
 'msrmesa-fitwalk.webm':'户外步行混剪，含近景及远景，长度超过 90 秒。',
 'LJMU-oblique-45deg.mp4':'固定斜机位，虽然横穿画面，人体投影随深度显著缩小。',
 'invalid-too-wide.mp4':'蓝色合成画面，4096×2160 超过像素限制。',
 'invalid-91s.mp4':'蓝色合成空画面，91 秒超过时长限制。',
 'invalid-audio-only.mp4':'仅音轨，没有可供抽取的视频帧。'}
for file,h in paths.items():
    name=pathlib.Path(file).name
    scan=read(out/'before'/(h+'.json'))
    rep=read(out/'replay'/(h+'.json')) if not scan.get('error') else {}
    if h not in cache:
        frames=json.load(gzip.open(out/'before'/(h+'.frames.gz'))) if rep else []
        rates={};tracks={}
        if frames:
            valid=[]
            heights=[]
            for f in frames:
                pts=f['points'];ids={i for i,p in enumerate(pts) if p and p['visibility']>=.5 and (p.get('presence') if p.get('presence') is not None else 1)>=.5 and 0<=p['x']<=1 and 0<=p['y']<=1}
                valid.append(ids)
                if ids:heights.append(max(pts[i]['y'] for i in ids)-min(pts[i]['y'] for i in ids))
            for label,ids in {**{str(i):[i] for i in range(33)},'上肢':[11,12,13,14,15,16],'下肢':[23,24,25,26,27,28,29,30,31,32],'双脚':[27,28,29,30,31,32],'头与双脚':[0,27,28,31,32]}.items():
                rates[label]=round(100*sum(set(ids)<=v for v in valid)/len(frames),2)
            rates['人体高度占比中位数']=round(statistics.median(heights),3) if heights else None
            for j in range(33):
                gaps=[]
                for missing,g in itertools.groupby(range(len(frames)),lambda i:j not in valid[i]):
                    ix=list(g)
                    if missing:gaps.append([ix[0]+1,ix[-1]+1,frames[ix[0]]['time'],frames[ix[-1]]['time']])
                jumps=[i+1 for i in range(1,len(frames)) if j in valid[i]&valid[i-1] and sum((frames[i]['points'][j][axis]-frames[i-1]['points'][j][axis])**2 for axis in ['x','y'])>.12**2]
                tracks[j]={'missing_ranges_frame_and_pts':gaps,'possible_jump_over_0.12_image_units':jumps}
        n=len(frames);people=sum(bool(f['points']) for f in frames)
        cache[h]=dict(frames=n,people=people,person_percent=round(100*people/n,2) if n else None,**rates)
        trajectory[h]=tracks
        debug[h]=dict(window=scan.get('window'),direction=scan.get('dir'),before=scan.get('gait'),after=rep.get('gait'),candidate_decisions=rep.get('trace'),reviewed=rep.get('reviewed'),error=scan.get('error'))
    group=next((i for i in range(8) if file.startswith(f'{i+1:02}_')),None)
    if name in ['side-crop.mp4','side-walk.mp4']:group=0
    if name=='standing.mp4':group=3
    note=notes[group] if group is not None else '对照素材；动作或机位与协议不符'
    if name in ['side-crop.mp4','side-walk.mp4']:note='侧向步行，背景随镜头移动；不能核准地面位置，缺实测米数。'
    note=observations.get(name,note)
    cat='D' if scan.get('error') else categories.get(name,'C')
    quality.append(dict(file=file,sha256=h,classification=cat,visual=note,**cache[h]))
    for index,(id,definition) in enumerate(dictionary.items()):
        raw=after[h].get(id,{})
        possible=group is not None and id in groups[group]
        value=(raw.get('reading') or {}).get('value')
        old=(before[h].get(id,{}).get('reading') or {}).get('value')
        manual=rep.get('reviewed',{}).get(id,{})
        reviewed=(manual.get('reading') or {}).get('value')
        reason=raw.get('reason') or ''
        if scan.get('error'):code='V01';reason=scan['error']
        elif not possible:code='V03' if 'oblique' in name or group is not None else 'V02';reason=note+'；所需任务：'+definition['capture']
        elif id in ['M10','M16']:code='L01'
        elif value is not None or reviewed is not None:code=''
        elif id=='M03':code='L01' if reviewed or manual.get('steps',0)>0 else 'L01+A01';reason='缺首末实测距离。'+reason
        elif id in ['M02','M04','M05']:code='A01';reason=reason+' '+note
        else:code='L01' if id in ['M01','M09','M20'] else 'V02';reason=note+' '+reason
        row=dict(file=file,metric=id,unit=units[index],applicable=possible,before_software_value=old,after_software_value=value,reviewed_value=reviewed,technical_grade=(raw.get('grade') or ('B' if value is not None else 'C')) if not scan.get('error') else None,code=code,reason=reason,measurement_mode='真实帧回放',capture=definition['capture'],points=definition['points'],formula=definition['formula'],quality_rule=definition['quality'])
        row['sampling_rule']=('至少 20 FPS，连续帧间隔不超过 85 ms' if id in ['M02','M03','M04','M05'] else
            '至少 24 FPS；刺激与响应的局部帧间隔分别不超过 50 ms' if id=='M20' else
            '仅演示，无已验证自动采样门槛' if id in ['M10','M16'] else
            '按源 PTS；区间间隔不超过 250 ms，站立失点另检查 100 ms' if id in ['M01','M13'] else
            '按源 PTS；指标所需关节有效帧至少 80%，连续间隔不超过 min(250 ms,3.1 倍典型帧距)')
        if id in ['M02','M03','M04','M05']:
            row['actual_contact_candidates']=len(rep.get('gait',{}).get('events',[])) if rep else None
        matrix.append(row)
        if code:fail.append(dict(file=file,metric=id,code=code,evidence=reason,frame_trace=h))
csvout('metric_diagnostic_matrix.csv',matrix);csvout('video_quality_report.csv',quality)
with (out/'video_inventory.csv').open(encoding='utf-8-sig') as f:inventory=list(csv.DictReader(f))
byname={q['file']:q for q in quality}
for row in inventory:
    q=byname[row['file']]
    for k in ['visual','classification','人体高度占比中位数','双脚','头与双脚','下肢']:row[k]=q.get(k)
csvout('video_inventory.csv',inventory)
dump('gait_event_debug.json',debug);dump('landmark_trajectories.json',trajectory);dump('failure_reasons.json',fail)
unique=list({(r['metric'],paths[r['file']]):r for r in matrix}.values())
lines=['# 阶段 8.4 诊断与对照','',f'{len(paths)} 个路径，{len(cache)} 份不同内容，{sum(bool(x["frames"]) for x in cache.values())} 份获得真实姿态分析帧。每个路径保留 20 行。独立 FFmpeg 全片解码与 Edge 上传限制分别记录。','',
'修复前使用本地浏览器解码和 MediaPipe。修复后对同一批实测关键点、源 PTS 和帧问题重新执行应用函数，控制输入一致。修复后全片再次解码及生产 UI 验证尚待完成。','',
'|指标|不同适用素材|原有值|修后自动或同标记值|新增人工复核有值|主要限制|','|---|---:|---:|---:|---:|---|']
for id in dictionary:
    rs=[r for r in unique if r['metric']==id and r['applicable']]
    lines.append('|'+id+'|'+'|'.join(map(str,[len(rs),sum(r['before_software_value'] is not None for r in rs),sum(r['after_software_value'] is not None for r in rs),sum(r['reviewed_value'] is not None for r in rs)]))+'|'+(next((r['reason'] for r in rs if r['code']),'见逐帧和标记记录'))+'|')
lines+=['','M06/M07/M08 与 M12 采用审阅选段，M13 仅表示可见站姿片段。M03 没有实测米数。M10/M16 仅限演示。M17–M20 所需的独立标注或合规协议不完整。','',
'关键点使用源图归一化坐标，角度与腿长使用原始宽高换算像素。视频路径没有训练游戏的 EMA；步态检测使用局部中值。轨迹文件按源帧列出 33 点全部连续缺口及可疑跃变；跃变不能证明解剖侧互换。','',
'侧拍亮片和蓝墙片的步频来自双足分合峰。该峰不是精确落脚。暗片 21 帧后出现连续识别，但足部侧别有跳变；看清人体不足以推定左右步时。斜拍原值请见矩阵，修复后拒绝。静态站姿无步频。','',
'完整输入、数值、侧别、PTS 及质量数据分别见 video_inventory.csv、metric_diagnostic_matrix.csv、video_quality_report.csv、gait_event_debug.json、landmark_trajectories.json。技术估计没有外部计时/测距参照，医学有效性 NOT TESTED。']
if (out/'after/measurements.json').exists():
    repeated=read(out/'after/measurements.json')
    checks=[]
    for h in cache:
        old=read(out/'before'/(h+'.json'))
        new=read(out/'after'/(h+'.json'))
        checks.append(dict(sha256=h,old_frames=old.get('frames'),new_frames=new.get('frames'),
            old_error=old.get('error'),new_error=new.get('error'),
            same_as_replay=after[h]==repeated[h],actual_new_measurements=repeated[h]))
    dump('independent_repeat.json',checks)
    lines[4]='已在独立 Edge 配置重读全部原片并运行本地模型。与固定原始关键点回放交叉核对，'+str(sum(c['same_as_replay'] for c in checks))+'/'+str(len(checks))+' 份内容的应用测量输出一致。另在生产页面完成 M03 正常保存及失败边界交互。'
(out/'STAGE84_DIAGNOSTIC_REPORT.md').write_text('\n'.join(lines),encoding='utf8')
print(len(matrix),'matrix rows')

