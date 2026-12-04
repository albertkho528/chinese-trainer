"""Emit idempotent SQL for a catalog level. Pipe into psql after migration 003."""
from pathlib import Path
import argparse
import json

parser = argparse.ArgumentParser()
parser.add_argument('level', choices=range(1, 8), type=int)
parser.add_argument('--start', default=0, type=int, help='First pack (zero-based)')
parser.add_argument('--limit', type=int, help='Maximum packs to emit')
args = parser.parse_args()
data = json.loads((Path(__file__).resolve().parents[1] / f'public/hsk/{args.level}.json').read_text())
def literal(value):
    return "'" + json.dumps(value,ensure_ascii=False,separators=(',',':')).replace("'", "''") + "'::jsonb"
rows = []
for pack, start in enumerate(range(0,len(data['words']),16)):
    if pack < args.start or (args.limit is not None and pack >= args.start + args.limit):
        continue
    rows.append(f"({args.level},{pack},{literal(data['words'][start:start+16])},{literal(data['sentences'] if pack == 0 else [])})")
if rows:
    print('insert into public.ct_hsk_packs(level,pack,words,sentences) values')
    print(',\n'.join(rows))
    print('on conflict (level,pack) do update set words=excluded.words, sentences=excluded.sentences;')
