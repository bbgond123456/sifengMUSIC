"""Rebuild the drop's beat map from the shipped stereo WAV (NumPy + SciPy)."""
import json
from pathlib import Path

import numpy as np
from scipy.io.wavfile import read
from scipy.signal import butter, correlate, find_peaks, sosfiltfilt


root = Path(__file__).resolve().parent
rate, audio = read(root.parent / 'assets' / 'drop.wav')
assert audio.dtype == np.int16 and rate == 44100
x = audio.mean(axis=1) / 32768


def ms(t):
    return round(t * rate / 1000)


def smooth(values, width):
    return np.convolve(values, np.hanning(width) * 2 / (width - 1), 'same')


def band(lo, hi):
    return sosfiltfilt(butter(3, [lo, hi], fs=rate, btype='bandpass', output='sos'), x)


# Search the entire recording. The low-end maximum follows the attack, so
# use it only for counting and estimating the period, never as a tap time.
bass = np.sqrt(smooth(band(45, 185) ** 2, ms(32)))
peaks = find_peaks(bass, height=.60 * bass.max(), distance=ms(300))[0]
assert len(peaks) == 28, 'Unexpected drum count. Review the chart before replacing the map.'
period, start = np.polyfit(np.arange(len(peaks)), peaks, 1)
anchors = np.rint(start + period * np.arange(len(peaks))).astype(int)
assert np.max(abs(anchors - peaks)) < ms(40)

# Align the repeated kick waveform while rejecting vocals and isolated hats.
kick = band(65, 380)
for _ in range(3):
    template = np.median([kick[p-ms(45):p+ms(44)] for p in anchors], axis=0)
    w = ms(4)
    for i, p in enumerate(anchors):
        window = kick[p-ms(45)-w:p+ms(44)+w]
        anchors[i] += np.argmax(correlate(window, template, 'valid')) - w


def spectrum(p):
    return np.log1p(2.5 * abs(np.fft.rfft(x[p-512:p+512] * np.hanning(1024))))


def flux(p):
    return np.maximum(0, spectrum(p+22) - spectrum(p-22)).sum()


# Center the template on the common broadband attack. A single vocal
# consonant must not be able to displace a beat from the drum sequence.
times = range(-91, -21)
curves = np.array([[flux(p + ms(t)) for t in times] for p in anchors])
offset = times[np.argmax(smooth(np.median(curves, axis=0), 13))]
onsets = anchors + ms(offset)
assert max(abs(np.diff(onsets) - period)) < ms(3)
strength = np.array([max(smooth(row, 13)) for row in curves])
beats = [{'time': round(p / rate, 6), 'bass': round(100 * bass[k] / bass.max()),
          'attack': round(100 * a / strength.max())}
         for p, k, a in zip(onsets, peaks, strength)]
(root / 'beats.json').write_text('[\n  ' + ',\n  '.join(map(json.dumps, beats)) + '\n]\n')
print(f'{len(beats)} kicks, {60*rate/period:.2f} BPM, {period*1000/rate:.2f} ms')
for i, b in enumerate(beats):
    print(i, b)
