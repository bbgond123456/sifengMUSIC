"""Reduce the song to one or two notes of the F sharp major pentatonic per beat.

Writes rhythm/tune.json: two digits per beat, the strongest and second
strongest of F#, G#, A#, C#, D#. Hits are tuned with it, so they follow the
melody and never clash. Usage: python rhythm/tune.py
"""
import json, subprocess
from pathlib import Path
import numpy as np

here = Path(__file__).parent
sr = 44100
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', here.parent / 'assets/song.mp3', '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
x = np.frombuffer(raw, '<f4')
beat = [b['time'] for b in json.loads((here / 'beats.json').read_text())]
n = 16384
f = np.fft.rfftfreq(n, 1 / sr)
band = (f > 180) & (f < 2200)
pitch = np.round(12 * np.log2(f[band] / 440) + 69).astype(int) % 12
out = ''
for i, t in enumerate(beat):
    end = beat[i + 1] if i + 1 < len(beat) else t + .46
    s = x[int(t * sr):int(end * sr)]
    m = np.abs(np.fft.rfft(s * np.hanning(len(s)), n)[band])
    chroma = np.zeros(12)
    np.add.at(chroma, pitch, np.minimum(m, np.percentile(m, 99.5)) ** 2 / f[band])
    order = np.argsort(-chroma[[6, 8, 10, 1, 3]])
    out += f'{order[0]}{order[1]}'
(here / 'tune.json').write_text(json.dumps(out) + '\n')
print(len(out) // 2, 'beats')
