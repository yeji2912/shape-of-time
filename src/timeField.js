// Time Reveal(정지 → 블루·라벤더가 깊어지고, 빛이 퍼지며, 살얼음 결정선이 자람)과
// Press and Accumulate(누름 → 푸른 농도 축적)를 캔버스 세 장에 그린다.
// 색 번짐은 경계 없는 다단 라디얼 그라데이션만 사용 (원형 테두리·파티클 없음).
import { growFrost, drawFrost } from './frost.js';

const REVEAL_DELAY = 1000; // 정지 후 반응 시작(ms)
const REVEAL_GROW = 3000; // 색 농도·범위가 증가하는 시간(ms)
const REVEAL_FADE = 2800; // 다시 움직이면 천천히 사라지는 시간(ms)
const PRESS_LINGER = 1600; // 놓은 뒤 흔적이 머무는 시간(ms)
const PRESS_FADE = 4200; // 이후 사라지는 시간(ms)
const MOVE_EPS = 4; // 이 이상 움직여야 '움직임'으로 판정(px)

const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

function blob(ctx, x, y, r, rgb, a) {
  if (a <= 0.002 || r <= 1) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  const c = (k) => `rgba(${rgb},${(a * k).toFixed(4)})`;
  g.addColorStop(0, c(1));
  g.addColorStop(0.18, c(0.93));
  g.addColorStop(0.38, c(0.72));
  g.addColorStop(0.58, c(0.42));
  g.addColorStop(0.76, c(0.17));
  g.addColorStop(0.9, c(0.05));
  g.addColorStop(1, c(0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function createTimeField(revealCanvas, pressCanvas, frostCanvas, opts) {
  const rc = revealCanvas.getContext('2d');
  const pc = pressCanvas.getContext('2d');
  const fc = frostCanvas.getContext('2d');
  let W = 0;
  let H = 0;
  let unit = 1;
  let dpr = 1;
  const soft = 0.5; // 번짐 레이어는 절반 해상도로 충분

  const st = {
    enabled: false,
    x: -9999,
    y: -9999,
    inside: false,
    lastMove: 0,
    active: null,
    fading: [],
    press: null,
    marks: []
  };

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [revealCanvas, pressCanvas]) {
      c.width = Math.ceil(W * soft);
      c.height = Math.ceil(H * soft);
    }
    frostCanvas.width = Math.ceil(W * dpr);
    frostCanvas.height = Math.ceil(H * dpr);
    unit = Math.max(0.6, Math.min(W, H * 1.78) / 1440);
  }
  resize();

  const revealStrength = (sp, now) => smooth((now - sp.born) / REVEAL_GROW);
  const pressStrength = (p, now) => 1 - Math.exp(-(now - p.born) / 2600);
  const pressRadius = (p, now) => (50 + 230 * (1 - Math.exp(-(now - p.born) / 3200))) * unit;

  function newSpot(x, y, now) {
    return {
      x,
      y,
      born: now,
      seed: Math.random() * 6.28,
      frost: growFrost(x, y, unit * (opts.mobile ? 0.75 : 1))
    };
  }

  function retire(now) {
    if (!st.active) return;
    const s = revealStrength(st.active, now);
    st.fading.push({ ...st.active, from: Math.max(s, 0.001), fadeAt: now, ageAtFade: now - st.active.born });
    st.active = null;
  }

  const api = {
    setEnabled(v) {
      st.enabled = v;
      if (!v) {
        retire(performance.now());
        st.press = null;
      }
    },
    resize,
    move(e) {
      if (e.pointerType !== 'mouse') return;
      const now = performance.now();
      st.inside = true;
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > MOVE_EPS) {
        st.x = e.clientX;
        st.y = e.clientY;
        st.lastMove = now;
        retire(now);
      }
    },
    leave() {
      st.inside = false;
      retire(performance.now());
      api.up();
    },
    down(e) {
      if (!st.enabled) return;
      const now = performance.now();
      st.press = { x: e.clientX, y: e.clientY, born: now, seed: Math.random() * 6.28 };
      // 터치 기기는 '머무름'이 없으므로 누르고 있는 동안 결정선이 자라도록 대체
      if (!opts.hoverReveal) {
        retire(now);
        st.active = newSpot(e.clientX, e.clientY, now);
      }
    },
    up() {
      if (!st.press) return;
      const now = performance.now();
      const p = st.press;
      st.marks.push({ ...p, s: pressStrength(p, now), r: pressRadius(p, now), releasedAt: now });
      st.press = null;
      if (!opts.hoverReveal) retire(now);
    },
    // 누름 위치와 현재 축적 정도 (주변 반투명 레이어의 미세 확장에 사용)
    pressInfo(now) {
      if (st.press) return { x: st.press.x, y: st.press.y, s: pressStrength(st.press, now), r: pressRadius(st.press, now) };
      return null;
    },
    frame(now) {
      const t = now / 1000;

      if (opts.hoverReveal && st.enabled && st.inside && !st.active && !st.press && now - st.lastMove > REVEAL_DELAY) {
        st.active = newSpot(st.x, st.y, now);
      }

      // ---------- Time Reveal: 색이 깊어지고 빛이 퍼짐 ----------
      rc.setTransform(soft, 0, 0, soft, 0, 0);
      rc.clearRect(0, 0, W, H);
      fc.setTransform(dpr, 0, 0, dpr, 0, 0);
      fc.clearRect(0, 0, W, H);
      fc.strokeStyle = 'rgb(246,248,255)';
      fc.lineCap = 'round';

      const drawReveal = (sp, s, ageMs) => {
        const age = ageMs / 1000;
        // 3초 이후에도 아주 천천히 넓어짐 → 기다린 시간이 결과를 바꾼다
        const late = opts.reduced ? 0 : Math.min(1, Math.max(0, age - 3) / 12);
        const base = (70 + 250 * s + 90 * late) * unit;
        const wob = opts.reduced ? 0 : 1;
        const a1 = sp.seed + age * 0.21;
        const a2 = sp.seed + 2.4 - age * 0.16;
        const off = base * 0.22 * s * wob;
        blob(rc, sp.x + Math.cos(a1) * off, sp.y + Math.sin(a1) * off * 0.8, base * 1.45, '186,170,232', 0.3 * s + 0.08 * late * s);
        blob(rc, sp.x + Math.cos(a2) * off * 0.7, sp.y + Math.sin(a2) * off * 0.7, base * 1.05, '108,138,224', 0.36 * s + 0.1 * late * s);
        // 부드러운 빛: 반투명 레이어가 안쪽에서 밝아지며 드러남
        blob(rc, sp.x - off * 0.3, sp.y - off * 0.4, base * 0.7, '244,242,255', 0.2 * s * s);
      };

      if (st.active) {
        const age = now - st.active.born;
        drawReveal(st.active, revealStrength(st.active, now), age);
        drawFrost(fc, st.active.frost, age, smooth(age / 600));
      }
      st.fading = st.fading.filter((sp) => {
        const k = 1 - smooth((now - sp.fadeAt) / REVEAL_FADE);
        if (k <= 0) return false;
        drawReveal(sp, sp.from * k, now - sp.born);
        drawFrost(fc, sp.frost, sp.ageAtFade, k * k);
        return true;
      });

      // ---------- Press and Accumulate ----------
      pc.setTransform(soft, 0, 0, soft, 0, 0);
      pc.clearRect(0, 0, W, H);
      const drawPress = (p, s, r) => {
        const sw = opts.reduced ? 0 : 1;
        const ox = Math.cos(p.seed + t * 0.3) * r * 0.04 * sw;
        const oy = Math.sin(p.seed + t * 0.27) * r * 0.04 * sw;
        blob(pc, p.x + ox, p.y + oy, r * 1.5, '146,162,226', 0.42 * s);
        blob(pc, p.x, p.y, r, '58,92,196', 0.6 * s);
        blob(pc, p.x - ox, p.y - oy, r * 0.55, '24,56,164', 0.55 * s * s);
      };
      if (st.press) drawPress(st.press, pressStrength(st.press, now), pressRadius(st.press, now));
      st.marks = st.marks.filter((m) => {
        const since = now - m.releasedAt;
        const k = since < PRESS_LINGER ? 1 : 1 - smooth((since - PRESS_LINGER) / PRESS_FADE);
        if (k <= 0) return false;
        drawPress(m, m.s * k, m.r * (1 + 0.18 * (1 - k)));
        return true;
      });
    },
    clear() {
      st.active = null;
      st.fading = [];
      st.press = null;
      st.marks = [];
    },
    destroy() {
      api.clear();
      for (const [c, x] of [[revealCanvas, rc], [pressCanvas, pc], [frostCanvas, fc]]) {
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, c.width, c.height);
      }
    }
  };
  return api;
}
