"""Emit the public resource upserts. Run after migration 004 with psql."""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('names', nargs='*', default=['campus','components'])
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
for name in args.names:
    if name not in ('campus','components'):
        parser.error('Expected campus or components')
    data = (root / f'public/resources/{name}.json').read_text().replace("'", "''")
    print(f"insert into public.ct_resources(name, content) values ('{name}','{data}'::jsonb) "
          "on conflict (name) do update set content=excluded.content;")
