"""Make the hit sounds out of the song itself. Writes assets/hits.wav and rhythm/hits.json.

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
def room(s, wet, dark=5200, size=.09):
    # A short room, like the one around the drums in the recording.
    k = int(size * sr); ir = band(rng.standard_normal(k + 4000), 300, dark)[2000:2000 + k] * np.exp(-np.arange(k) / sr * 38)
    ir[:int(.004 * sr)] = 0; w = np.convolve(s, ir)[:len(s)]
    return s + wet * w * np.sqrt((s**2).sum() / (w**2).sum())

# A small bright edge so that the hit is still felt on a phone speaker.
edge = noise(2600, 7500) * np.exp(-t * 420); edge /= np.abs(edge).max()
edge += .5 * np.sin(2 * np.pi * 2960 * t) * np.exp(-t * 260); edge /= np.abs(edge).max()

out = {}
for i, (a, z) in enumerate(acts):
    for v in range(2):
        s = shape(drum(a, z, v), [26, 24, 26, 24, 25, 20, 21, 20][i]) + .42 * edge
        out[f'drum{i}{"ab"[v]}'] = s
# Pop clap: three hands a few milliseconds apart, in the same room.
for v in range(2):
    s = sum(g * np.where(t >= d, 1, 0) * np.exp(-np.maximum(0, t - d) * k) for d, g, k in [(0, 1.6, 90), (.009 + .001 * v, .55, 300), (.018, .5, 30)]) * noise(850, 5200)
    out['clap' + 'ab'[v]] = room(s / np.abs(s).max() + .3 * edge, .5)
# Electric piano on F sharp 5: soft hammer, bell above, gone within the beat.
T = np.arange(int(.5 * sr)) / sr; f = 739.99
key = sum(g * np.sin(2 * np.pi * f * c * T + 1.5 * np.exp(-T * 16) * np.sin(2 * np.pi * f * c * T)) * np.exp(-T * 8.5) for c, g in [(1, .6), (1.0035, .4)])
key += .3 * np.sin(2 * np.pi * 4 * f * T) * np.exp(-T * 42) + .22 * np.sin(2 * np.pi * 2 * f * T) * np.exp(-T * 14)
key *= np.minimum(1, T * 1200) * np.minimum(1, (T[-1] - T) * 20)
out['key'] = key

pcm, table = [], {}
for name, s in out.items():
    s = s / np.abs(s).max(); table[name] = [sum(map(len, pcm)), len(s)]; pcm.append((s * 32000).astype('<i2'))
raw = np.concatenate(pcm)
if len(sys.argv) > 2: np.savez(sys.argv[2], **{k: v / np.abs(v).max() for k, v in out.items()})
else:
    raw.tofile(root / 'assets/hits.pcm'); (root / 'rhythm/hits.json').write_text(json.dumps(table) + '\n')
print(len(raw) * 2 // 1024, 'KB')
