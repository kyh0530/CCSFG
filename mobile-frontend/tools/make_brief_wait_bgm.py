# -*- coding: utf-8 -*-
"""브리핑 대기 배경음 (잔잔한 로파이 루프) 합성 — 저작권 없는 자체 음원.
느린 4코드 진행(Fmaj7 - Em7 - Dm9 - Cmaj7, 72BPM, 코드당 2마디) × 2회 = 16마디(약 53초), 끝과 처음이 이어지게.
패드 + 일렉트릭 피아노 아르페지오 + 낮은 베이스 + 아주 옅은 레코드 잡음. iOS 는 코드로 소리 크기를 못 줄여서
목소리보다 작게(최대 -15dBFS) 만든다.
실행: python make_brief_wait_bgm.py <출력.mp3>  (numpy, lameenc 필요)"""
import os
import sys

import numpy as np

SR = 44100
BPM = 72
BEAT = 60.0 / BPM
BAR = BEAT * 4
rng = np.random.default_rng(20261002)


def hz(n):                      # MIDI 번호 → Hz
    return 440.0 * 2 ** ((n - 69) / 12)


# 코드 (MIDI) — 패드는 3옥타브 근처, 베이스는 한 옥타브 아래
CHORDS = [
    [53, 57, 60, 64],           # Fmaj7  F A C E
    [52, 55, 59, 62],           # Em7    E G B D
    [50, 53, 57, 60, 64],       # Dm9    D F A C E
    [48, 52, 55, 59],           # Cmaj7  C E G B
]
PROG = CHORDS * 2               # 16마디 (코드당 2마디)
CH_LEN = BAR * 2
L = int(round(CH_LEN * len(PROG) * SR))
TAIL = int(4 * SR)
out = np.zeros(L + TAIL)
t_all = np.arange(L + TAIL) / SR


def add(buf, start_s, sig):
    i = max(0, int(round(start_s * SR)))
    if i >= len(buf):
        return
    j = min(i + len(sig), len(buf))
    buf[i:j] += sig[: j - i]


def env_adsr(n, a, r, total):
    t = np.arange(n) / SR
    e = np.ones(n)
    e[t < a] = t[t < a] / a
    rel_start = total - r
    m = t > rel_start
    e[m] *= np.clip(1 - (t[m] - rel_start) / r, 0, 1)
    return e


# 1) 패드 — 사인 + 살짝 어긋난 사인(합창 느낌) + 약한 2배음, 느린 시작·끝이 다음 코드와 겹친다
pad = np.zeros_like(out)
for k, ch in enumerate(PROG):
    st = k * CH_LEN
    dur = CH_LEN + 1.2
    n = int(dur * SR)
    t = np.arange(n) / SR
    e = env_adsr(n, 1.0, 1.6, dur)
    sig = np.zeros(n)
    for note in ch:
        f = hz(note)
        sig += (np.sin(2 * np.pi * f * t) + 0.6 * np.sin(2 * np.pi * f * 1.0025 * t + 1.3)
                + 0.12 * np.sin(2 * np.pi * 2 * f * t))
    sig *= e * (0.9 + 0.1 * np.sin(2 * np.pi * 0.25 * t))   # 아주 느린 숨쉬기
    add(pad, st, sig / len(ch))

# 2) 일렉트릭 피아노 아르페지오 — 8분음표, 코드 음 한 옥타브 위, 몇 박은 쉬어 잔잔하게
ep = np.zeros_like(out)
PATTERNS = [[0, 2, 1, 3, None, 2, 1, None], [1, None, 2, 3, 2, None, 0, 1],
            [0, 1, 2, None, 3, 2, None, 1], [2, None, 1, 0, None, 1, 2, 3]]
