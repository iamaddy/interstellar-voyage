"""Original instrumental score for the 星际穿越 promo (no voice). numpy only.
Cuts (s): open 0, earth 5, belt 10.5, saturn 15.5, nebula 21, hole 26, tunnel 33, eden 38, end 44.5, out 50.5
"""
import numpy as np, wave, sys

SR = 44100
DUR = 50.5
N = int(SR * DUR) + SR
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
CUTS = dict(open=0, earth=5, belt=10.5, saturn=15.5, nebula=21, hole=26, tunnel=33, eden=38, end=44.5, out=50.5)

def note(n):  # midi -> Hz
    return 440.0 * 2 ** ((n - 69) / 12)

def env_ar(n, a, r):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    if na > 0: e[:na] = np.linspace(0, 1, na) ** 2
    if nr > 0: e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e

def add(sig, t0, pan=0.0, gain=1.0):
    i = int(t0 * SR); j = min(N, i + len(sig)); sig = sig[: j - i] * gain
    L[i:j] += sig * np.sqrt(0.5 * (1 - pan)); R[i:j] += sig * np.sqrt(0.5 * (1 + pan))

def organ(freq, dur, a=1.5, r=2.0, bright=0.5, trem=0.0):
    n = int(dur * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for h, w in ((1, 1.0), (2, 0.5 * bright), (3, 0.25 * bright), (4, 0.18 * bright), (6, 0.08 * bright)):
        ph = rng.uniform(0, 6.28)
        s += w * np.sin(2 * np.pi * freq * h * t * (1 + rng.uniform(-0.0007, 0.0007)) + ph)
    if trem: s *= 1 - trem * (0.5 + 0.5 * np.sin(2 * np.pi * 4.6 * t))
    return s * env_ar(n, a, r)

def pad(midis, t0, t1, amp=0.06, a=1.6, r=2.2, bright=0.5, trem=0.0):
    for k, m in enumerate(midis):
        for det, pan in ((-1, -0.6), (1, 0.6)):
            f = note(m) * (1 + det * 0.0016)
            add(organ(f, t1 - t0 + r, a, r, bright, trem), t0, pan, amp / len(midis) ** 0.5)

def pluck(midi, t0, amp=0.08, dec=0.6, pan=0.0):
    n = int((dec * 4) * SR); t = np.arange(n) / SR; f = note(midi)
    s = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 6) + 0.12 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 10))
    s *= np.exp(-t / dec) * np.minimum(1, t / 0.004)
    add(s, t0, pan, amp)

def lowpass(x, fc):
    # one-pole lowpass; fc may be scalar or per-sample array
    fc = np.broadcast_to(np.asarray(fc, float), x.shape)
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x); z = 0.0
    for i in range(len(x)):
        z = (1 - a[i]) * x[i] + a[i] * z; y[i] = z
    return y

def impact(t0, amp=0.5, f0=70, f1=32, dec=1.6):
    n = int(dec * 3 * SR); t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 5)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / dec) * np.minimum(1, t / 0.003)
    nz = lowpass(rng.standard_normal(n) * np.exp(-t / 0.18), 900.0) * 0.9
    add(s + nz, t0, 0, amp)

def whoosh(t_peak, dur=1.6, amp=0.16, up=True):
    n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    shape = (u ** 3) if up else (1 - u) ** 2
    fc = 300 + 5200 * shape
    s = lowpass(rng.standard_normal(n), fc) * shape
    s2 = lowpass(rng.standard_normal(n), fc) * shape
    i = int((t_peak - (dur if up else 0)) * SR)
    L[i:i + n] += s * amp; R[i:i + n] += s2 * amp

def riser(t_end, dur=3.5, amp=0.05, m0=45, m1=69):
    n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    f = note(m0) * (note(m1) / note(m0)) ** (u ** 1.6)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.2 * np.sin(3.01 * ph)) * u ** 2
    add(s, t_end - dur, 0, amp)

def heartbeat(t0, t1, bpm=56, amp=0.32):
    t = t0
    while t < t1:
        for off, g in ((0, 1.0), (0.24, 0.6)):
            n = int(0.5 * SR); tt = np.arange(n) / SR
            s = np.sin(2 * np.pi * (44 + 30 * np.exp(-tt * 30)) * tt) * np.exp(-tt / 0.12)
            add(s, t + off, 0, amp * g)
        t += 60 / bpm

C = CUTS
# --- opening: low A drone, slow swell
pad([45, 52, 57], C['open'], C['earth'] + 0.8, amp=0.10, a=3.0, r=2.5, bright=0.3)
add(organ(note(33), 6.5, a=2.5, r=2.5, bright=0.2), 0, 0, 0.12)
for i, m in enumerate([69, 72, 76, 74]):
    pluck(m, 1.2 + i * 0.9, amp=0.035, dec=1.2, pan=(-0.4, 0.4)[i % 2])

# --- earth: Am -> F, gentle motif
pad([57, 60, 64], C['earth'], 7.8, amp=0.10, bright=0.45)
pad([53, 57, 60, 64], 7.8, C['belt'] + 0.3, amp=0.10, bright=0.45)
add(organ(note(33), 3.0, 1.0, 1.5, 0.2), C['earth'], 0, 0.12); add(organ(note(29), 3.0, 1.0, 1.5, 0.2), 7.8, 0, 0.12)
for i, m in enumerate([76, 72, 69, 72, 77, 76, 72, 69]):
    pluck(m, C['earth'] + 0.6 + i * 0.6, amp=0.04, dec=0.9, pan=(-0.3, 0.3)[i % 2])

