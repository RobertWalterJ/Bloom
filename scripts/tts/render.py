#!/usr/bin/env python3
"""Record the Learn paragraphs in manifest.src.json with Kokoro-82M (Apache 2.0).

Files are named by a hash of their text, <out>/<voice>/<hash>.ogg (Ogg Opus, mono, about 32 kbps), so only new or changed
paragraphs are rendered. Recordings no page uses any more are moved to <out>/_obsolete/ (never deleted), and
<out>/manifest.json lists what exists. --fake swaps the model for a tone, to test everything else without it.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

RATE = 24000
ROOT = Path(__file__).resolve().parents[2]


def fake_engine():
    def say(text, voice):
        if 'FAIL-FAKE' in text:
            raise RuntimeError('asked to fail')
        t = np.arange(int(RATE * max(0.3, len(text) / 60))) / RATE
        return (0.1 * np.sin(2 * np.pi * (330 if voice.startswith('bf') else 220) * t)).astype(np.float32)
    return say


def kokoro_engine():
    from kokoro import KPipeline
    pipe = KPipeline(lang_code='b', repo_id='hexgrad/Kokoro-82M')

    def say(text, voice):
        parts = [np.asarray(audio, dtype=np.float32) for _, _, audio in pipe(text, voice=voice, speed=1.0) if audio is not None]
        if not parts:
            raise RuntimeError('the model returned no audio')
        return np.concatenate(parts)
    return say


def encode(samples, path):
    tmp = path.with_suffix('.part')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
                    '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip', '-f', 'ogg', str(tmp)],
                   input=samples.astype('<f4').tobytes(), check=True)
    os.replace(tmp, path)


def duration(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)],
                         capture_output=True, text=True, check=True).stdout
    return round(float(out), 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--manifest')
    ap.add_argument('--out')
    ap.add_argument('--voices', default='bf_emma,bm_george')
    ap.add_argument('--fake', action='store_true')
    ap.add_argument('--budget-min', type=float, default=0, help='stop rendering after this many minutes (0: no limit); run again to finish')
    args = ap.parse_args()
    out = Path(args.out) if args.out else ROOT / ('audio/_fake' if args.fake else 'audio')  # tones never land among the real recordings
    src = Path(args.manifest) if args.manifest else ROOT / 'audio/manifest.src.json'
    voices = [v.strip() for v in args.voices.split(',') if v.strip()]
    if not voices or not all(re.fullmatch(r'b[fm]_[a-z]+', v) for v in voices):
        sys.exit('Voices must be British Kokoro voices, such as bf_emma,bm_george')

    pages = json.loads(src.read_text(encoding='utf-8'))['pages']
    texts = {p['hash']: p['text'] for page in pages.values() for p in page}
    if not texts or not all(re.fullmatch(r'[0-9a-f]{8,40}', h) for h in texts):
        sys.exit('No usable paragraphs in ' + str(src))

    engine = None
    rendered = skipped = failed = left = 0
    start = time.monotonic()
    for voice in voices:
        (out / voice).mkdir(parents=True, exist_ok=True)
        for h, text in texts.items():
            path = out / voice / (h + '.ogg')
            if path.exists() and path.stat().st_size:
                skipped += 1
                continue
            if args.budget_min and time.monotonic() - start >= args.budget_min * 60:
                left += 1
                continue
            if engine is None:
                engine = fake_engine() if args.fake else kokoro_engine()  # a model that will not load stops the run
            try:
                encode(engine(text, voice), path)
                rendered += 1
            except Exception as err:  # one bad paragraph never stops the rest; the app uses the device voice for it
                failed += 1
                print('FAILED %s %s: %s (%s)' % (voice, h, err, text[:60]), flush=True)

    # recordings no page uses now: move them aside
    moved = 0
    for folder in sorted(p for p in out.iterdir() if p.is_dir() and not p.name.startswith('_')):
        for f in folder.glob('*.ogg'):
            if f.stem not in texts:
                dest = out / '_obsolete' / folder.name / f.name
                dest.parent.mkdir(parents=True, exist_ok=True)
                os.replace(f, dest)
                moved += 1

    have = sorted(p.name for p in out.iterdir() if p.is_dir() and not p.name.startswith('_') and any(p.glob('*.ogg')))
    try:
        old = {e['hash']: e['dur'] for page in json.loads((out / 'manifest.json').read_text())['pages'].values() for e in page}
    except (OSError, ValueError, KeyError):
        old = {}
    info = {}
    for h in texts:
        v = [x for x in have if (out / x / (h + '.ogg')).exists()]
        if v:
            info[h] = {'v': v, 'dur': old.get(h) or duration(out / v[0] / (h + '.ogg'))}
    manifest = {
        'voices': have,
        'bytes': sum((out / v / (h + '.ogg')).stat().st_size for h, i in info.items() for v in i['v']),
        'pages': {page: [{'hash': p['hash'], 'text': p['text'], 'dur': info[p['hash']]['dur'], 'v': info[p['hash']]['v']}
                         for p in items if p['hash'] in info] for page, items in pages.items()},
    }
    (out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print('%d rendered, %d already there, %d failed, %d moved to _obsolete, %.1f MB listed'
          % (rendered, skipped, failed, moved, manifest['bytes'] / 1e6))
    if left:
        print('::warning::%d left for the next run: run the workflow again to finish' % left)
    if failed and not rendered and not skipped:
        sys.exit('Nothing could be rendered')


if __name__ == '__main__':
    main()
