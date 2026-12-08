import { useEffect, useRef, useState } from 'react';
import './nucleation.css';
import { buildIceField, analyzeStream, drawStream, drawSplash, drawSparkles } from './nucleationFx.js';

// 01 NUCLEATION — 살얼음 실험
// 위에서 떨어지는 물이 표면에 닿고(CONTACT) → 결정화되어(CRYSTALLIZE) → 층으로 쌓인다(ACCUMULATE).
// 장면은 '실험 시간 t'만으로 결정되도록 그려서, 재생·일시정지·탐색·포착이 모두 같은 상태를 보여준다.

const BASE = import.meta.env.BASE_URL;
const T_TOTAL = 60; // 실험 전체 길이(초)

const PHASES = [
  { id: 'contact', no: '01', label: 'CONTACT', name: 'Contact', start: 0, end: 8, thumb: '47% 18%', zoom: '560%', water: true },
  { id: 'crystallize', no: '02', label: 'CRYSTALLIZE', name: 'Crystallization', start: 8, end: 34, thumb: '22% 70%', zoom: '520%' },
  { id: 'accumulate', no: '03', label: 'ACCUMULATE', name: 'Accumulation', start: 34, end: 60, thumb: '84% 52%', zoom: '480%' }
];

const DOTS = [
  { id: 'blue', color: '#a9c9f2', from: 0.04, span: 0.22 },
  { id: 'lavender', color: '#c4b2ee', from: 0.3, span: 0.22 },
  { id: 'coral', color: '#f3a89e', from: 0.56, span: 0.26 }
];

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const outCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const lerp = (a, b, k) => a + (b - a) * k;
const fmt = (t) => {
  const s = Math.floor(t);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const phaseAt = (t) => (t < PHASES[1].start ? 0 : t < PHASES[2].start ? 1 : 2);

// 결정화 진행도 (색 영역이 왼쪽 블루 → 라벤더 → 오른쪽 코랄 순으로 드러남)
const crystalAt = (t) => smooth((t - 8) / 32);
const accAt = (t) => smooth((t - 34) / 24);

function rng(seed) {
  let s = Math.floor(seed * 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// 수지상 결정선. 좌표는 '단위 길이' 기준, 시간은 실험 시간(초)
function dendrite(rand, x, y, ang, len, depth, t0, speed, out) {
  const step = depth === 0 ? 0.012 : 0.008;
  const n = Math.max(2, Math.round(len / step));
  const dt = step / (speed * (depth === 0 ? 1 : depth === 1 ? 0.75 : 0.5));
  let a = ang;
  let t = t0;
  let bud = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    a += (rand() - 0.5) * 0.22;
    const nx = x + Math.cos(a) * step;
    const ny = y + Math.sin(a) * step;
    out.push({ x1: x, y1: y, x2: nx, y2: ny, t, d: depth });
    x = nx;
    y = ny;
    t += dt;
    if (depth < 3 && --bud <= 0 && i < n - 2) {
      const left = (n - i) * step;
      const side = rand() < 0.5 ? -1 : 1;
      dendrite(rand, x, y, a + side * (0.98 + rand() * 0.16), left * (0.32 + rand() * 0.22), depth + 1, t, speed, out);
      if (rand() < 0.55) dendrite(rand, x, y, a - side * (0.98 + rand() * 0.16), left * (0.26 + rand() * 0.2), depth + 1, t + 0.2, speed, out);
      bud = 1 + Math.floor(rand() * 3);
    }
  }
}

// 형태 위의 결정선: 표면 아래쪽 씨앗에서 위로 자람. 왼쪽부터 차례로 태어남 (결정 전선을 따라감)
function buildFormFrost() {
  const rand = rng(0.4183);
  const out = [];
  const N = 16;
  for (let k = 0; k < N; k++) {
    const u = 0.14 + (k / (N - 1)) * 0.74 + (rand() - 0.5) * 0.03;
    const y = (0.72 + rand() * 0.2) * (530 / 1232); // 형태 높이 비율 → 너비 단위
    const born = 9 + u * 26 + rand() * 4;
    const ang = -Math.PI / 2 + (rand() - 0.5) * 1.3;
    dendrite(rand, u, y, ang, 0.07 + rand() * 0.1, 0, born, 0.012 + rand() * 0.006, out);
    // ACCUMULATE: 같은 자리에서 늦게 자라는 2차 결정 → 층이 쌓이는 느낌
    if (rand() < 0.75) dendrite(rand, u + (rand() - 0.5) * 0.04, y - 0.05, ang + (rand() - 0.5) * 0.8, 0.05 + rand() * 0.07, 1, 36 + rand() * 16, 0.008, out);
  }
  out.sort((p, q) => p.d - q.d);
  return out;
}

// 사용자 물방울이 남기는 국소 결정
function buildDropFrost(seed) {
  const rand = rng(seed);
  const out = [];
  const n = 5 + Math.floor(rand() * 3);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rand() * 0.8;
    dendrite(rand, Math.cos(a) * 0.004, Math.sin(a) * 0.004, a, 0.02 + rand() * 0.022, 1, rand() * 0.6, 0.012, out);
  }
  out.sort((p, q) => p.d - q.d);
  return out;
}

const LW = [1.1, 0.8, 0.6, 0.45];
const LA = [0.75, 0.62, 0.5, 0.4];
function drawLines(ctx, segs, age, sx, sy, ox, oy, k = 1, flatY = 1) {
  let cur = -1;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.t > age) continue;
    if (s.d !== cur) {
      cur = s.d;
      ctx.lineWidth = LW[cur];
    }
    ctx.globalAlpha = LA[s.d] * Math.min(1, (age - s.t) / 0.8) * k;
    ctx.beginPath();
    ctx.moveTo(ox + s.x1 * sx, oy + s.y1 * sy * flatY);
    ctx.lineTo(ox + s.x2 * sx, oy + s.y2 * sy * flatY);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function blob(ctx, x, y, rx, ry, rgb, a) {
  if (a <= 0.002 || rx <= 1 || ry <= 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.45, `rgba(${rgb},${a * 0.6})`);
  g.addColorStop(0.75, `rgba(${rgb},${a * 0.2})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

const STORE = 'sot:nucleation:captures';
const loadCaptures = () => {
  try {
    const v = JSON.parse(sessionStorage.getItem(STORE) || '[]');
    return Array.isArray(v) ? v.filter((c) => c && typeof c.t === 'number').slice(0, 3) : [];
  } catch (e) {
    return [];
  }
};

// 포착한 순간 중 가장 최근 두 개 → 실험 시간 순서로 TRACE 01 / 02
export const pickTraces = (captures) => captures.slice(0, 2).sort((a, b) => a.t - b.t);

export default function Nucleation({ reduced, coarse, onBack, onImprint, covered = false }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [captures, setCaptures] = useState(loadCaptures);
  const [entered, setEntered] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [flash, setFlash] = useState(0);

  const rootRef = useRef(null);
  const sceneRef = useRef(null);
  const canvasRef = useRef(null);
  const trackRef = useRef(null);
  const sim = useRef({ t: 0, playing: false, dirty: true, drops: [], ready: false, covered: false }).current;
  const api = useRef({});

  // 등장: 아카이브의 오브제 안에서 밝은 실험 공간이 열린다 → UI → 실험 자동 시작
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    const s = setTimeout(() => {
      sim.playing = true;
      setPlaying(true);
    }, reduced ? 300 : 1100);
    return () => {
      cancelAnimationFrame(r);
      clearTimeout(s);
    };
  }, [reduced, sim]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    const ctx = canvas.getContext('2d');
    const off = document.createElement('canvas'); // 형태 레이어 합성용
    const octx = off.getContext('2d');
    const fro = document.createElement('canvas'); // 결정선을 형태 안쪽으로 자르기 위한 레이어
    const fctx = fro.getContext('2d');
    const formFrost = buildFormFrost();
    const icec = document.createElement('canvas'); // 서리 질감 합성용
    const ictx = icec.getContext('2d');
    let ice = null; // 불규칙한 결빙 전선 + 서리 질감 + 반짝임
    let S = null; // 물줄기 행 정보

    let form = null;
    let water = null; // 탈색된 '맑은 물' 버전
    let stream = null;
    let alphaCols = null; // 열마다 가장 위쪽 불투명 픽셀 (물방울 착지점)
    let W = 0;
    let H = 0;
    let dpr = 1;
    let L = null;

    const load = (src) =>
      new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = BASE + src;
      });

    Promise.all([load('nucleation/form.webp'), load('nucleation/stream.webp')]).then(([f, s]) => {
      if (!f || !s) return;
      form = f;
      stream = s;
      const c = document.createElement('canvas');
      c.width = f.naturalWidth;
      c.height = f.naturalHeight;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(f, 0, 0);
      try {
        const img = cx.getImageData(0, 0, c.width, c.height);
        const d = img.data;
        alphaCols = new Float32Array(c.width);
        for (let x = 0; x < c.width; x++) {
          let top = 1;
          for (let y = 0; y < c.height; y++) {
            if (d[(y * c.width + x) * 4 + 3] > 90) {
              top = y / c.height;
              break;
            }
          }
          alphaCols[x] = top;
        }
        for (let i = 0; i < d.length; i += 4) {
          const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
          d[i] = Math.min(255, lerp(d[i], l, 0.85) * 1.06 + 6);
          d[i + 1] = Math.min(255, lerp(d[i + 1], l, 0.85) * 1.06 + 8);
          d[i + 2] = Math.min(255, lerp(d[i + 2], l, 0.85) * 1.06 + 14);
          d[i + 3] = d[i + 3] * 0.82;
        }
        cx.putImageData(img, 0, 0);
        water = c;
      } catch (e) {
        water = f;
      }
      ice = buildIceField(f);
      S = analyzeStream(s);
      sim.ready = true;
      sim.dirty = true;
    });

    // 장면 배치: 데스크톱은 16:9 스테이지 기준, 세로 화면은 장면 박스 기준
    const layout = () => {
      const r = scene.getBoundingClientRect();
      dpr = Math.min(1.75, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      const portrait = W / H < 1.2;
      // 가로 화면에서 스테이지 위에 여백이 있으면 캔버스를 화면 맨 위까지 늘려 물줄기가 위에서부터 이어지게
      const root = scene.closest('.nuc');
      const E = portrait || !root ? 0 : Math.max(0, Math.round(r.top - root.getBoundingClientRect().top));
      canvas.style.top = `${-E}px`;
      canvas.style.height = `${H + E}px`;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round((H + E) * dpr));
      const fw = portrait ? Math.min(W * 0.98, H * 1.9) : W * 0.68;
      const fh = fw * (530 / 1232);
      const bx = W * (portrait ? 0.5 : 0.505);
      const by = H * (portrait ? 0.9 : 0.77);
      L = { fw, fh, bx, by, fx: bx - fw / 2, fy: by - fh, floor: by + fh * 0.015, ext: E };
      off.width = Math.ceil(fw * dpr);
      off.height = Math.ceil(fh * dpr);
      fro.width = off.width;
      fro.height = off.height;
      icec.width = off.width;
      icec.height = off.height;
      sim.dirty = true;
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(scene);

    // 실험 시간 t의 장면을 그린다
    const render = (t, target, tw, th, scale) => {
      const c = target;
      c.save();
      c.scale(scale, scale);
      const { fw, fh, fx, fy, bx, by } = L;
      const grow = 0.8 + 0.2 * smooth(t / 52); // 물이 쌓이며 덩어리가 자람
      const ci = crystalAt(t);
      const acc = accAt(t);

      // 바닥의 반사·그림자 (블루 → 라벤더 → 핑크로 짙어짐)
      blob(c, bx, by + fh * 0.03, fw * 0.5 * grow, fh * 0.09, '170,176,226', 0.16 + 0.12 * ci);
      blob(c, bx + fw * 0.22, by + fh * 0.03, fw * 0.24 * grow, fh * 0.06, '238,170,180', 0.14 * acc);

      if (form) {
        // ---- 형태 레이어 (오프스크린, 형태 좌표) ----
        const ow = off.width;
        const oh = off.height;
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.clearRect(0, 0, ow, oh);

        // CONTACT: 접촉점에서 맑은 물이 퍼져 나감
        const rw = outCubic((t - 1.1) / 7.5);
        const cxw = lerp(0.47, 0.5, rw) * ow;
        const cyw = lerp(0.2, 0.62, rw) * oh;
        if (rw > 0) {
          octx.globalCompositeOperation = 'source-over';
          octx.drawImage(water, 0, 0, ow, oh);
          octx.globalCompositeOperation = 'destination-in';
          octx.save();
          octx.translate(cxw, cyw);
          octx.scale(1, (0.85 * oh) / (0.66 * ow));
          const R = 0.66 * ow * Math.max(0.02, rw);
          const g = octx.createRadialGradient(0, 0, 0, 0, 0, R);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(0.72, 'rgba(0,0,0,0.9)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          octx.fillStyle = g;
          octx.fillRect(-R, -R, R * 2, R * 2);
          octx.restore();
          // 결정이 된 자리에서는 물이 얼음으로 바뀌므로 물 레이어를 비운다
          if (ci > 0 && ice) {
            ice.update(ci);
            octx.globalCompositeOperation = 'destination-out';
            octx.globalAlpha = 0.9;
            octx.drawImage(ice.mask, 0, 0, ow, oh);
            octx.globalAlpha = 1;
          } else if (ci > 0) {
            octx.globalCompositeOperation = 'destination-out';
            octx.save();
            octx.translate(0.3 * ow, 0.62 * oh);
            octx.scale(1, 0.9);
            const Ri = 1.08 * ow * ci;
            const gi = octx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, Ri));
            gi.addColorStop(0, 'rgba(0,0,0,0.9)');
            gi.addColorStop(0.7, 'rgba(0,0,0,0.75)');
            gi.addColorStop(1, 'rgba(0,0,0,0)');
            octx.fillStyle = gi;
            octx.fillRect(-Ri, -Ri, Ri * 2, Ri * 2);
            octx.restore();
          }
        }
        // CRYSTALLIZE: 왼쪽 아래에서부터 결정 전선이 번지며 색과 질감이 나타남
        if (ci > 0) {
          fctx.setTransform(1, 0, 0, 1, 0, 0);
          fctx.globalCompositeOperation = 'source-over';
          fctx.clearRect(0, 0, ow, oh);
          fctx.drawImage(form, 0, 0, ow, oh);
          fctx.globalCompositeOperation = 'destination-in';
          if (ice) {
            ice.update(ci);
            fctx.drawImage(ice.mask, 0, 0, ow, oh);
          }
          if (!ice) {
            fctx.save();
            fctx.translate(0.3 * ow, 0.62 * oh);
            fctx.scale(1, 0.9);
            const Ri = 1.08 * ow * ci;
            const gi = fctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, Ri));
            gi.addColorStop(0, 'rgba(0,0,0,1)');
            gi.addColorStop(0.78, 'rgba(0,0,0,0.92)');
            gi.addColorStop(1, 'rgba(0,0,0,0)');
            fctx.fillStyle = gi;
            fctx.fillRect(-Ri, -Ri, Ri * 2, Ri * 2);
            fctx.restore();
          }
          octx.globalCompositeOperation = 'source-over';
          octx.drawImage(fro, 0, 0);
          // ACCUMULATE: 결정 층이 더해지며 밀도와 밝기가 올라감
          if (acc > 0) {
            octx.globalCompositeOperation = 'screen';
            octx.globalAlpha = 0.22 * acc;
            octx.drawImage(fro, 0, 0);
            octx.globalAlpha = 1;
          }
          // 살얼음의 서리 질감(결정 경계·미세한 결)과 지금 얼고 있는 하얀 전선
          if (ice) {
            if (icec.dataset.ver !== `${ice.ver}:${ow}`) {
              icec.dataset.ver = `${ice.ver}:${ow}`;
              ictx.setTransform(1, 0, 0, 1, 0, 0);
              ictx.globalCompositeOperation = 'source-over';
              ictx.clearRect(0, 0, ow, oh);
              ictx.drawImage(ice.tex, 0, 0, ow, oh);
              ictx.globalCompositeOperation = 'destination-in';
              ictx.drawImage(ice.mask, 0, 0, ow, oh);
            }
            octx.globalCompositeOperation = 'source-over';
            octx.globalAlpha = 0.12 + 0.2 * acc;
            octx.drawImage(icec, 0, 0);
            octx.globalCompositeOperation = 'lighter';
            octx.globalAlpha = 0.28;
            octx.drawImage(ice.band, 0, 0, ow, oh);
            octx.globalAlpha = 1;
            octx.globalCompositeOperation = 'source-over';
          }
        }
        // 결정선 (형태 안쪽으로만)
        fctx.setTransform(1, 0, 0, 1, 0, 0);
        fctx.globalCompositeOperation = 'source-over';
        fctx.clearRect(0, 0, ow, oh);
        fctx.strokeStyle = 'rgb(250,251,255)';
        fctx.lineCap = 'round';
        fctx.save();
        fctx.scale(dprOf(ow, fw), dprOf(ow, fw));
        drawLines(fctx, formFrost, t, fw, fw, 0, 0);
        fctx.restore();
        fctx.globalCompositeOperation = 'destination-in';
        fctx.drawImage(form, 0, 0, ow, oh);
        octx.globalCompositeOperation = 'source-over';
        octx.drawImage(fro, 0, 0);

        // 오프스크린 → 장면 (바닥 중심 기준으로 자람)
        const gw = fw * grow;
        const gh = fh * grow;
        c.drawImage(off, bx - gw / 2, by - gh, gw, gh);
        drawSparkles(c, ice, ci, acc, t, bx - gw / 2, by - gh, gw, gh);
      }

      // ---- 물줄기 ----
      if (stream && !sim.formOnly) {
        const len = outCubic(t / 1.3);
        const sAlpha = 1 - 0.65 * smooth((t - 40) / 18);
        const gw = fw * grow;
        const gh = fh * grow;
        // 형태 이미지에 이미 그려진 물기둥(윗부분)에 정확히 이어 붙인다: 중심 x 0.4716, 폭 0.0276, 윗끝 y 0.065
        const gx = bx - gw / 2;
        const gy = by - gh;
        const tipX = gx + gw * 0.4716;
        const tipY = gy + gh * 0.078;
        const topY = -L.ext - H * 0.02;
        const sh = tipY - topY;
        const wb = gw * 0.0285;
        const sx = 0;
        const sy = topY;
        const sw = 0;
        if (len > 0) {
          if (S) drawStream(c, S, { sx, sy, sw, sh, tipX, wb }, t, len, sAlpha, reduced);
          else {
            c.globalAlpha = sAlpha;
            const fsw = sh * (132 / 372);
            c.drawImage(stream, 0, 0, 132, 372 * len, tipX - fsw * 0.17, sy, fsw, sh * len);
            c.globalAlpha = 1;
          }
        }
        // 착수 지점: 물결 링, 왕관, 포물선을 그리는 물방울
        // 물이 실제로 닿는 표면 높이 (형태의 윗면)
        const hitY = gy + gh * 0.19;
        if (t > 1.15 && !reduced) drawSplash(c, gx + gw * 0.466, hitY, fw, fh, t, sAlpha * smooth((t - 1.15) / 0.35), crystalAt(t));
      }

      // ---- 사용자가 떨어뜨린 물방울: 낙하 → 접촉 → 결정 ----
      c.strokeStyle = 'rgb(252,252,255)';
      c.lineCap = 'round';
      for (const d of sim.drops) {
        const age = t - d.tb;
        if (age < 0) continue;
        const x = d.u * W;
        const land = d.land(L, grow);
        const fallT = 0.75;
        if (age < fallT) {
          const p = (age / fallT) ** 2;
          const y = lerp(-H * 0.02, land, p);
          c.fillStyle = 'rgba(240,244,255,0.85)';
          c.strokeStyle = 'rgba(140,156,206,0.6)';
          c.lineWidth = 0.8;
          c.beginPath();
          c.ellipse(x, y, 2.6, 6.5, 0, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.strokeStyle = 'rgb(252,252,255)';
        } else {
          const a2 = age - fallT;
          const wet = outCubic(a2 / 1.6);
          const frozen = smooth((a2 - 1.2) / 5);
          // 접촉: 얇게 퍼지는 물막 → 결정이 되며 하얗게
          blob(c, x, land, fw * 0.05 * wet, fh * 0.03 * wet, '150,170,230', 0.32 * (1 - frozen * 0.6));
          blob(c, x, land, fw * 0.035 * wet, fh * 0.02 * wet, '250,250,255', 0.45 * frozen);
          if (a2 < 1.4) {
            c.globalAlpha = 0.5 * (1 - a2 / 1.4);
            c.lineWidth = 0.8;
            c.beginPath();
            c.ellipse(x, land, fw * 0.06 * outCubic(a2 / 1.4), fh * 0.025 * outCubic(a2 / 1.4), 0, 0, Math.PI * 2);
            c.stroke();
            c.globalAlpha = 1;
          }
          drawLines(c, d.frost, (a2 - 1.0) * 1.4, fw, fw, x, land, 1, d.onForm ? 0.85 : 0.6);
        }
      }
      c.restore();
    };

    const dprOf = (ow, fw) => ow / fw;

    api.current.render = render;
    api.current.capture = () => {
      // 포착: 현재 장면을 배경 위에 합성해 작은 이미지로 저장
      const tw = 360;
      const th = Math.round(tw * (H / W));
      const cc = document.createElement('canvas');
      cc.width = tw;
      cc.height = th;
      const x = cc.getContext('2d');
      const g = x.createRadialGradient(tw * 0.5, th * 0.2, 0, tw * 0.5, th * 0.4, tw * 0.7);
      g.addColorStop(0, '#f2ecee');
      g.addColorStop(1, '#e3dbdf');
      x.fillStyle = g;
      x.fillRect(0, 0, tw, th);
      x.drawImage(canvas, 0, L.ext * dpr, W * dpr, H * dpr, 0, 0, tw, th);
      let url = null;
      try {
        url = cc.toDataURL('image/jpeg', 0.86);
      } catch (e) {
        url = null;
      }
      // 흔적 데이터: 형태 영역만 투명 배경으로 잘라낸 렌더 + 상태 값 (YOUR IMPRINT에서 사용)
      const t = sim.t;
      const grow = 0.8 + 0.2 * smooth(t / 52);
      const gw = L.fw * grow;
      const gh = L.fh * grow;
      const gx = L.bx - gw / 2;
      const gy = L.by - gh;
      const ch = gh * 1.06;
      const fwpx = 720;
      const fhpx = Math.round(fwpx * (ch / gw));
      // 물줄기 없이 형태와 결정만 다시 그려서 잘라낸다
      const full = document.createElement('canvas');
      full.width = canvas.width;
      full.height = canvas.height;
      sim.formOnly = true;
      render(t, full.getContext('2d'), W, H, dpr);
      sim.formOnly = false;
      const fc = document.createElement('canvas');
      fc.width = fwpx;
      fc.height = fhpx;
      fc.getContext('2d').drawImage(full, gx * dpr, gy * dpr, gw * dpr, ch * dpr, 0, 0, fwpx, fhpx);
      let form = null;
      try {
        form = fc.toDataURL('image/webp', 0.88);
        if (form.indexOf('image/webp') < 0) form = fc.toDataURL('image/png');
      } catch (e) {
        form = null;
      }
      const ci = crystalAt(t);
      const acc = accAt(t);
      const drops = sim.drops
        .filter((d) => d.tb <= t)
        .map((d) => ({
          x: (d.u * W - gx) / gw,
          y: (d.land(L, grow) - gy) / gw,
          age: t - d.tb,
          seed: d.seed,
          onForm: d.onForm
        }));
      return {
        url,
        trace: {
          experiment: 'nucleation',
          t,
          phase: PHASES[phaseAt(t)].id,
          ci,
          acc,
          colors: DOTS.map((d) => ({
            id: d.id,
            color: d.color,
            v: d.id === 'coral' ? Math.max(clamp01((ci - d.from) / d.span), acc) : clamp01((ci - d.from) / d.span)
          })),
          drops,
          form,
          aspect: ch / gw
        }
      };
    };
    api.current.addDrop = (clientX, clientY) => {
      const r = scene.getBoundingClientRect();
      const u = (clientX - r.left) / r.width;
      if (u < 0.02 || u > 0.98 || !L) return false;
      if (sim.drops.length >= 14) sim.drops.shift();
      const seed = Math.random();
      const relU = (u * W - L.fx) / L.fw;
      const onForm = !!alphaCols && relU > 0.04 && relU < 0.96;
      const drop = {
        u,
        tb: sim.t,
        onForm,
        seed,
        frost: buildDropFrost(seed),
        land: (lay, grow) => {
          if (onForm) {
            const col = alphaCols[Math.min(alphaCols.length - 1, Math.max(0, Math.round(relU * alphaCols.length)))];
            const gh = lay.fh * grow;
            // 축척 보정: 형태는 바닥 중심 기준으로 grow 배율
            return lay.by - gh + col * gh + gh * 0.02;
          }
          return lay.floor;
        }
      };
      sim.drops.push(drop);
      sim.dirty = true;
      return true;
    };

    let last = performance.now();
    let raf = 0;
    let uiTick = 0;
    const frame = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (sim.covered) {
        raf = requestAnimationFrame(frame);
        return;
      }
      if (sim.playing) {
        sim.t = Math.min(T_TOTAL, sim.t + dt);
        sim.dirty = true;
        if (sim.t >= T_TOTAL) {
          sim.playing = false;
          setPlaying(false);
        }
        uiTick += dt;
        if (uiTick > 0.1) {
          uiTick = 0;
          setTime(sim.t);
        }
      }
      if (sim.dirty && sim.ready && L) {
        sim.dirty = false;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.translate(0, L.ext * dpr);
        render(sim.t, ctx, W, H, dpr);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [reduced, sim]);

  // ---------- 조작 ----------
  const seek = (t) => {
    sim.t = Math.min(T_TOTAL, Math.max(0, t));
    sim.dirty = true;
    setTime(sim.t);
  };
  const toggle = () => {
    if (!sim.playing && sim.t >= T_TOTAL) seek(0);
    sim.playing = !sim.playing;
    setPlaying(sim.playing);
  };
  const capture = () => {
    const res = api.current.capture ? api.current.capture() : null;
    setFlash((f) => f + 1);
    setCaptures((list) =>
      [{ t: sim.t, phase: PHASES[phaseAt(sim.t)].name, url: res && res.url, trace: res && res.trace, key: `${Date.now()}` }, ...list].slice(0, 3)
    );
  };
  // 포착한 순간은 세션 동안 유지 (새로고침·재진입 후에도 YOUR IMPRINT로 이어질 수 있게)
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(captures));
    } catch (e) {
      /* 저장 공간이 없으면 메모리에만 둔다 */
    }
  }, [captures]);
  // YOUR IMPRINT가 위에 열려 있는 동안 실험은 멈춘 상태로 보존
  useEffect(() => {
    sim.covered = covered;
    if (covered) {
      sim.playing = false;
      setPlaying(false);
    } else sim.dirty = true;
  }, [covered, sim]);
  const traces = pickTraces(captures.filter((c) => c.trace));
  const makeImprint = () => {
    if (traces.length < 2 || !onImprint) return;
    sim.playing = false;
    setPlaying(false);
    onImprint(traces.map((c) => ({ ...c.trace, thumb: c.url })));
  };
  const back = () => {
    if (leaving) return;
    setLeaving(true);
    sim.playing = false;
    setTimeout(onBack, reduced ? 250 : 720);
  };

  // 타임라인 드래그
  const onTrackDown = (e) => {
    const el = trackRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const at = (ev) => {
      const r = el.getBoundingClientRect();
      seek(((ev.clientX - r.left) / r.width) * T_TOTAL);
    };
    at(e);
    const move = (ev) => at(ev);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (covered) return;
      if (e.key === 'Escape') back();
      else if (e.code === 'Space' && !(e.target.closest && e.target.closest('button'))) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onSceneDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest && e.target.closest('a,button,[data-ui]')) return;
    api.current.addDrop && api.current.addDrop(e.clientX, e.clientY);
  };

  const pi = phaseAt(time);
  const ci = crystalAt(time);
  const acc = accAt(time);
  const prog = time / T_TOTAL;

  const cls = ['nuc', entered ? 'is-entered' : '', leaving ? 'is-leaving' : '', reduced ? 'is-reduced' : ''].filter(Boolean).join(' ');

  return (
    <section className={cls} ref={rootRef} aria-label="01 Nucleation experiment" onPointerDown={onSceneDown}>
      <div className="nuc__stage">
        <div className="nuc__scene" ref={sceneRef}>
          <canvas ref={canvasRef} aria-hidden="true" />
          <div className="nuc__flash" key={flash} aria-hidden="true" />
        </div>

        <header className="nuc__nav nuc__in" style={{ '--d': '500ms' }} data-ui>
          <nav className="nuc__side" aria-label="주 메뉴">
            <a href="#about">About</a>
            <span aria-hidden="true">/</span>
            <a
              href="#materials"
              onClick={(e) => {
                e.preventDefault();
                back();
              }}
            >
              Archive
            </a>
          </nav>
          <span className="nuc__logo">LAYER/PLY</span>
          <div className="nuc__side">
            <span>Material Study</span>
            <span aria-hidden="true">/</span>
            <span>EN</span>
          </div>
        </header>

        <aside className="nuc__phases nuc__in" style={{ '--d': '620ms' }} data-ui>
          <p className="nuc__kicker">01 — Experiment</p>
          <svg className="nuc__arc" viewBox="0 0 160 900" preserveAspectRatio="none" aria-hidden="true">
            <path d="M134 189 Q 40 355 134 522" fill="none" />
          </svg>
          <ol>
            {PHASES.map((p, i) => (
              <li key={p.id} className={`nuc__phase nuc__phase--${p.id}${i === pi ? ' is-current' : ''}${i < pi ? ' is-done' : ''}`}>
                <button type="button" onClick={() => seek(p.start + (i ? 0.01 : 0))} aria-label={`${p.no} ${p.label} 단계로 이동`}>
                  <span
                    className={`nuc__thumb${p.water ? ' is-water' : ''}`}
                    style={{ backgroundImage: `url(${BASE}nucleation/form.webp)`, backgroundPosition: p.thumb, backgroundSize: p.zoom }}
                  />
                  <span className="nuc__pno">{p.no}</span>
                  <span className="nuc__pname">{p.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>

        <div className="nuc__readout nuc__in" style={{ '--d': '700ms' }} data-ui>
          <p className="nuc__label">Elapsed time</p>
          <p className="nuc__time" aria-live="off">
            {fmt(time)}
          </p>
          <p className="nuc__label nuc__label--gap">Current phase</p>
          <p className="nuc__phasename">{PHASES[pi].name}</p>
          <div className="nuc__dots" aria-label="결정화된 색 영역">
            {DOTS.map((d) => {
              const v = d.id === 'coral' ? Math.max(clamp01((ci - d.from) / d.span), acc) : clamp01((ci - d.from) / d.span);
              return (
                <span
                  key={d.id}
                  className="nuc__dot"
                  style={{ background: d.color, opacity: (0.32 + 0.68 * v).toFixed(3), transform: `scale(${(0.86 + 0.14 * v).toFixed(3)})` }}
                />
              );
            })}
          </div>

          {captures.length > 0 && (
            <div className="nuc__captures">
              <p className="nuc__label">Captured moments</p>
              <ul>
                {captures.map((c) => (
                  <li key={c.key}>
                    <button
                      type="button"
                      onClick={() => {
                        sim.playing = false;
                        setPlaying(false);
                        seek(c.t);
                      }}
                      aria-label={`${fmt(c.t)} ${c.phase} 순간으로 이동`}
                    >
                      {c.url ? <img src={c.url} alt="" /> : <span className="nuc__noimg" />}
                      <span className="nuc__ctime">{fmt(c.t)}</span>
                      <span className="nuc__cphase">{c.phase}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="nuc__copy nuc__in" style={{ '--d': '760ms' }}>
          <h1>
            Observe
            <br />
            the change.
          </h1>
          <p>Time becomes a material.</p>
        </div>

        <div className="nuc__controls nuc__in" style={{ '--d': '820ms' }} data-ui>
          <button type="button" className="nuc__play" onClick={toggle} aria-label={playing ? '일시정지' : '재생'}>
            {playing ? (
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7 5v10M13 5v10" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7.5 5.2 15 10l-7.5 4.8z" className="fill" />
              </svg>
            )}
          </button>
          <div
            className="nuc__track"
            ref={trackRef}
            onPointerDown={onTrackDown}
            role="slider"
            tabIndex={0}
            aria-label="실험 시간"
            aria-valuemin={0}
            aria-valuemax={T_TOTAL}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${fmt(time)} ${PHASES[pi].name}`}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seek(sim.t + 2);
              if (e.key === 'ArrowLeft') seek(sim.t - 2);
            }}
          >
            <span className="nuc__rail" />
            {PHASES.slice(1).map((p) => (
              <span key={p.id} className="nuc__tick" style={{ left: `${(p.start / T_TOTAL) * 100}%` }} />
            ))}
            {captures.map((c) => (
              <span key={c.key} className="nuc__mark" style={{ left: `${(c.t / T_TOTAL) * 100}%` }} />
            ))}
            <span className="nuc__fill" style={{ transform: `scaleX(${prog.toFixed(4)})` }} />
            <span className="nuc__knob" style={{ left: `${(prog * 100).toFixed(3)}%` }} />
          </div>
        </div>

        <button type="button" className="nuc__capture nuc__in" style={{ '--d': '880ms' }} onClick={capture} data-ui>
          Capture moment <span aria-hidden="true">↗</span>
        </button>

        {traces.length >= 2 && (
          <button type="button" className="nuc__imprint" onClick={makeImprint} data-ui>
            Make your imprint <span aria-hidden="true">↗</span>
          </button>
        )}

        <footer className="nuc__foot nuc__in" style={{ '--d': '900ms' }}>
          <p>The Shape of Time — Interactive Material Study</p>
          <p>01 / 04</p>
        </footer>
      </div>
    </section>
  );
}

export { PHASES, DOTS, T_TOTAL, fmt, rng, dendrite, buildFormFrost, buildDropFrost, drawLines, crystalAt, accAt, smooth, clamp01 };
