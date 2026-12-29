#!/usr/bin/env python3
"""Lager en rompakke til siden "Rom" i Inventarium (se README.md, "3D-rom").

    python3 lag-rompakke.py KILDE BESKRIVELSE.json UT [--maks MB] [--navn Rom]

KILDE er mappen med sidene (gangens index.html ytterst, hvert sted i sin egen mappe). Uten --maks blir det én zip.
Med --maks blir ingen zip større enn det: filene fordeles, og store filer deles i path.del1, path.del2 …
"""
import argparse, json, os, sys, zipfile, zlib

STORED = {'.webp', '.jpg', '.jpeg', '.png', '.avif', '.woff2', '.glb', '.mp3', '.ogg'}

def packed(name, data):
    """About how much room the data takes in the zip, its headers included."""
    body = len(data) if os.path.splitext(name)[1].lower() in STORED else len(zlib.compress(data, 6))
    return body + 2 * len(name.encode()) + 200

def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('kilde'); a.add_argument('beskrivelse'); a.add_argument('ut')
    a.add_argument('--maks', type=float, help='største zip i MB'); a.add_argument('--navn', default='Rom')
    o = a.parse_args()
    with open(o.beskrivelse, encoding='utf-8') as f: desc = json.load(f)

    files = {}
    for root, dirs, names in os.walk(o.kilde):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.'))
        for n in sorted(names):
            if not n.startswith('.'):
                full = os.path.join(root, n)
                files[os.path.relpath(full, o.kilde).replace(os.sep, '/')] = full
    files.pop('rompakke.json', None)
    wanted = [(r['navn'], r[k]) for r in desc['rom'] for k in ('side', 'bilde') if r.get(k)]
    wanted += [('lenker', p) for p in desc.get('lenker', {}).values()] + ([('lagret', desc['lagret'])] if desc.get('lagret') else [])
    gone = [f'{who}: {p}' for who, p in wanted if p not in files]
    if gone: sys.exit('Finnes ikke i kilden:\n  ' + '\n  '.join(gone))

    limit = int(o.maks * 1e6) if o.maks else None
    man = {'format': 1, 'rom': desc['rom'], 'filer': {p: os.path.getsize(f) for p, f in files.items()}, 'deler': {}}
    for k in ('lenker', 'lagret'):
        if desc.get(k): man[k] = desc[k]
    space = limit - len(json.dumps(man, ensure_ascii=False).encode()) - 4000 if limit else None
    if limit and space < 100_000: sys.exit('--maks er for lite')

    # The outermost files first, then place by place, so the first zip already opens the hallway where it fits.
    zips, room = [[]], space
    for p in sorted(files, key=lambda p: ('/' in p, p)):
        with open(files[p], 'rb') as f: data = f.read()
        size = packed(p, data)
        pieces = [(p, data, size)]
        if limit and size > space:
            n = int(size / (space * .9)) + 1
            step = -(-len(data) // n)
            pieces = [(f'{p}.del{i + 1}', data[i * step:(i + 1) * step], 0) for i in range(n)]
            pieces = [(q, d, packed(p, d) + 40) for q, d, _ in pieces]
            man['deler'][p] = n
        for q, d, s in pieces:
            if limit and s > room and zips[-1]: zips.append([]); room = space
            zips[-1].append((q, d))
            if limit: room -= s

    os.makedirs(o.ut, exist_ok=True)
    text = json.dumps(man, ensure_ascii=False)
    for i, content in enumerate(zips):
        name = o.navn + (f' - del {i + 1} av {len(zips)}' if len(zips) > 1 else '') + '.zip'
        out = os.path.join(o.ut, name)
        with zipfile.ZipFile(out, 'w') as z:
            z.writestr('rompakke.json', text, zipfile.ZIP_DEFLATED)
            for p, d in content:
                stored = os.path.splitext(p)[1].lower() in STORED
                z.writestr(p, d, zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED)
        print(f'{name}: {os.path.getsize(out) / 1e6:.1f} MB, {len(content)} filer')

if __name__ == '__main__': main()
