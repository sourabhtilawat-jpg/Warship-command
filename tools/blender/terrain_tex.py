# Seamless terrain detail textures (periodic noise): rock colour, rock normal, and a grass/sand/snow detail pack.   python3 terrain_tex.py <outdir>
import numpy as np, sys
from PIL import Image
N = 512; O = sys.argv[1]; r = np.random.default_rng(4); fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')
def noise(p, lo=1, hi=200, ax=1, ay=1): f = np.hypot(fx * ax, fy * ay); a = np.where((f >= lo) & (f <= hi), np.maximum(f, 1e-6) ** -p, 0); q = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * a).real; q -= q.mean(); return q / q.std()
yy, xx = np.mgrid[0:N, 0:N] / N; warp = noise(1.9, 1, 40) * .03
strata = np.sin(2 * np.pi * (yy * 9 + warp * 9)) * .5 + np.sin(2 * np.pi * (yy * 23 + warp * 16)) * .28                    # bedding layers
ridge = 1 - np.abs(noise(1.5, 2, 120)) ; crack = np.exp(-np.abs(noise(1.7, 3, 90)) * 16); h = .5 * strata + .55 * ridge + .35 * noise(1.1, 6, 220) - 1.0 * crack; h = (h - h.mean()) / h.std()
gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.1, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.1; n = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1); Image.fromarray((np.dstack([-gx * n, gy * n, n]) * 127.5 + 127.5).astype(np.uint8)).save(O + '/rock_n.webp', quality=86)
c = np.array([.47, .44, .40]) + np.array([.05, .035, .015]) * noise(1.8, 1, 30)[..., None] + (h * .085)[..., None] - crack[..., None] * .13; lich = np.clip(noise(1.3, 4, 150) - 1.1, 0, 1)[..., None]; c = c * (1 - lich * .5) + np.array([.42, .44, .3]) * lich * .5; Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(O + '/rock_c.webp', quality=78)
grass = .5 + .17 * noise(.35, 20, 250, 1, .45) + .12 * noise(1.6, 2, 40); sand = .5 + .1 * np.sin(2 * np.pi * (yy * 26 + warp * 22)) + .09 * noise(.4, 40, 250) + .05 * noise(1.6, 2, 20); snow = .5 + .11 * noise(1.5, 2, 90) + .05 * noise(.4, 60, 250)
Image.fromarray((np.clip(np.dstack([grass, sand, snow]), 0, 1) * 255).astype(np.uint8)).save(O + '/ground.webp', quality=74)
