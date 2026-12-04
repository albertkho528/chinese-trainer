"""Generate the redistributable two-component subset from the pinned Make Me a Hanzi dictionary."""
import json,sys
from pathlib import Path
from urllib.request import urlopen
root=Path(__file__).resolve().parents[1]
url='https://raw.githubusercontent.com/skishore/makemeahanzi/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/dictionary.txt'
entries=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urlopen(url).read()
# Keep the full usable component index, so newly imported vocabulary unlocks boards.
boards={}
for line in entries.splitlines():
    item=json.loads(line)
    ids=item.get('decomposition','')
    if len(ids)==3 and ids[0] in '⿰⿱' and all('\u2e80'<=c<='\u9fff' and c not in '⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻' for c in ids[1:]):
        boards[item['character']]=ids
(root/'public/resources/components.json').write_text(json.dumps(boards,ensure_ascii=False,separators=(',',':'))+'\n')
