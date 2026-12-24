"""Rebuild assets/song.mp3 and rhythm/beats.json from the full recording.

    python3 rhythm/measure.py I_really.m4a

Needs ffmpeg, NumPy and SciPy. The 4:16 recording is not in the repository.
The arrangement keeps 0:58-1:46 and 3:07-4:16. The first minute has almost no
drums and 1:46-3:07 repeats the chorus.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt

root = Path(__file__).resolve().parent
SR, N, HOP = 44100, 1024, 44
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'],
                     capture_output=True, check=True).stdout
stereo = np.frombuffer(raw, '<f4').reshape(-1, 2).astype(float)
mono = stereo.mean(axis=1)


def rise(signal, centres, gap):
    """Positive spectral change around sample positions, in three bands."""
    frames = np.stack([signal[i-512:i+512] if 512 <= i < len(signal)-512 else np.zeros(N) for i in centres])
    spec = np.log1p(2.5 * abs(np.fft.rfft(frames * np.hanning(N), axis=1)))
    freq = np.fft.rfftfreq(N, 1/SR)
    diff = np.maximum(0, spec[gap:] - spec[:-gap])
    return [diff[:, (freq >= lo) & (freq < hi)].sum(axis=1) for lo, hi in ((30, 250), (250, 3500), (3500, 16000))]


def section(name, start, period, count):
    """Fit one gently accelerating grid to the attacks between two bar lines."""
    centres = np.arange(int((start-.25)*SR), int((start+period*count+.3)*SR), HOP)
    bands = [np.pad(np.convolve(b, np.hanning(9)/4, 'same'), 2) for b in rise(mono, centres, 4)]
    curve, t = sum(w*b/b.std() for w, b in zip((1, 1, .8), bands)), centres/SR
    k = np.arange(count)

    def score(grid):
        return np.interp(grid, t, curve).sum() + .35*np.interp(grid+period/2, t, curve).sum()

    grid = max((start+a+(period+d)*k for a in np.arange(-.05, .0501, .002) for d in np.arange(-.0012, .00121, .0001)), key=score)
    peak, strength = [], []
    for c in grid:
        near = abs(t-c) < .035
        i = np.argmax(curve[near])
        peak.append(t[near][i])
        strength.append(curve[near][i])
    peak, strength = np.array(peak), np.array(strength)
    use = strength > .7*np.median(strength)
    for _ in range(5):
        fit = np.polyfit(k[use], peak[use], 2, w=strength[use])
        miss = abs(peak-np.polyval(fit, k))
        use = (miss < max(.006, 2*np.median(miss[use]))) & (strength > .5*np.median(strength))
    print(f'{name}: {use.sum()}/{count} beats, median residual {1000*np.median(miss[use]):.1f} ms')
    return np.polyval(fit, k)


intro = section('intro', 60.73, .4683, 32)
chorus = section('chorus', 75.713, .46834, 64)
rest = section('rest', 187.49, .4612, 16)
climb = section('climb', 194.87, .4597, 52)
drop = section('drop', 218.77, .459, 64)
outro = section('outro', 248.15, .459, 16)
# The quiet bars have few attacks. Take them evenly between two firm bar lines.
rest = rest[0] + (climb[0]-rest[0])*np.arange(16)/16

begin = intro[0]-2.713
seam = 2*chorus[-1]-chorus[-2]-begin
length = round((seam+256-rest[0])*SR)
cut, fade = round(seam*SR)-round(.012*SR), round(.010*SR)
first, second = np.zeros((length, 2)), np.zeros((length, 2))
a, b = round(begin*SR), round(rest[0]*SR)-round(.012*SR)
part = stereo[a:a+length]
first[:len(part)] = part
part = stereo[b:b+length-cut]
second[cut:cut+len(part)] = part
ramp = np.linspace(0, np.pi/2, fade)
out_gain, in_gain, tail = (np.arange(length) < cut).astype(float), (np.arange(length) >= cut).astype(float), np.zeros(length)
out_gain[cut:cut+fade], in_gain[cut:cut+fade] = np.cos(ramp), np.sin(ramp)
span = round(1.6*SR)
tail[cut:cut+span] = .55*np.cos(np.linspace(0, np.pi/2, span))**2*(1-out_gain[cut:cut+span])
ring = sosfiltfilt(butter(2, 220, fs=SR, btype='highpass', output='sos'), first, axis=0)
song = first*out_gain[:, None] + second*in_gain[:, None] + ring*tail[:, None]
n = round(1.9*SR)
song[:n] *= np.linspace(0, 1, n)[:, None]**1.6
n = round(.25*SR)
song[-n:] *= np.linspace(1, 0, n)[:, None]
song *= min(1, .97/abs(song).max())
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k',
                str(root.parent/'assets'/'song.mp3')], input=song.astype('<f4').tobytes(), check=True)

beats = np.concatenate([intro-begin, chorus-begin, *(s-rest[0]+seam for s in (rest, climb, drop, outro))])
after = np.append(beats, 2*beats[-1]-beats[-2])
mix = song.mean(axis=1)
levels = np.array([[[b.max() for b in rise(mix, int((t+h*(u-t))*SR)+HOP*np.arange(-14, 15), 4)] for h in (0, .5)]
                   for t, u in zip(after, after[1:])])
levels = np.minimum(1.4, levels/np.percentile(levels.reshape(-1, 3), 98, axis=0))
accent = np.clip((levels*(1.1, 1, .7)).sum(axis=2)/2.8, 0, 1)
rows = [{'time': round(float(t), 6), 'bass': round(100*min(1, lv[0, 0])), 'attack': round(100*ac[0]), 'half': round(100*ac[1])}
        for t, lv, ac in zip(beats, levels, accent)]
target = Path(sys.argv[2]) if len(sys.argv) > 2 else root/'beats.json'
target.write_text('[\n  ' + ',\n  '.join(map(json.dumps, rows)) + '\n]\n')
print(f'{len(rows)} beats, {length/SR:.2f} s, seam at {seam:.3f} s')
