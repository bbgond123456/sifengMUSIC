"""Make the hit sounds out of the song itself. Writes assets/hits.pcm and rhythm/hits.json.

Every act lends its own drum. Its hits are lined up, the part they have in
common is kept (voices differ from hit to hit and fall away), and the cleanest
hit gives the phase. Usage: python rhythm/hits.py
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import stft, istft, butter, sosfiltfilt
from scipy.ndimage import median_filter

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent
sr = 44100
x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', root / 'assets/song.mp3', '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, '<f4')
beats = [b['time'] for b in json.loads((root / 'rhythm/beats.json').read_text())]
acts = [(0, 32), (32, 64), (64, 96), (96, 112), (112, 164), (164, 196), (196, 228), (228, 244)]
rng = np.random.default_rng(7)
band = lambda s, lo, hi: sosfiltfilt(butter(2, [lo, hi], 'band', fs=sr, output='sos'), s)
length = int(.2 * sr)
t = np.arange(length) / sr

# Percussion only: what is short in time and wide in pitch.
N, H = 1024, 128
_, _, X = stft(x, sr, nperseg=N, noverlap=N - H)
M = np.abs(X)
h, p = median_filter(M, (1, 61)), median_filter(M, (31, 1))
_, P = istft(X * (p**2 / (p**2 + h**2 + 1e-12)), sr, nperseg=N, noverlap=N - H)
P = P[:len(x)]

hop = 22
e = np.sqrt(np.convolve(band(x, 200, 9000)**2, np.ones(88) / 88, 'same')[::hop]) + 1e-5
def onset(b):
    i = int(b); at = beats[i] + (b - i) * (beats[min(i + 1, len(beats) - 1)] - beats[i])
    c = int(at * sr / hop)
    j = max(range(max(30, c - 70), min(len(e) - 420, c + 70)), key=lambda j: e[j:j + 14].max() / e[j - 24:j - 4].mean())
    pk = e[j:j + 30].max()
    return pk / e[max(0, j - 70):j - 6].mean(), pk / e[j + 240:j + 320].mean(), pk, j * hop

def drum(a, z, pick):
    hits = [onset(b) for b in np.arange(a, z, 1 if z - a > 20 else .5)]
    hits = sorted([q for q in hits if q[2] > .1], key=lambda q: -np.log(q[0]) - .5 * np.log(q[1]))[:12]
    cut = lambda s, i: s[i - 256:i - 256 + length + 1300]
    spec = [stft(cut(P, q[3]), sr, nperseg=256, noverlap=224)[2] for q in hits]
    mags = np.array([np.abs(s) / np.sqrt((np.abs(s)**2).sum()) for s in spec])
    common = np.percentile(mags, 45, axis=0)
    ref = spec[pick]
    own = np.abs(ref) / np.sqrt((np.abs(ref)**2).sum())
    _, s = istft(np.minimum(own * 1.4, .75 * common + .25 * own) * np.exp(1j * np.angle(ref)), sr, nperseg=256, noverlap=224)
    # Start two milliseconds before the peak: the finger is not kept waiting.
    s = s[236:]; peak = np.convolve(s[:700]**2, np.ones(40) / 40, 'same').argmax()
    return s[max(0, peak - 90):][:length]

def shape(s, decay, lo=170):
    # Front first: lift the first milliseconds, then let the body go.
    s = band(s, lo, 14000)
    env = np.sqrt(np.convolve(s**2, np.ones(66) / 66, 'same')) + 1e-4
    level = env[:900].max()
    want = level * np.exp(-t * decay)
    s = s * np.clip(want / env, .15, 3.2)**.75
    s *= np.minimum(1, t * 2500) * np.minimum(1, (t[-1] - t) * 60)
    return s / np.abs(s).max()

def noise(lo, hi): return band(rng.standard_normal(length + 4000), lo, hi)[2000:2000 + length]
F6 = 1479.98  # F sharp, two octaves above the middle of the tune
degrees = [0, 2, 4, 7, 9]
L = int(.45 * sr); T = np.arange(L) / sr
norm = lambda s: s / np.abs(s).max()
high = lambda s, lo: sosfiltfilt(butter(2, lo, 'high', fs=sr, output='sos'), s)
def pad(s): return np.pad(s, (0, max(0, L - len(s))))[:L]
def tone(f, parts): return sum(g * np.sin(2 * np.pi * f * m * T) * np.exp(-T * k) for m, g, k in parts) * np.minimum(1, T * 4000)
def room(s, wet=.3):
    # A short bright room, like the one around the drums in the recording.
    k = int(.11 * sr); r = np.random.default_rng(3)
    ir = band(r.standard_normal(k + 4000), 900, 8000)[2000:2000 + k] * np.exp(-np.arange(k) / sr * 36); ir[:180] = 0
    w = np.convolve(s, ir)[:len(s)]
    return s + wet * w * np.sqrt((s**2).sum() / (w**2).sum())

out, gain = {}, {}
def keep(name, s, seconds):
    # The gain undoes the normalizing, so the parts add up as they were designed.
    n = int(seconds * sr); s = s[:n] * np.minimum(1, (n - np.arange(n)) / (.02 * sr))
    gain[name] = np.abs(s).max(); out[name] = s / gain[name]
body = [[norm(high(shape(drum(a, z, v), 30), 300)) for v in range(2)] for a, z in acts]
for i in range(8):
    for v in range(2): keep(f'body{i}{"ab"[v]}', body[i][v], .2)
for v in range(2): keep('edge' + 'ab'[v], pad(norm(noise(3500, 11000) * np.exp(-t * 700))), .014)
# Three tones, each on the five notes of the tune.
for d in range(5):
    f = F6 * 2**(degrees[d] / 12)
    keep(f'high{d}', tone(f, [(1, 1, 24), (2, .35, 45)]), .2)
    keep(f'rim{d}', room(tone(f, [(1, .9, 48), (1.5, .45, 70), (2, .55, 85), (3.01, .3, 130)])), .16)
    keep(f'top{d}', room(tone(2 * f, [(1, 1, 60)])), .1)
    keep(f'bell{d}', room(tone(f, [(1, .8, 15), (2, .42, 26), (3, .2, 42), (4.02, .16, 70)])), .34)

# How loud each act may play each tone: a little below the song, by ear weighting.
def loud(s):
    S = np.abs(np.fft.rfft(s))**2; f = np.fft.rfftfreq(len(s), 1 / sr) + 1e-9
    w = (12194**2 * f**4 / ((f**2 + 20.6**2) * np.sqrt((f**2 + 107.7**2) * (f**2 + 737.9**2)) * (f**2 + 12194**2)))**2 * 1.585
    return 10 * np.log10((S * np.where(f < 250, w * .05, w)).sum() / len(s) + 1e-12)
def faster(s, r): return np.interp(np.arange(0, len(s) - 1, r), np.arange(len(s)), s)
K = int(.03 * sr); first = lambda s: np.pad(s, (0, K))[:K]
mix = {'high': (.85, 1.55, .4, .42), 'rim': (.4, 1.4, .5, 1), 'bell': (.3, 1.5, .42, 1)}
trims = {}
for name, (b, r, e, m) in mix.items():
    trims[name] = []
    for i, (a, z) in enumerate(acts):
        s = first(b * faster(body[i][0], r)) + first(e * out['edgea'] * gain['edgea']) + first(m * out[name + '2'] * gain[name + '2'])
        under = np.median([loud(s) - loud(1.5 * x[int(beats[k] * sr):int(beats[k] * sr) + K]) for k in range(a, z)])
        trims[name].append(round(float(10**((-3.2 - under) / 20)), 3))

pcm, table = [], {}
for name, s in out.items():
    table[name] = [sum(map(len, pcm)), len(s), round(float(gain[name]), 4)]; pcm.append((s * 32000).astype('<i2'))
raw = np.concatenate(pcm)
raw.tofile(root / 'assets/hits.pcm')
(root / 'rhythm/hits.json').write_text(json.dumps({'table': table, 'trims': trims}) + '\n')
print(len(raw) * 2 // 1024, 'KB')