for k, ch in enumerate(PROG):
    notes = [c + 12 for c in ch[:4]]
    for bar in range(2):
        pat = PATTERNS[(k * 2 + bar) % len(PATTERNS)]
        for i, idx in enumerate(pat):
            if idx is None:
                continue
            st = k * CH_LEN + bar * BAR + i * BEAT / 2 + rng.uniform(-0.012, 0.012)   # 사람 손 같은 흔들림
            f = hz(notes[idx])
            dur = 1.8
            n = int(dur * SR)
            t = np.arange(n) / SR
            vel = rng.uniform(0.55, 0.85) * (0.8 if i % 2 else 1.0)
            tone = (np.sin(2 * np.pi * f * t) + 0.28 * np.sin(2 * np.pi * 2 * f * t)
                    + 0.08 * np.sin(2 * np.pi * 3 * f * t))
            e = np.exp(-t / 0.7) * np.minimum(t / 0.006, 1)
            trem = 1 + 0.12 * np.sin(2 * np.pi * 4.2 * t)
            add(ep, st, tone * e * trem * vel)

# 3) 베이스 — 코드 바뀔 때와 둘째 마디 셋째 박
bass = np.zeros_like(out)
for k, ch in enumerate(PROG):
    f = hz(ch[0] - 12)
    for st, ln in ((k * CH_LEN, BAR * 1.4), (k * CH_LEN + BAR + BEAT * 2, BAR * 0.9)):
        n = int(ln * SR)
        t = np.arange(n) / SR
        e = env_adsr(n, 0.03, 0.5, ln) * np.exp(-t / 2.5)
        add(bass, st, (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)) * e)

# 끝 꼬리를 처음에 더해 이음매 없이
mix = 0.55 * pad + 0.42 * ep + 0.35 * bass
mix[:TAIL] += mix[L:L + TAIL]
mix = mix[:L]

# 4) 옅은 레코드 잡음 + 가끔 '틱'
noise = rng.normal(0, 1, L)
a = 0.06                                              # 한 극 저역 통과 (부드러운 쉬익)
for i in range(1, L):
    noise[i] = noise[i - 1] + a * (noise[i] - noise[i - 1])
noise /= np.max(np.abs(noise)) + 1e-9
crack = np.zeros(L)
for pos in rng.integers(0, L - 400, int(L / SR * 2.5)):
    crack[pos:pos + 300] += rng.uniform(0.3, 1.0) * np.exp(-np.arange(300) / 40) * rng.choice([-1, 1])
mix = mix / (np.max(np.abs(mix)) + 1e-9)
mix = mix + 0.035 * noise + 0.03 * crack

# 5) 따뜻하게: 한 극 저역 통과(약 3.5kHz) + 부드러운 포화, 처음 0.4초는 서서히 시작
y = np.empty_like(mix)
alpha = 1 - np.exp(-2 * np.pi * 3500 / SR)
acc = 0.0
for i in range(L):
    acc += alpha * (mix[i] - acc)
    y[i] = acc
y = np.tanh(1.3 * y) / np.tanh(1.3)
y = y / np.max(np.abs(y)) * 0.18                     # 최대 -15dBFS (목소리보다 작게)
# 시작에 페이드를 넣지 않는다 — 반복할 때마다 소리가 꺼졌다 켜진다. 끝과 처음은 꼬리를 겹쳐 이어 놓았다.

pcm = (np.clip(y, -1, 1) * 32767).astype("<i2")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "pylib"))
import lameenc                                        # noqa: E402

enc = lameenc.Encoder()
enc.set_bit_rate(64)
enc.set_in_sample_rate(SR)
enc.set_channels(1)
enc.set_quality(2)
mp3 = enc.encode(pcm.tobytes()) + enc.flush()
dst = sys.argv[1]
with open(dst, "wb") as fp:
    fp.write(mp3)
rms = float(np.sqrt(np.mean(y ** 2)))
print(f"길이 {L / SR:.1f}초 · {len(mp3) / 1024:.0f}KB · 최대 {20 * np.log10(np.max(np.abs(y))):.1f}dBFS · "
      f"평균(RMS) {20 * np.log10(rms):.1f}dBFS → {dst}")
