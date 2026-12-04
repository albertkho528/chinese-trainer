"""Build the pinned HSK 3.0 vocabulary packs. Usage: python scripts/build-hsk.py [complete.min.json]"""
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REV = '7ac65bf1a6387d35f1ade478906172a19311c7f9'
URL = f'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/{REV}/complete.min.json'
raw = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urlopen(URL).read()
if hashlib.sha256(raw).hexdigest() != '52d8e64ba65a6db4a38ea34302c6de5df53cdb5145254b25edcbf93b80676434':
    raise ValueError('Unexpected vocabulary revision')
sentences = json.loads((ROOT / 'scripts/sentences.json').read_text())
levels = {i: [] for i in range(1, 8)}
preferred = {'个':'gè','了':'le','着':'zhe','得':'de','还':'hái','长':'cháng','都':'dōu','地':'dì','中':'zhōng','为':'wèi','要':'yào','只':'zhǐ','会':'huì','行':'xíng','看':'kàn','觉':'jué','没':'méi','过':'guò','和':'hé','数':'shù','几':'jǐ','那':'nà','这':'zhè'}
# Keep reference-only glosses for alternate forms, but prefer a usable classroom gloss.
scaffold = {
    '见面':'to meet someone in person', '纪录':'a record', '干吗':'why; what for',
    '老头儿':'an old man', '看望':'to visit someone', '下功夫':'to put in sustained effort',
    '效仿':'to emulate', '无可厚非':'understandable; giving little cause for criticism',
    '纯朴':'simple and sincere', '火暴':'explosive; hot-tempered', '抑扬顿挫':'rhythmic variations in pitch and pace',
    '水灵灵':'fresh and full of life', '得意扬扬':'visibly pleased with oneself', '做证':'to testify',
    '的':'marks possession or links a description to a noun', '了':'marks completion or a change of situation',
    '在':'to be at a place', '是':'to be', '我':'I; me', '你':'you', '他':'he; him',
    '她':'she; her', '有':'to have; there is', '不':'not', '这':'this', '个':'a general measure word',
    '被':'marks the passive voice', '把':'marks the object affected by an action', '吗':'a yes-or-no question particle',
}
def reference(gloss):
    return 'variant of ' in gloss.lower() or gloss.lower().startswith(('see ', 'surname ', 'used in '))
for entry in json.loads(raw):
    levels_here = [int(tag[1:]) for tag in entry['l'] if tag.startswith('n')]
    if not levels_here:
        continue
    text = entry['s']
    readings = {}
    for form in entry['f']:
        reading = form['i']['y']
        for gloss in form['m']:
            if gloss and gloss not in readings.setdefault(reading, []):
                readings[reading].append(gloss)
    forms = [[p, m] for p, m in readings.items() if p and m]
    for _, glosses in forms:
        glosses.sort(key=reference)
    forms.sort(key=lambda row: (row[0] != preferred.get(text), row[0][0].isupper(), reference(row[1][0])))
    assert forms, text
    if text in scaffold:
        forms[0][1] = list(dict.fromkeys([scaffold[text]] + forms[0][1]))
    levels[min(levels_here)].append((entry.get('q') or 999999, text, forms))
for level, entries in levels.items():
    words = [[text, forms] for _, text, forms in sorted(entries)]
    data = {'words':words, 'sentences':sentences[str(level)]}
    (ROOT / f'public/hsk/{level}.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')) + '\n')
    print(level,len(words),len(data['sentences']))
