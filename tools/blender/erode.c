// Mountain heightmaps shaped by simulated rainfall (droplet erosion).  gcc -O3 -march=native erode.c -o /tmp/erode -lm && /tmp/erode out.bin
// Output: 4 maps (single peak, twin peaks, mesa, glacier dome) x 256 x 256 x uint16, 0..65535 = 0..1
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#define N 512
static float h[N][N], p0[N][N]; static unsigned sd = 7; static float rf(void) { sd = sd * 1664525u + 1013904223u; return (sd >> 8) / 16777216.f; }
static float hs(int x, int y, int s) { unsigned a = x * 374761393u + y * 668265263u + s * 1274126177u; a = (a ^ (a >> 13)) * 1274126177u; return ((a ^ (a >> 16)) & 0xffff) / 65535.f; }
static float vn(float x, float y, int s) { int i = floorf(x), j = floorf(y); float u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hs(i, j, s) * (1 - u) + hs(i + 1, j, s) * u) * (1 - v) + (hs(i, j + 1, s) * (1 - u) + hs(i + 1, j + 1, s) * u) * v; }
static float fbm(float x, float y, int s, int o, int ridge) { float a = .5, r = 0, t = 0; for (int i = 0; i < o; i++) { float n = vn(x, y, s + i * 17); if (ridge) { n = 1 - fabsf(2 * n - 1); n *= n; } r += a * n; t += a; a *= .5; x = x * 2.03 + 3.1; y = y * 2.03 - 1.7; } return r / t; }
static float ss(float a, float b, float x) { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
int main(int c, char **v) { FILE *f = fopen(v[1], "wb"); for (int m = 0; m < 4; m++) {
  for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) { float X = x * 2.f / N - 1, Y = y * 2.f / N - 1, wx = fbm(X * 2 + 5, Y * 2, 3 + m, 4, 0) - .5, wy = fbm(X * 2, Y * 2 + 9, 8 + m, 4, 0) - .5, d = hypotf(X + wx * .35, Y + wy * .35), r = fbm(X * 3 + m * 7, Y * 3, 21 + m, 7, 1), b = 1 - ss(0, .93, d), H;
    if (m == 0) H = powf(b, 1.25) * (.55 + .6 * r); else if (m == 1) { float a1 = hypotf(X + .3 + wx * .3, Y + .1 + wy * .3), a2 = hypotf(X - .34 + wx * .3, Y - .14 + wy * .3); H = (fmaxf(powf(1 - ss(0, .62, a1), 1.2), .86f * powf(1 - ss(0, .58, a2), 1.2)) + .22 * b) * (.5 + .6 * r); }
    else if (m == 2) { float e = d + (r - .5) * .22; H = .74 * (1 - ss(.38, .56, e)) + .26 * (1 - ss(.55, .9, d)) * (.6 + .6 * r) + .05 * fbm(X * 8, Y * 8, 40, 5, 0) * b; } else H = (.62 * (1 - ss(.35, .9, d)) + .5 * b * r) ;
    h[y][x] = H * (1 - ss(.86, .99, hypotf(X, Y))); }
  int nd = m == 3 ? 90000 : 260000; for (int i = 0; i < nd; i++) { float x = rf() * (N - 3) + 1, y = rf() * (N - 3) + 1, dx = 0, dy = 0, sp = 1, wa = 1, s = 0; for (int k = 0; k < 70; k++) { int I = x, J = y; float u = x - I, w = y - J, a = h[J][I], b = h[J][I + 1], q = h[J + 1][I], e = h[J + 1][I + 1], gx = (b - a) * (1 - w) + (e - q) * w, gy = (q - a) * (1 - u) + (e - b) * u, H = a * (1 - u) * (1 - w) + b * u * (1 - w) + q * (1 - u) * w + e * u * w; dx = dx * .06 - gx * .94; dy = dy * .06 - gy * .94; float l = hypotf(dx, dy); if (l < 1e-9) break; dx /= l; dy /= l; x += dx; y += dy; if (x < 1 || y < 1 || x > N - 3 || y > N - 3) break; int I2 = x, J2 = y; float u2 = x - I2, w2 = y - J2, H2 = h[J2][I2] * (1 - u2) * (1 - w2) + h[J2][I2 + 1] * u2 * (1 - w2) + h[J2 + 1][I2] * (1 - u2) * w2 + h[J2 + 1][I2 + 1] * u2 * w2, dh = H2 - H, cp = fmaxf(-dh, .0006f) * sp * wa * 7;
      if (s > cp || dh > 0) { float dp = dh > 0 ? fminf(dh, s) : (s - cp) * .3f; s -= dp; h[J][I] += dp * (1 - u) * (1 - w); h[J][I + 1] += dp * u * (1 - w); h[J + 1][I] += dp * (1 - u) * w; h[J + 1][I + 1] += dp * u * w; } else { float er = fminf((cp - s) * .3f, -dh); for (int q1 = -2; q1 <= 2; q1++) for (int q2 = -2; q2 <= 2; q2++) { int a1 = J + q1, a2 = I + q2; if (a1 < 0 || a2 < 0 || a1 >= N || a2 >= N) continue; float g = (3 - hypotf(q1, q2)) / 27.f; if (g > 0) h[a1][a2] -= er * g; } s += er; } sp = sqrtf(fmaxf(0, sp * sp - dh * 4)); wa *= .985; } }
  float mx = 0; for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) if (h[y][x] > mx) mx = h[y][x];
  for (int y = 0; y < N; y += 2) for (int x = 0; x < N; x += 2) { float q = (h[y][x] + h[y][x + 1] + h[y + 1][x] + h[y + 1][x + 1]) / 4 / mx; unsigned short o = (q < 0 ? 0 : q) * 65535; fwrite(&o, 2, 1, f); } } fclose(f); return 0; }
