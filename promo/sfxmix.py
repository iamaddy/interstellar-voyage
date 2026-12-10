"""Mix the game's own sound effects into the promo score.
Reads meta/sfx.json (sample triggers logged by director.js while rendering: time, name, gain, rate, pan)
and meta/marks.json, adds engine/boost/black-hole loops under the gameplay shots, and writes mix.wav.
Usage: python3 sfxmix.py score.wav mix.wav   (run from promo/)
"""
import json, subprocess, sys, wave
import numpy as np

SR = 44100
score_path, out_path = sys.argv[1], sys.argv[2]

def load_mp3(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)

with wave.open(score_path) as w:
    assert w.getframerate() == SR and w.getnchannels() == 2
    score = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, 2) / 32768.0

N = len(score)
fx = np.zeros((N, 2))
cache = {}
def sample(name):
    if name not in cache: cache[name] = load_mp3(f'../audio/{name}.mp3')
    return cache[name]

def place(x, t0, gain=1.0, pan=0.0):
    i = int(t0 * SR); j = min(N, i + len(x))
    if j <= i: return
    l, r = np.sqrt(0.5 * (1 - pan)), np.sqrt(0.5 * (1 + pan))
    fx[i:j, 0] += x[:j - i, 0] * gain * l * 1.41
    fx[i:j, 1] += x[:j - i, 1] * gain * r * 1.41

# one-shots, with the game's per-sample voice cap
events = json.load(open('meta/sfx.json'))
voices = {}
for e in events:
    x = sample(e['name'])
    if abs(e['rate'] - 1) > 1e-3:
        n = int(len(x) / e['rate']); src = np.arange(n) * e['rate']
        x = np.stack([np.interp(src, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
    live = [t for t in voices.get(e['name'], []) if t > e['t']]
    if len(live) >= e['max']: continue
    voices[e['name']] = live + [e['t'] + len(x) / SR]
    place(x, e['t'], e['gain'], e['pan'])

# loops under gameplay, faded at each cut (the picture dips to black there)
marks = {m['name']: m['t'] for m in json.load(open('meta/marks.json'))['marks']}
order = ['earth', 'belt', 'saturn', 'nebula', 'hole', 'tunnel', 'eden', 'end']
def loop(name, t0, t1, gain, fade=0.35):
    x = sample(name); n = int((t1 - t0) * SR)
    y = np.tile(x, (n // len(x) + 1, 1))[:n]
    env = np.ones(n); f = int(fade * SR)
    env[:f] = np.linspace(0, 1, f); env[-f:] = np.linspace(1, 0, f)
    place(y * env[:, None], t0, gain)
for a, b in zip(order, order[1:]):
    loop('engine_loop', marks[a], marks[b], 0.22)
loop('boost_loop', marks['belt'] + 1.2, marks['belt'] + 5.0, 0.3)
loop('boost_loop', marks['tunnel'] + 2.6, marks['tunnel'] + 5.0, 0.35)
loop('hole_loop', marks['hole'], marks['tunnel'], 0.35, fade=1.5)

mix = score + fx * 0.55
peak = np.abs(mix).max()
if peak > 0.98: mix *= 0.98 / peak
with wave.open(out_path, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
print(f'{len(events)} events, {sum(len(v) for v in voices.values())} placed, peak {peak:.2f}')
