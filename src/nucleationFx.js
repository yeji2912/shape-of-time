// NUCLEATION 사실감 효과: 흐르는 물줄기, 착수 지점의 물결·물방울, 불규칙하게 번지는 살얼음
// 모든 효과는 실험 시간 t만으로 결정된다 (재생·탐색·포착이 같은 장면을 보여주도록).

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

// ---------- 값 노이즈 ----------
function hash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, seed, oct = 4) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let o = 0; o < oct; o++) {
    s += a * vnoise(x * f, y * f, seed + o * 17);
    f *= 2.03;
    a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, oct));
}

const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// ---------- 살얼음: 결빙 순서 지도 ----------
// 형태 안의 각 지점이 언제 어는지(order)를 미리 계산. 결정 씨앗에서의 거리 + 노이즈 + 손가락처럼 뻗는 수지상 줄기.
export function buildIceField(form, opts) {
  const { ox = 0.3, oy = 0.62, reach = 1.08 } = opts || {};
  const MW = 440;
  const MH = Math.round(MW * (form.naturalHeight / form.naturalWidth));
  const src = makeCanvas(MW, MH);
  const sx = src.getContext('2d', { willReadFrequently: true });
  sx.drawImage(form, 0, 0, MW, MH);
  let alpha;
  try {
    alpha = sx.getImageData(0, 0, MW, MH).data;
  } catch (e) {
    return null;
  }
  const n = MW * MH;
  const order = new Float32Array(n);
  const fa = new Float32Array(n);
  const aspect = MH / MW;
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const i = y * MW + x;
      const a = alpha[i * 4 + 3] / 255;
      fa[i] = a;
      if (a < 0.02) {
        order[i] = 9;
        continue;
      }
      const u = x / MW;
      const v = y / MH;
      const dx = u - ox;
      const dy = ((v - oy) * aspect) / 0.9;
      const d = Math.sqrt(dx * dx + dy * dy) / reach;
      const ang = Math.atan2(dy, dx);
      const w = fbm(u * 7, v * 7 * aspect + 3, 11);
      // 결정이 손가락처럼 앞서 뻗는 줄기들
      const ridge = Math.pow(Math.abs(Math.sin(ang * 9 + w * 4.2)), 7);
      const fine = fbm(u * 38, v * 38 * aspect, 29, 3);
      order[i] = d * (0.86 + 0.3 * w) - 0.055 * ridge * smooth(d / 0.2) + 0.035 * (fine - 0.5);
    }
  }

  // 서리 질감: 미세한 결 + 얼음 결정의 경계선(보로노이) — 한 번만 계산
  const TW = 720;
  const TH = Math.round(TW * aspect);
  const tex = makeCanvas(TW, TH);
  const tx = tex.getContext('2d');
  const tid = tx.createImageData(TW, TH);
  const td = tid.data;
  const seeds = [];
  for (let k = 0; k < 110; k++) seeds.push([hash(k, 1, 5) * TW, hash(k, 2, 5) * TH]);
  const cell = 64;
  const grid = new Map();
  seeds.forEach((s, k) => {
    const key = `${Math.floor(s[0] / cell)},${Math.floor(s[1] / cell)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(k);
  });
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      for (let oy2 = -2; oy2 <= 2; oy2++) {
        for (let ox2 = -2; ox2 <= 2; ox2++) {
          const list = grid.get(`${gx + ox2},${gy + oy2}`);
          if (!list) continue;
          for (const k of list) {
            const ddx = seeds[k][0] - x;
            const ddy = seeds[k][1] - y;
            const dd = ddx * ddx + ddy * ddy;
            if (dd < d1) {
              d2 = d1;
              d1 = dd;
            } else if (dd < d2) d2 = dd;
          }
        }
      }
      const edge = 1 - smooth((Math.sqrt(d2) - Math.sqrt(d1)) / 2.2);
      const grain = fbm(x * 0.35, y * 0.35, 3, 2);
      const streak = fbm(x * 0.02, y * 0.6, 7, 2);
      const a = 0.18 + 0.5 * edge * (0.5 + 0.5 * grain) + 0.3 * Math.max(0, grain - 0.45) + 0.12 * streak;
      const i = (y * TW + x) * 4;
      td[i] = 255;
      td[i + 1] = 255;
      td[i + 2] = 255;
      td[i + 3] = Math.min(255, a * 255);
    }
  }
  tx.putImageData(tid, 0, 0);

  // 반짝임: 얼어붙은 자리에서 가끔 빛나는 작은 점
  const sparkles = [];
  for (let k = 0; sparkles.length < 46 && k < 4000; k++) {
    const u = hash(k, 7, 9);
    const v = hash(k, 8, 9);
    const i = Math.floor(v * MH) * MW + Math.floor(u * MW);
    if (fa[i] < 0.6) continue;
    sparkles.push({ u, v, o: order[i], f: 0.7 + hash(k, 3, 9) * 1.6, ph: hash(k, 4, 9) * 6.28, s: 0.6 + hash(k, 5, 9) * 0.8 });
  }

  const mask = makeCanvas(MW, MH);
  const mctx = mask.getContext('2d');
  const mid = mctx.createImageData(MW, MH);
  const band = makeCanvas(MW, MH);
  const bctx = band.getContext('2d');
  const bid = bctx.createImageData(MW, MH);
  let lastCi = -1;

  // ci: 결정화 진행도 0~1 → 얼어붙은 영역(mask)과 지금 얼고 있는 경계(band)
  const update = (ci) => {
    if (Math.abs(ci - lastCi) < 0.002 && !(ci >= 0.999 && lastCi < 0.999)) return;
    lastCi = ci;
    field.ver++;
    const m = mid.data;
    const b = bid.data;
    const front = ci * 0.82; // order 범위에 맞춘 결빙 전선
    const on = ci > 0.001 && ci < 0.999 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const o = order[i];
      const j = i * 4;
      const k = (front - o) / 0.028;
      const a = ci >= 0.999 ? fa[i] : fa[i] * clamp01(k);
      m[j] = m[j + 1] = m[j + 2] = 0;
      m[j + 3] = a * 255;
      const q = (front - o) / 0.011;
      const e = on * fa[i] * Math.exp(-q * q);
      b[j] = b[j + 1] = b[j + 2] = 255;
      b[j + 3] = e * 255;
    }
    mctx.putImageData(mid, 0, 0);
    bctx.putImageData(bid, 0, 0);
  };

  const field = { mask, band, tex, sparkles, update, ver: 0, front: (ci) => ci * 0.82 };
  return field;
}

// ---------- 물줄기 ----------
// 원본 물줄기 PNG의 각 행 중심·폭을 읽어 두고, 화면에서는 행 단위로 다시 그려 흐름·물결·가늘어짐을 만든다.
export function analyzeStream(img) {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const rows = new Float32Array(H * 2);
  try {
    const d = x.getImageData(0, 0, W, H).data;
    for (let y = 0; y < H; y++) {
      let l = -1;
      let r = -1;
      for (let i = 0; i < W; i++) {
        if (d[(y * W + i) * 4 + 3] > 40) {
          if (l < 0) l = i;
          r = i;
        }
      }
      rows[y * 2] = l < 0 ? W / 2 : (l + r) / 2;
      rows[y * 2 + 1] = l < 0 ? 1 : Math.max(2, r - l + 1);
    }
  } catch (e) {
    for (let y = 0; y < H; y++) {
      rows[y * 2] = W / 2;
      rows[y * 2 + 1] = W * 0.5;
    }
  }
  // 행마다 들쭉날쭉한 값 대신 매끈한 직선으로 근사 (가장자리가 톱니처럼 보이지 않게)
  const fit = (off) => {
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let y = Math.floor(H * 0.04); y < H * 0.96; y++) {
      const v = rows[y * 2 + off];
      n++;
      sx += y;
      sy += v;
      sxx += y * y;
      sxy += y * v;
    }
    const b = (n * sxy - sx * sy) / Math.max(1e-6, n * sxx - sx * sx);
    return [(sy - b * sx) / n, b];
  };
  const fc = fit(0);
  const fw = fit(1);
  return { img, W, H, rows, fc, fw };
}

// sx, sy, sw, sh: 기존 물줄기 배치 상자 / len: 떨어진 길이(0~1) / a: 투명도
export function drawStream(c, S, box, t, len, a, still) {
  const { sy, sh, tipX, wb } = box;
  const { img, W, H, rows } = S;
  if (len <= 0 || a <= 0 || sh <= 2) return;
  // 바닥 폭(wb)과 바닥 중심(tipX)이 형태 속 물기둥과 맞도록 원본 물줄기를 배치
  const bW = Math.max(2, S.fw[0] + S.fw[1] * (H - 1));
  const bC = S.fc[0] + S.fc[1] * (H - 1);
  const sw = W * (wb / bW);
  const sx = tipX - bC * (sw / W);
  const step = 3;
  const n = Math.ceil((sh * len) / step);
  const k = sw / W;
  const flow = still ? 0 : t * 1.05; // 물줄기 길이 단위/초
  const tailF = len; // 떨어지는 머리 위치 (0~1)

  const { fc, fw } = S;
  const cx = (f) => sx + (fc[0] + fc[1] * f * (H - 1)) * k;
  const ww = (f) => Math.max(2, fw[0] + fw[1] * f * (H - 1)) * k;
  // 이음매(바닥)에서는 흔들림·굵기 변화가 0이 되도록 → 형태 속 물기둥과 어긋나지 않음
  const pin = (f) => 1 - smooth((f - 0.8) / 0.2);
  const wobAt = (f) => (Math.sin(f * 15 - t * 11) * 1.1 * f + Math.sin(f * 37 - t * 23) * 0.5 * f) * pin(f);
  const neckAt = (f) => 1 + 0.06 * f * Math.sin(f * 26 - t * 16) * pin(f);
  const headAt = (f) => (tailF < 1 ? Math.sqrt(clamp01((tailF - f) / 0.035)) : 1);

  // 물기둥은 별도 캔버스에 행 단위로 그린 뒤 아주 살짝 흐려 합성 (행 경계가 보이지 않게)
  const dpr = c.getTransform().a || 1;
  const bx0 = Math.min(cx(0), cx(1)) - sw * 0.6;
  const bx1 = Math.max(cx(0), cx(1)) + sw * 0.6;
  const bw = Math.ceil((bx1 - bx0) * dpr);
  const bh = Math.ceil(sh * dpr) + 2;
  if (!S.buf) S.buf = makeCanvas(2, 2);
  const buf = S.buf;
  if (buf.width !== bw || buf.height !== bh) {
    buf.width = bw;
    buf.height = bh;
  }
  const bc = buf.getContext('2d');
  bc.setTransform(1, 0, 0, 1, 0, 0);
  bc.clearRect(0, 0, bw, bh);
  bc.setTransform(dpr, 0, 0, dpr, -bx0 * dpr, -sy * dpr);
  c.save();
  // 두 겹의 흐르는 질감을 엇갈려 섞어 이음매 없이 아래로 흐르게
  for (let pass = 0; pass < 2; pass++) {
    const phase = (flow + pass * 0.5) % 1;
    const wgt = 1 - Math.abs(phase * 2 - 1); // 삼각 가중치
    for (let i = 0; i < n; i++) {
      const y = i * step;
      const f = y / sh;
      if (f > tailF) break;
      // 물결: 아래로 내려가며 커지는 흔들림, 굵기의 맥동(물기둥이 끊어지려는 불안정)
      const wob = wobAt(f);
      // 떨어지는 머리: 끝이 둥글게 좁아짐
      const dw = ww(f) * neckAt(f) * headAt(f) * 1.08;
      if (dw < 0.6) continue;
      const dx = cx(f) + wob;
      const srcY = 0.06 + 0.88 * ((((f - phase) % 1) + 1) % 1);
      const sr = Math.min(H - 2, Math.floor(srcY * (H - 1)));
      const sc = fc[0] + fc[1] * sr;
      const swd = Math.max(2, fw[0] + fw[1] * sr);
      bc.globalAlpha = wgt;
      bc.drawImage(img, Math.max(0, sc - swd / 2), sr, swd, Math.max(1, (step / sh) * H + 0.6), dx - dw / 2, sy + y, dw, step + 0.6);
    }
  }

  bc.globalAlpha = 1;
  // 물기둥 윤곽으로 다듬기 (매끈한 가장자리)
  const edgeL = [];
  const edgeR = [];
  const M = 48;
  for (let q = 0; q <= M; q++) {
    const f = (tailF * q) / M;
    const hw = (ww(f) * neckAt(f) * headAt(f)) / 2;
    const x = cx(f) + wobAt(f);
    edgeL.push([x - hw, sy + f * sh]);
    edgeR.push([x + hw, sy + f * sh]);
  }
  bc.globalCompositeOperation = 'destination-in';
  bc.beginPath();
  edgeL.forEach(([x, y], q) => (q ? bc.lineTo(x, y) : bc.moveTo(x, y)));
  for (let q = edgeR.length - 1; q >= 0; q--) bc.lineTo(edgeR[q][0], edgeR[q][1]);
  bc.closePath();
  bc.fillStyle = '#000';
  bc.fill();
  bc.globalCompositeOperation = 'source-over';
  c.globalAlpha = a * 0.94;
  c.drawImage(buf, bx0, sy, bw / dpr, bh / dpr);
  c.globalAlpha = 1;
  // 가장자리 굴절: 바깥쪽의 얇은 푸른 테 + 안쪽의 밝은 선
  c.lineJoin = 'round';
  const rim = (pts, dx, col, lw) => {
    c.strokeStyle = col;
    c.lineWidth = lw;
    c.beginPath();
    pts.forEach(([x, y], q) => (q ? c.lineTo(x + dx, y) : c.moveTo(x + dx, y)));
    c.stroke();
  };
  rim(edgeL, 0.4, `rgba(112,126,178,${(0.45 * a).toFixed(3)})`, 0.9);
  rim(edgeR, -0.4, `rgba(112,126,178,${(0.38 * a).toFixed(3)})`, 0.9);
  rim(edgeL, 2.2, `rgba(255,255,255,${(0.55 * a).toFixed(3)})`, 1);
  rim(edgeR, -2.6, `rgba(255,255,255,${(0.35 * a).toFixed(3)})`, 0.8);

  // 굴절 하이라이트: 물기둥 안쪽을 빠르게 내려가는 가는 빛줄기
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (let s = 0; s < 6; s++) {
    const sp = 0.9 + (s % 3) * 0.35;
    const p = still ? (s * 0.17) % 1 : (t * sp + s * 0.37) % 1.3;
    const f0 = p - 0.12;
    const f1 = Math.min(tailF, p);
    if (f1 <= 0 || f0 >= tailF) continue;
    const u = -0.28 + ((s * 0.618) % 1) * 0.5;
    c.strokeStyle = `rgba(255,255,255,${(0.22 * a).toFixed(3)})`;
    c.lineWidth = s % 2 ? 0.9 : 1.4;
    c.beginPath();
    for (let q = 0; q <= 8; q++) {
      const f = Math.max(0, f0) + ((f1 - Math.max(0, f0)) * q) / 8;
      const x = cx(f) + wobAt(f) + u * ww(f);
      const y = sy + f * sh;
      if (q === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';

  // 떨어지는 중: 머리 앞의 작은 물방울
  if (tailF < 1) {
    for (let d = 0; d < 3; d++) {
      const f = tailF + 0.025 + d * 0.03;
      const r = Math.max(0.8, ww(tailF) * (0.16 - d * 0.04));
      const x = cx(f);
      const y = sy + f * sh;
      c.globalAlpha = a * (0.8 - d * 0.22);
      waterDrop(c, x, y, r * 0.8, r * 1.3, Math.PI / 2);
    }
  }
  c.restore();
}

// 물방울: 속도 방향으로 늘어난 투명한 알갱이 (테두리 굴절 + 하이라이트)
function waterDrop(c, x, y, rx, ry, ang) {
  c.save();
  c.translate(x, y);
  c.rotate(ang - Math.PI / 2);
  c.beginPath();
  c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(236,241,252,0.55)';
  c.fill();
  c.lineWidth = 0.7;
  c.strokeStyle = 'rgba(118,132,186,0.55)';
  c.stroke();
  c.beginPath();
  c.ellipse(-rx * 0.3, -ry * 0.35, rx * 0.35, ry * 0.25, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.fill();
  c.restore();
}

// ---------- 착수 지점: 물결 링 + 튀는 물방울(포물선) + 왕관 ----------
export function drawSplash(c, tipX, tipY, fw, fh, t, a, calm) {
  if (a <= 0.01) return;
  const u = fw / 1000; // 화면 크기 보정
  c.save();
  // 물결 링: 표면을 따라 퍼지며 옅어짐 (결빙이 진행될수록 잦아듦)
  const ra = a * (1 - 0.75 * calm);
  for (let k = 0; k < 4; k++) {
    const p = (t * 0.85 + k / 4) % 1;
    const rx = fw * (0.018 + 0.13 * p);
    const ry = rx * 0.2;
    const al = ra * 0.42 * (1 - p) * smooth(p / 0.08);
    if (al < 0.01) continue;
    c.lineWidth = 1;
    c.strokeStyle = `rgba(255,255,255,${al.toFixed(3)})`;
    c.beginPath();
    c.ellipse(tipX, tipY + fh * 0.02, rx, ry, 0, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = `rgba(120,132,180,${(al * 0.45).toFixed(3)})`;
    c.beginPath();
    c.ellipse(tipX, tipY + fh * 0.02 + 1.4, rx * 0.995, ry, 0, 0.1, Math.PI - 0.1);
    c.stroke();
  }

  // 왕관: 착수점에서 바깥으로 말려 올라가는 얇은 물막 (계속 깜빡이며 바뀜)
  c.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const side = k % 2 ? 1 : -1;
    const fl = 0.55 + 0.45 * Math.sin(t * (13 + k * 1.7) + k * 2.1);
    const len = fw * (0.012 + 0.016 * ((k * 0.37) % 1)) * fl;
    const ang = -Math.PI / 2 + side * (0.5 + ((k * 0.29) % 0.7));
    const x2 = tipX + Math.cos(ang) * len;
    const y2 = tipY + Math.sin(ang) * len * 0.9;
    c.strokeStyle = `rgba(255,255,255,${(0.5 * a * fl).toFixed(3)})`;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(tipX + side * 2, tipY + 2);
    c.quadraticCurveTo(tipX + Math.cos(ang) * len * 0.5 - side * 3, tipY + Math.sin(ang) * len * 0.6, x2, y2);
    c.stroke();
  }

  // 튀는 물방울: 각자 다른 주기·속도로 포물선을 그리며 떨어짐 (속도 방향으로 늘어남)
  const g = 1500 * u;
  for (let k = 0; k < 18; k++) {
    const per = 0.55 + ((k * 0.383) % 1) * 0.5;
    const tau = (t + k * 0.271) % per;
    const dir = ((k * 0.618) % 1) * 2 - 1;
    const vx = dir * (90 + ((k * 0.77) % 1) * 160) * u;
    const vy = (220 + ((k * 0.43) % 1) * 260) * u;
    const x = tipX + vx * tau;
    const y = tipY - vy * tau + 0.5 * g * tau * tau;
    if (y > tipY + fh * 0.04) continue;
    const vyNow = -vy + g * tau;
    const sp = Math.hypot(vx, vyNow);
    const r = (1.1 + (k % 4) * 0.45) * Math.max(0.8, u * 1.2);
    c.globalAlpha = a * (0.85 - 0.5 * (tau / per));
    waterDrop(c, x, y, r, r * (1 + Math.min(1.8, sp * 0.004)), Math.atan2(vyNow, vx));
  }
  c.globalAlpha = 1;
  c.restore();
}

// ---------- 반짝임 ----------
export function drawSparkles(c, field, ci, acc, t, gx, gy, gw, gh) {
  if (!field || ci <= 0) return;
  const front = field.front(ci);
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (const s of field.sparkles) {
    if (s.o > front - 0.02) continue;
    const tw = Math.pow(Math.max(0, Math.sin(t * s.f * 2.2 + s.ph)), 14);
    const al = tw * (0.55 + 0.35 * acc);
    if (al < 0.03) continue;
    const x = gx + s.u * gw;
    const y = gy + s.v * gh;
    const L = (2 + 3.2 * s.s) * (gw / 900);
    const g = c.createRadialGradient(x, y, 0, x, y, L * 1.6);
    g.addColorStop(0, `rgba(255,255,255,${(al * 0.45).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - L * 1.6, y - L * 1.6, L * 3.2, L * 3.2);
    c.strokeStyle = `rgba(255,255,255,${(al * 0.8).toFixed(3)})`;
    c.lineWidth = 0.6;
    c.beginPath();
    c.moveTo(x - L, y);
    c.lineTo(x + L, y);
    c.moveTo(x, y - L * 0.7);
    c.lineTo(x, y + L * 0.7);
    c.stroke();
    c.fillStyle = `rgba(255,255,255,${Math.min(1, al * 1.3).toFixed(3)})`;
    c.beginPath();
    c.arc(x, y, 1.1, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
