# Seamless wind-sea detail map from a directional wave spectrum: RG = surface slope, B = foam lace.   python3 ocean_tex.py <out.webp>
import numpy as np, sys
from PIL import Image
N = 512; r = np.random.default_rng(11); ky, kx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij'); k = np.hypot(kx, ky); k[0, 0] = 1
c = (kx * .8 + ky * .6) / k; P = np.exp(-(4.0 / k) ** 2) * k ** -3.6 * (.25 + .75 * c ** 2) * np.exp(-(k / 190.) ** 2); P[0, 0] = 0; A = np.sqrt(P) * (r.standard_normal((N, N)) + 1j * r.standard_normal((N, N)))
f = lambda a: np.fft.ifft2(a).real; sx, sy = f(1j * kx * A), f(1j * ky * A); q = np.sqrt((sx ** 2 + sy ** 2).mean()); sx, sy = sx / q, sy / q
yy, xx = np.mgrid[0:N, 0:N]; pt = r.random((420, 2)) * N; d1 = np.full((N, N), 1e9); d2 = d1.copy(); w = f(A / k); w = w / w.std() * 7                                     # foam: warped cell walls = lace
for a, b in pt: dx = np.abs((xx + w - a) % N); dx = np.minimum(dx, N - dx); dy = np.abs((yy + np.roll(w, 90, 0) - b) % N); dy = np.minimum(dy, N - dy); d = np.hypot(dx, dy); d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
lace = np.exp(-((d2 - d1) / 3.2) ** 1.3); g = f(np.fft.fft2(r.standard_normal((N, N))) * np.exp(-(k / 9) ** 2) * (k > 0)); g = g / g.std(); lace = np.clip(lace * (.62 + .3 * g) + .12 * g + .12, 0, 1)
Image.fromarray((np.clip(np.dstack([sx / 5.5 + .5, sy / 5.5 + .5, lace]), 0, 1) * 255).astype(np.uint8)).save(sys.argv[1], quality=90)