# --- belt: Dm with driving 8th ostinato
pad([50, 57, 62, 65], C['belt'], C['saturn'] + 0.2, amp=0.09, bright=0.6, trem=0.25)
step = 60 / 112 / 2
seq = [62, 69, 65, 69, 62, 69, 67, 69]
t = C['belt']; k = 0
while t < C['saturn'] - 0.05:
    pluck(seq[k % 8], t, amp=0.05, dec=0.22, pan=(-0.5, 0.5)[k % 2]); pluck(seq[k % 8] - 24, t, amp=0.06, dec=0.2)
    t += step; k += 1

# --- saturn: F -> C, wide and open
pad([41, 53, 60, 65, 69], C['saturn'], 18.2, amp=0.11, bright=0.55)
pad([48, 55, 64, 67, 72], 18.2, C['nebula'] + 0.4, amp=0.11, bright=0.6)
for i, m in enumerate([72, 77, 81, 79, 76, 79, 84]):
    pluck(m, C['saturn'] + 0.5 + i * 0.72, amp=0.035, dec=1.4, pan=(-0.5, 0.5)[i % 2])

# --- nebula: Am(add9) shimmer, airy
pad([57, 64, 71, 72, 76], C['nebula'], C['hole'] + 0.3, amp=0.09, a=1.2, bright=0.8, trem=0.15)
for i in range(18):
    pluck([81, 83, 84, 88][i % 4], C['nebula'] + 0.3 + i * 0.27, amp=0.022, dec=0.8, pan=np.sin(i))

# --- black hole: dark drone, dissonance, heartbeat, rumble
pad([33, 40, 45, 46], C['hole'], C['tunnel'] - 0.2, amp=0.12, a=1.0, r=1.0, bright=0.25)
add(organ(note(21), 7.2, a=1.5, r=0.6, bright=0.1), C['hole'], 0, 0.2)
heartbeat(C['hole'] + 0.6, C['tunnel'] - 0.8)
riser(C['tunnel'], dur=4.0, amp=0.06, m0=45, m1=76)

# --- tunnel: fast rising arpeggio over E sus
pad([40, 47, 52, 57, 59], C['tunnel'], C['eden'] + 0.2, amp=0.10, a=0.3, bright=0.8, trem=0.3)
arp = [64, 69, 71, 76, 81, 76, 71, 69]
t = C['tunnel']; k = 0
while t < C['eden'] - 0.1:
    pluck(arp[k % 8] + (12 if t > C['tunnel'] + 2.6 else 0), t, amp=0.045, dec=0.18, pan=(-0.6, 0.6)[k % 2])
    t += 60 / 132 / 4 * 2; k += 1
whoosh(C['tunnel'] + 2.6, dur=1.0, amp=0.18)

# --- eden: resolution to C major, bright and warm
pad([48, 55, 60, 64, 67, 72], C['eden'], 41.2, amp=0.13, a=0.8, bright=0.7)
pad([43, 55, 59, 62, 67, 71], 41.2, C['end'] + 0.4, amp=0.12, bright=0.7)
for i, m in enumerate([72, 76, 79, 84, 83, 79, 76, 79]):
    pluck(m, C['eden'] + 0.8 + i * 0.68, amp=0.04, dec=1.6, pan=(-0.4, 0.4)[i % 2])

# --- end: Am -> F -> C, title hit, long tail
pad([45, 57, 60, 64, 69], C['end'], 46.6, amp=0.13, a=0.3, bright=0.6)
pad([41, 53, 57, 60, 65], 46.6, 48.3, amp=0.13, bright=0.6)
pad([36, 48, 55, 60, 64, 67], 48.3, 49.6, amp=0.14, bright=0.6, r=3.0)
add(organ(note(24), 6.5, a=0.2, r=3, bright=0.15), C['end'], 0, 0.16)

# --- transitions: whooshes into cuts and impacts on title cards
for name in ('earth', 'belt', 'saturn', 'nebula', 'hole', 'tunnel', 'eden'):
    whoosh(C[name], dur=1.3, amp=0.10)
    impact(C[name] + 0.05, amp=0.30 if name not in ('hole', 'eden') else 0.42)
impact(C['end'] + 0.6, amp=0.55, f0=80, f1=28, dec=2.4)
whoosh(C['end'] + 0.6, dur=2.0, amp=0.08, up=False)

# --- reverb (FFT convolution with a decaying-noise impulse)
def reverb(x, secs=2.8, mix=0.28):
    n = int(secs * SR); t = np.arange(n) / SR
    ir = rng.standard_normal(n) * np.exp(-t / (secs / 5))
    ir = lowpass(ir, 6000.0); ir /= np.sqrt(np.sum(ir ** 2))
    m = len(x) + n; F = 1 << (m - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, F) * np.fft.rfft(ir, F), F)[: len(x)]
    return x * (1 - mix) + y * mix
L = reverb(L); R = reverb(R)

mix = np.stack([L, R], 1)[: int(SR * DUR)]
# fade in/out, soft clip, normalize
n = len(mix); t = np.arange(n) / SR
mix *= np.minimum(1, t / 0.6)[:, None] * np.clip((DUR - t) / 2.5, 0, 1)[:, None]
mix = np.tanh(mix * 1.6) / 1.6
mix *= 0.89 / np.max(np.abs(mix))
out = sys.argv[1] if len(sys.argv) > 1 else 'score.wav'
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype('<i2').tobytes())
print('wrote', out, round(n / SR, 2), 's')
