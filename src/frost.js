// 살얼음 결정 성장에서 영감을 받은 아주 얇은 선 패턴.
// 커서 '주변'의 흩어진 씨앗점에서 수지상(dendrite) 가지가 자란다 — 커서 중심의 원형 효과가 되지 않도록.
// 각 선분은 태어나는 시각(ms)을 가지며, 기다린 시간만큼만 그려진다.
//   깊이 0~1 : 약 3초 안에 형성되는 주된 패턴
//   깊이 2~3 : 그 이후에도 아주 느리게 계속 자라는 잔가지 → 오래 기다릴수록 더 촘촘해짐

const SPEED = [120, 90, 46, 22]; // 깊이별 성장 속도(px/s)
const WIDTH = [1.0, 0.75, 0.55, 0.45];
const ALPHA = [0.62, 0.5, 0.4, 0.32];

function rng(seed) {
  let s = Math.floor(seed * 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function growFrost(cx, cy, unit, seed = Math.random()) {
  const rand = rng(seed);
  const segs = [];
  const seeds = 4 + Math.floor(rand() * 3);

  function branch(x, y, ang, len, depth, t0) {
    const step = (depth === 0 ? 7 : 5) * unit;
    const n = Math.max(2, Math.round(len / step));
    const dt = (step / (SPEED[depth] * unit)) * 1000;
    let t = t0;
    let a = ang;
    let nextBud = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      a += (rand() - 0.5) * 0.24;
      const nx = x + Math.cos(a) * step;
      const ny = y + Math.sin(a) * step;
      segs.push({ x1: x, y1: y, x2: nx, y2: ny, t, d: depth });
      x = nx;
      y = ny;
      t += dt;
      if (depth < 3 && --nextBud <= 0 && i < n - 2) {
        const left = (n - i) * step;
        const side = rand() < 0.5 ? -1 : 1;
        // 서리 결정처럼 약 60° 각도로 갈라짐, 양쪽으로 쌍을 이루기도 함
        branch(x, y, a + side * (0.95 + rand() * 0.2), left * (0.35 + rand() * 0.25), depth + 1, t + 60);
        if (rand() < 0.45) {
          branch(x, y, a - side * (0.95 + rand() * 0.2), left * (0.25 + rand() * 0.2), depth + 1, t + 160);
        }
        nextBud = (depth === 0 ? 2 : 1) + Math.floor(rand() * 3);
      }
    }
  }

  for (let k = 0; k < seeds; k++) {
    const pa = (k / seeds) * Math.PI * 2 + rand() * 1.2;
    const pr = (18 + rand() * 70) * unit;
    const sx = cx + Math.cos(pa) * pr;
    const sy = cy + Math.sin(pa) * pr * 0.85;
    const len = (110 + rand() * 130) * unit;
    branch(sx, sy, pa + (rand() - 0.5) * 0.9, len, 0, rand() * 550);
  }
  segs.sort((p, q) => p.d - q.d);
  return segs;
}

// age: 패턴이 생긴 뒤 흐른 시간(ms), k: 전체 투명도 배율(사라질 때 1→0)
export function drawFrost(ctx, segs, age, k) {
  if (k <= 0.003) return;
  let curD = -1;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.t > age) continue;
    if (s.d !== curD) {
      curD = s.d;
      ctx.lineWidth = WIDTH[curD];
    }
    const fresh = Math.min(1, (age - s.t) / 500);
    ctx.globalAlpha = ALPHA[s.d] * fresh * k;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
