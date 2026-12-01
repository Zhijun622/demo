"""Score the held-out public adult clip. These annotated frames never feed the app."""
import json
import re
from pathlib import Path

# Near leg is the right side for the rightward walk. Each frame was reviewed
# against its neighbors on the cropped foot contact sheet, uncertainty about 1 frame.
reference = [(5, 'right'), (19, 'left'), (32, 'right'), (46, 'left'), (60, 'right')]
fixture = Path('.npm-cache/stage833-gait-browser.json')
rows = json.loads(fixture.read_text(encoding='utf8'))['events']
predictions = [(float(re.search(r'([\d.]+) 秒', row['text'])[1]), row['side']) for row in rows]
matches = set()
errors = []
counts = {}
duplicates = 0
for side in ('left', 'right'):
    target = [round((frame - 1) * 1001 / 30000, 6) for frame, label in reference if label == side]
    seen = set()
    side_errors = []
    for offset, index, j in sorted(
        (abs(t - expected), i, j)
        for i, (t, label) in enumerate(predictions) if label == side
        for j, expected in enumerate(target)
    ):
        if offset <= .1 and index not in matches and j not in seen:
            matches.add(index)
            seen.add(j)
            side_errors.append(offset)
    side_predictions = [i for i, (_, label) in enumerate(predictions) if label == side]
    duplicates += sum(i not in matches and any(abs(predictions[i][0] - t) <= .1 for t in target) for i in side_predictions)
    tp, fp, fn = len(seen), len(side_predictions) - len(seen), len(target) - len(seen)
    counts[side] = dict(tp=tp, fp=fp, fn=fn, precision=tp/(tp+fp) if tp+fp else None,
                        recall=tp/(tp+fn), f1=2*tp/(2*tp+fp+fn),
                        mae_ms=1000*sum(side_errors)/len(side_errors) if side_errors else None)
    errors.extend(side_errors)
tp, fp, fn = len(matches), len(rows)-len(matches), len(reference)-len(matches)
result = dict(source='side-crop.mp4', reference_frames=reference, predictions=predictions, per_side=counts,
              precision=tp/(tp+fp) if tp+fp else None, recall=tp/(tp+fn), f1=2*tp/(2*tp+fp+fn),
              mae_ms=1000*sum(errors)/len(errors) if errors else None, misses=fn, duplicates=duplicates)
Path('.npm-cache/stage833-contact-score.json').write_text(json.dumps(result, indent=2), encoding='utf8')
print(json.dumps(result, indent=2))

