import { useEffect, useRef, useState } from 'react';
import { OBJECTS } from './objects.js';
import { createTimeField } from './timeField.js';
import Archive from './Archive.jsx';
import Nucleation from './Nucleation.jsx';
import Imprint from './Imprint.jsx';

const BASE = import.meta.env.BASE_URL;
const TAU = Math.PI * 2;

// ---------- 타이밍 (초) ----------
const INTRO_END = 2.8; // 진입 종료 → 원본 구도로 정착
const TRANS_DUR = 1.2; // Explore 전환 (블랙까지). 이어서 아카이브 오브제·텍스트가 등장 → 전체 약 2초
const RETURN_DUR = 1.3; // 아카이브 → 메인 복귀
const FOCUS_ID = 'ice-crystal'; // 전환 시 카메라가 들어가는 중앙 오브제

// ---------- 이징 ----------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const outCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const inOutCubic = (x) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const inOutSine = (x) => -(Math.cos(Math.PI * clamp01(x)) - 1) / 2;
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

// 비정수비 두 주기 + 더 느린 진폭 호흡 → 반복이 루프로 읽히지 않게
function drift(t, m, k) {
  const ph = m.phase + k * 1.37;
  const a = 0.62 * Math.sin((TAU * t) / (m.p1 * (1 + k * 0.071)) + ph);
  const b = 0.38 * Math.sin((TAU * t) / (m.p2 * (1 - k * 0.043)) + ph * 1.7);
  const breath = 0.78 + 0.22 * Math.sin((TAU * t) / 41 + ph * 0.5);
  return (a + b) * breath;
}

function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

// 앰비언트 조명 (블루 / 라벤더 / 핑크) — 위치는 화면 %, 아주 느리게 농도와 위치가 변한다
const AMBIENT = [
  { id: 'blue', x: 22, y: 66, p1: 17.3, p2: 29.1, ph: 0.3, base: 0.42, amp: 0.2 },
  { id: 'lav', x: 50, y: 40, p1: 21.7, p2: 33.4, ph: 2.2, base: 0.3, amp: 0.16 },
  { id: 'pink', x: 82, y: 46, p1: 19.1, p2: 26.8, ph: 4.1, base: 0.36, amp: 0.18 }
];

export default function App() {
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const coarse = useMedia('(hover: none), (pointer: coarse)');

  const [phase, setPhase] = useState('loading'); // loading → intro → idle ⇄ transition → archive → returning → idle
  const phaseRef = useRef('loading');
  const [exp, setExp] = useState(null); // 열려 있는 실험 페이지 (현재는 nucleation 만 구현)
  const [backTick, setBackTick] = useState(0);
  const [imprint, setImprint] = useState(null); // YOUR IMPRINT: NUCLEATION에서 포착한 두 순간
  const go = (p) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const R = useRef({
    stage: null,
    objs: [],
    layers: [],
    mats: [],
    mains: [],
    sils: [],
    sheens: [],
    tints: [],
    ghosts: [],
    ambient: [],
    lines: [],
    sub: null,
    hero: null,
    chrome: [],
    veil: null,
    glow: null,
    wash: null,
    abyss: null,
    night: null,
    reveal: null,
    press: null,
    frost: null
  }).current;
  const ctl = useRef({ startTransition: null, startReturn: null });

  // 이미지가 모두 준비된 뒤에 진입 연출 시작 (빛이 '로딩 중인 이미지'를 비추지 않도록)
  useEffect(() => {
    let alive = true;
    const imgs = OBJECTS.map((o) => {
      const im = new Image();
      im.src = BASE + o.src;
      return im.decode().catch(() => {});
    });
    const fonts = document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    Promise.all([...imgs, fonts]).then(() => alive && go('intro'));
    return () => {
      alive = false;
    };
  }, []);

  // ---------- 메인 루프 ----------
  useEffect(() => {
    const mobile = coarse;
    const k = {
      float: reduced ? 0 : mobile ? 0.55 : 1,
      spread: mobile ? 0.045 : 0.07,
      introZoom: mobile ? 0.05 : 0.085,
      transZoom: mobile ? 3.6 : 5.2
    };
    const useParallax = !mobile && !reduced;
    const useGhost = !mobile && !reduced;

    const field = createTimeField(R.reveal, R.press, R.frost, {
      reduced,
      mobile,
      hoverReveal: !mobile
    });

    const s = {
      par: { x: 0, y: 0, tx: 0, ty: 0, gx: 0, gy: 0, inside: false },
      speed: 0,
      ghostA: 0,
      last: null,
      introStart: 0,
      transStart: 0,
      returnStart: 0,
      geo: [],
      sw: 0,
      sh: 0,
      focus: { sx: 0.5, sy: 0.5, x: 0, y: 0 },
      press: OBJECTS.map(() => 1),
      rise: OBJECTS.map(() => 0),
      op: OBJECTS.map(() => 0)
    };

    // 스테이지 / 오브제 기하 정보 (변형이 없는 레이아웃 값으로 계산)
    const measure = () => {
      const st = R.stage;
      if (!st) return;
      s.sw = st.offsetWidth;
      s.sh = st.offsetHeight;
      const stLeft = (window.innerWidth - s.sw) / 2;
      const stTop = st.offsetTop - s.sh / 2;
      s.geo = R.objs.map((el) => {
        if (!el) return { cx: 0, cy: 0, sx: 0, sy: 0 };
        const cx = el.offsetLeft + el.offsetWidth / 2;
        const cy = el.offsetTop + el.offsetHeight / 2;
        return { cx, cy, sx: stLeft + cx, sy: stTop + cy };
      });
      const fi = OBJECTS.findIndex((o) => o.id === FOCUS_ID);
      const g = s.geo[fi];
      if (g) s.focus = { ox: g.cx / s.sw, oy: g.cy / s.sh, x: g.sx, y: g.sy };
    };
    measure();

    const t0 = Math.random() * 400; // 세션마다 다른 시작점
    let lastNow = performance.now();
    let raf = 0;

    // ---------- 입력 ----------
    const onMove = (e) => {
      const ph = phaseRef.current;
      if (e.pointerType === 'mouse') {
        const now = performance.now();
        if (s.last) {
          const dt = Math.max(8, now - s.last.t);
          const v = (Math.hypot(e.clientX - s.last.x, e.clientY - s.last.y) / dt) * 1000;
          s.speed = Math.max(s.speed, v);
        }
        s.last = { x: e.clientX, y: e.clientY, t: now };
        s.par.inside = true;
        s.par.tx = (e.clientX / window.innerWidth) * 2 - 1;
        s.par.ty = (e.clientY / window.innerHeight) * 2 - 1;
      }
      if (ph === 'idle') field.move(e);
    };
    const onLeave = () => {
      s.par.inside = false;
      s.par.tx = 0;
      s.par.ty = 0;
      s.last = null;
      field.leave();
    };
    const onOut = (e) => {
      if (!e.relatedTarget) onLeave();
    };
    const onDown = (e) => {
      if (phaseRef.current !== 'idle') return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target.closest && e.target.closest('a,button')) return;
      field.down(e);
    };
    const onUp = (e) => field.up(e);
    const onResize = () => {
      measure();
      field.resize();
    };
    const noMenu = (e) => e.preventDefault();
    const onKey = (e) => {
      /* 아카이브의 Esc 는 Archive 컴포넌트가 처리 */
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    document.addEventListener('pointerout', onOut);
    document.documentElement.addEventListener('mouseleave', onLeave);
    window.addEventListener('blur', onLeave);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    if (mobile) window.addEventListener('contextmenu', noMenu);

    // ---------- 전환 제어 (중복 클릭 방지: idle 일 때만 시작) ----------
    ctl.current.startTransition = () => {
      if (phaseRef.current !== 'idle') return;
      measure();
      field.setEnabled(false);
      field.clear();
      s.transStart = performance.now();
      if (R.stage) R.stage.style.transformOrigin = `${(s.focus.ox * 100).toFixed(2)}% ${(s.focus.oy * 100).toFixed(2)}%`;
      if (R.wash) {
        R.wash.style.left = `${s.focus.x}px`;
        R.wash.style.top = `${s.focus.y}px`;
      }
      if (R.abyss) {
        R.abyss.style.left = `${s.focus.x}px`;
        R.abyss.style.top = `${s.focus.y}px`;
      }
      go('transition');
    };
    ctl.current.startReturn = () => {
      if (phaseRef.current !== 'archive') return;
      s.returnStart = performance.now();
      go('returning');
    };

    // ---------- 프레임 ----------
    const frame = (now) => {
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;
      const t = now / 1000 + t0;
      const ph = phaseRef.current;

      if (ph === 'intro' && !s.introStart) {
        s.introStart = now;
        measure();
      }
      const ti = s.introStart ? (now - s.introStart) / 1000 : 0;
      const introDur = reduced ? 1.1 : INTRO_END;

      // ===== 01. Cinematic Reveal =====
      let stageScale = 1;
      let stageX = 0;
      let stageY = 0;
      let spreadE = 1; // 1 = 원래 위치
      let floatAmp = 1;
      let chromeO = 1; // 타이틀·내비 투명도 (움직이지 않음, 투명도만)

      if (ph === 'loading' || ph === 'intro') {
        if (reduced) {
          const f = inOutSine(ti / 1.0);
          if (R.veil) R.veil.style.opacity = '0';
          if (R.glow) R.glow.style.opacity = '0';
          R.mains.forEach((el) => el && (el.style.opacity = f.toFixed(3)));
          s.op = s.op.map(() => 1);
          R.sils.forEach((el) => el && (el.style.opacity = '0'));
          R.lines.forEach((el) => el && (el.style.transform = 'none'));
          chromeO = f;
        } else {
          // 밝은 공간에서 오브제가 하나씩 조용히 떠오름 (흐림 → 선명, 살짝 아래에서 제자리로)
          // 0.2~2초: 오브제 순차 등장 / 0.9초~: 타이틀 / 1.6초~: 내비·푸터
          if (R.veil) R.veil.style.opacity = '0';
          if (R.glow) R.glow.style.opacity = '0';
          OBJECTS.forEach((o, i) => {
            const st = 0.05 + (o.reveal - 0.95) * 0.8;
            const p = inOutSine((ti - st) / 1.3);
            const leftSide = s.geo[i] ? s.geo[i].cx < s.sw * 0.5 : true;
            const pos = leftSide ? '100% 0%' : '0% 0%';
            const main = R.mains[i];
            if (main) {
              main.style.opacity = '1';
              main.style.webkitMaskPosition = pos;
              main.style.maskPosition = pos;
              main.style.filter = p < 1 ? `blur(${((1 - p) * 6).toFixed(2)}px)` : '';
            }
            if (R.sheens[i]) R.sheens[i].style.opacity = '0';
            if (R.sils[i]) R.sils[i].style.opacity = '0';
            s.rise[i] = (1 - outCubic((ti - st) / 1.6)) * 14;
            s.op[i] = p;
          });
          spreadE = 1;
          stageScale = 1 + 0.012 * (1 - outCubic(ti / 2.6));
          floatAmp = inOutSine((ti - 0.8) / 1.8);
          R.lines.forEach((el, i) => {
            if (!el) return;
            const lp = outCubic((ti - 0.9 - i * 0.15) / 1.1);
            el.style.transform = `translate3d(0, ${((1 - lp) * 108).toFixed(2)}%, 0)`;
          });
          if (R.sub) {
            const sp = outCubic((ti - 1.4) / 0.9);
            R.sub.style.opacity = sp.toFixed(3);
            R.sub.style.transform = `translate3d(0, ${((1 - sp) * 30).toFixed(1)}%, 0)`;
          }
          chromeO = inOutSine((ti - 1.5) / 1.0);
        }
        if (R.hero) R.hero.style.opacity = '1';
        R.chrome.forEach((el) => el && (el.style.opacity = chromeO.toFixed(3)));
        if (ph === 'intro' && ti >= introDur) {
          if (R.veil) R.veil.style.opacity = '0';
          if (R.glow) R.glow.style.opacity = '0';
          R.lines.forEach((el) => el && (el.style.transform = 'none'));
          if (R.sub) {
            R.sub.style.opacity = '1';
            R.sub.style.transform = 'none';
          }
          R.chrome.forEach((el) => el && (el.style.opacity = '1'));
          R.mains.forEach((el) => el && ((el.style.opacity = '1'), (el.style.filter = '')));
          s.rise = s.rise.map(() => 0);
          s.op = s.op.map(() => 1);
          measure();
          field.setEnabled(true);
          go('idle');
        }
      }

      // ===== 07. Immersive Transition / 복귀 =====
      let othersO = 1;
      if (ph === 'transition') {
        const dur = reduced ? 0.8 : mobile ? 1.1 : TRANS_DUR;
        const p = (now - s.transStart) / 1000 / dur;
        if (!reduced) {
          const z = inOutCubic(p / 0.86);
          stageScale = 1 + k.transZoom * z;
          stageX = (window.innerWidth / 2 - s.focus.x) * z;
          stageY = (window.innerHeight / 2 - s.focus.y) * z;
          othersO = 1 - inOutSine((p - 0.12) / 0.4);
        }
        chromeO = 1 - inOutSine(p / 0.24);
        if (R.wash) {
          R.wash.style.opacity = (inOutSine((p - 0.22) / 0.36) * 0.94).toFixed(3);
          R.wash.style.transform = `translate(-50%,-50%) scale(${(0.35 + 1.9 * outCubic((p - 0.18) / 0.5)).toFixed(3)})`;
        }
        if (R.abyss) {
          R.abyss.style.opacity = inOutSine((p - 0.5) / 0.3).toFixed(3);
          R.abyss.style.transform = `translate(-50%,-50%) scale(${(0.2 + 2.8 * inOutCubic((p - 0.5) / 0.42)).toFixed(3)})`;
        }
        if (R.night) R.night.style.opacity = inOutSine((p - 0.74) / 0.24).toFixed(3);
        R.chrome.forEach((el) => el && (el.style.opacity = chromeO.toFixed(3)));
        if (R.hero) R.hero.style.opacity = chromeO.toFixed(3);
        if (p >= 0.9) {
          try {
            history.replaceState(null, '', '#materials');
          } catch (err) {
            /* noop */
          }
          go('archive');
        }
      } else if (ph === 'archive') {
        stageScale = 1 + k.transZoom;
        othersO = 0;
        if (R.night) R.night.style.opacity = '1';
      } else if (ph === 'returning') {
        const p = (now - s.returnStart) / 1000 / RETURN_DUR;
        const e = inOutCubic(p);
        if (R.night) R.night.style.opacity = (1 - inOutSine(p / 0.6)).toFixed(3);
        if (R.abyss) R.abyss.style.opacity = '0';
        if (R.wash) R.wash.style.opacity = '0';
        stageScale = 1 + (reduced ? 0 : 0.06) * (1 - e);
        othersO = 1;
        chromeO = inOutSine((p - 0.35) / 0.65);
        R.chrome.forEach((el) => el && (el.style.opacity = chromeO.toFixed(3)));
        if (R.hero) R.hero.style.opacity = chromeO.toFixed(3);
        if (p >= 1) {
          if (R.stage) R.stage.style.transformOrigin = '';
          try {
            history.replaceState(null, '', location.pathname + location.search);
          } catch (err) {
            /* noop */
          }
          field.setEnabled(true);
          go('idle');
        }
      }

      if (R.stage) {
        R.stage.style.transform =
          `translate(-50%, -50%) translate3d(${stageX.toFixed(2)}px, ${stageY.toFixed(2)}px, 0) scale(${stageScale.toFixed(4)})`;
      }

      // ===== 03. Organic Parallax (+ 빠른 움직임의 잔상) =====
      const interactive = ph === 'idle';
      if (useParallax) {
        const inside = s.par.inside && interactive;
        const kk = ease(dt, inside ? 0.5 : 1.7);
        const tx = inside ? s.par.tx : 0;
        const ty = inside ? s.par.ty : 0;
        s.par.x += (tx - s.par.x) * kk;
        s.par.y += (ty - s.par.y) * kk;
        const kg = ease(dt, inside ? 1.0 : 1.9); // 잔상은 더 늦게 따라온다
        s.par.gx += (tx - s.par.gx) * kg;
        s.par.gy += (ty - s.par.gy) * kg;
      } else {
        s.par.x = s.par.y = s.par.gx = s.par.gy = 0;
      }
      s.speed *= Math.exp(-dt / 0.12);
      const ghostTarget = useGhost && interactive ? clamp01((s.speed - 1100) / 2600) * 0.2 : 0;
      s.ghostA += (ghostTarget - s.ghostA) * ease(dt, ghostTarget > s.ghostA ? 0.07 : 0.42);

      // ===== 05. 누름 → 주변 반투명 레이어 미세 확장 =====
      const pi = interactive ? field.pressInfo(now) : null;
      const unit = Math.max(0.6, Math.min(window.innerWidth, window.innerHeight * 1.78) / 1440);

      for (let i = 0; i < OBJECTS.length; i++) {
        const o = OBJECTS[i];
        const g = s.geo[i] || { cx: 0, cy: 0 };

        // 공간의 확장: 진입 시 중심 쪽으로 모여 있다가 원래 위치로 벌어짐
        const spread = (1 - spreadE) * k.spread;
        const sx = (s.sw / 2 - g.cx) * spread;
        const sy = (s.sh / 2 - g.cy) * spread * 0.6 + (s.rise ? s.rise[i] : 0);
        const px = s.par.x * o.depth;
        const py = s.par.y * o.depth;
        const layer = R.layers[i];
        if (layer) {
          layer.style.transform = `translate3d(${(px + sx).toFixed(2)}px, ${(py + sy).toFixed(2)}px, 0)`;
          const lo = Math.min(s.op[i], o.id !== FOCUS_ID ? othersO : 1);
          layer.style.opacity = lo < 1 ? lo.toFixed(3) : '';
        }

        // 02. Living Materials: 부유(5~12px) + 아주 미세한 회전
        const m = o.motion;
        let fx = 0;
        let fy = 0;
        let fr = 0;
        if (m && k.float > 0) {
          const a = k.float * floatAmp;
          fx = drift(t, m, 0) * m.x * a;
          fy = drift(t, m, 1) * m.y * a;
          fr = drift(t, m, 2) * m.rot * a;
        }
        let target = 1;
        if (pi && o.translucent && !reduced) {
          const d = Math.hypot(pi.x - g.sx, pi.y - g.sy);
          const reach = pi.r * 1.4 + 260 * unit;
          target = 1 + 0.022 * pi.s * Math.exp(-((d / reach) ** 2));
        }
        s.press[i] += (target - s.press[i]) * ease(dt, target > s.press[i] ? 0.6 : 1.8);
        const sc = s.press[i];
        const mat = R.mats[i];
        if (mat) {
          mat.style.transform = `translate3d(${fx.toFixed(2)}px, ${fy.toFixed(2)}px, 0) rotate(${fr.toFixed(3)}deg) scale(${sc.toFixed(4)})`;
        }

        const gh = R.ghosts[i];
        if (gh) {
          if (s.ghostA > 0.004) {
            const gx = s.par.gx * o.depth + sx + fx;
            const gy = s.par.gy * o.depth + sy + fy;
            gh.style.opacity = (s.ghostA * (0.5 + o.depth / 40)).toFixed(3);
            gh.style.transform = `translate3d(${gx.toFixed(2)}px, ${gy.toFixed(2)}px, 0) rotate(${fr.toFixed(3)}deg) scale(${sc.toFixed(4)})`;
          } else if (gh.style.opacity !== '0') {
            gh.style.opacity = '0';
          }
        }

        // 청사진 노출 / 살얼음 성장 — 색 농도의 느린 변화
        const tint = R.tints[i];
        if (tint && m) {
          if (o.tint === 'blueprint') {
            const v = reduced ? 0.35 : 0.5 + 0.5 * drift(t * 0.85, m, 5);
            tint.style.opacity = ((0.08 + v * 0.62) * floatAmp).toFixed(3);
          } else if (o.tint === 'frost') {
            const gq = reduced ? 0.4 : 0.5 + 0.5 * drift(t * 0.8, m, 6);
            tint.style.opacity = ((0.18 + gq * 0.42) * floatAmp).toFixed(3);
            const mp = `0% ${(22 + gq * 60).toFixed(2)}%`;
            tint.style.webkitMaskPosition = mp;
            tint.style.maskPosition = mp;
          }
        }
      }

      // 블루·라벤더·핑크 조명의 느린 농도 변화
      const ambOn = ph === 'loading' ? 0 : ph === 'intro' ? inOutSine((ti - 0.4) / 2.2) : othersO;
      AMBIENT.forEach((a, i) => {
        const el = R.ambient[i];
        if (!el) return;
        const mm = { p1: a.p1, p2: a.p2, phase: a.ph };
        const v = reduced ? 0 : drift(t, mm, 0);
        const dx = reduced ? 0 : drift(t, mm, 1) * 3;
        const dy = reduced ? 0 : drift(t, mm, 2) * 2.5;
        el.style.opacity = ((a.base + a.amp * v) * ambOn).toFixed(3);
        el.style.transform = `translate(-50%,-50%) translate3d(${dx.toFixed(2)}vw, ${dy.toFixed(2)}vh, 0)`;
      });

      field.frame(now, dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.removeEventListener('pointerout', onOut);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('contextmenu', noMenu);
      field.destroy();
    };
  }, [coarse, reduced]);

  const onExplore = (e) => {
    e.preventDefault();
    if (ctl.current.startTransition) ctl.current.startTransition();
  };

  const introDone = phase !== 'loading' && phase !== 'intro';
  const cls = ['site', `is-${phase}`, introDone ? 'is-settled' : '', reduced ? 'is-reduced' : '', coarse ? 'is-touch' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <main className={cls}>
      <div className="bg" aria-hidden="true" />
      <div className="veil" ref={(el) => (R.veil = el)} aria-hidden="true" />
      <div className="glow" ref={(el) => (R.glow = el)} aria-hidden="true" />

      <div className="stage" ref={(el) => (R.stage = el)} aria-hidden="true">
        {OBJECTS.map((o, i) => (
          <div
            key={o.id}
            className={`obj obj--${o.id}`}
            ref={(el) => (R.objs[i] = el)}
            style={{
              left: `${o.left}%`,
              bottom: `${o.bottom}%`,
              width: `${o.width}%`,
              zIndex: i + 1,
              '--ang': o.left + o.width / 2 < 50 ? '262deg' : '98deg'
            }}
          >
            <div className="obj__ghost" ref={(el) => (R.ghosts[i] = el)}>
              <img src={BASE + o.src} alt="" draggable="false" />
            </div>
            <div className="obj__layer" ref={(el) => (R.layers[i] = el)}>
              {o.shadow && (
                <span
                  className="obj__shadow"
                  style={{
                    width: `${o.shadow.w * 100}%`,
                    height: `${o.shadow.h * 100}%`,
                    left: `${(0.5 - o.shadow.w / 2 + o.shadow.x) * 100}%`,
                    opacity: o.shadow.o
                  }}
                />
              )}
              <div className="obj__mat" ref={(el) => (R.mats[i] = el)}>
                {!introDone && (
                  <img className="obj__img obj__img--sil" src={BASE + o.src} alt="" draggable="false" ref={(el) => (R.sils[i] = el)} />
                )}
                <img className="obj__img obj__img--main" src={BASE + o.src} alt="" draggable="false" ref={(el) => (R.mains[i] = el)} />
                {!introDone && (
                  <img className="obj__img obj__img--sheen" src={BASE + o.src} alt="" draggable="false" ref={(el) => (R.sheens[i] = el)} />
                )}
                {o.tint && (
                  <img
                    className={`obj__img obj__tint obj__tint--${o.tint}`}
                    src={BASE + o.src}
                    alt=""
                    draggable="false"
                    ref={(el) => (R.tints[i] = el)}
                  />
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {AMBIENT.map((a, i) => (
        <div
          key={a.id}
          className={`amb amb--${a.id}`}
          style={{ left: `${a.x}%`, top: `${a.y}%` }}
          ref={(el) => (R.ambient[i] = el)}
          aria-hidden="true"
        />
      ))}

      <canvas className="field field--reveal" ref={(el) => (R.reveal = el)} aria-hidden="true" />
      <canvas className="field field--frost" ref={(el) => (R.frost = el)} aria-hidden="true" />
      <canvas className="field field--press" ref={(el) => (R.press = el)} aria-hidden="true" />

      <header className="nav" ref={(el) => (R.chrome[0] = el)}>
        <nav className="nav__side nav__side--left" aria-label="주 메뉴">
          <a href="#about">About</a>
          <span aria-hidden="true">/</span>
          <a href="#archive">Archive</a>
        </nav>
        <a className="nav__logo" href="#top" aria-label="Layer/Ply 홈">
          Layer/Ply
        </a>
        <div className="nav__side nav__side--right">
          <span>Material Study</span>
          <span aria-hidden="true">/</span>
          <span>01</span>
        </div>
      </header>

      <section className="hero" aria-label="THE SHAPE OF TIME" ref={(el) => (R.hero = el)}>
        <h1 className="hero__title">
          <span className="hero__line">
            <span ref={(el) => (R.lines[0] = el)}>THE SHAPE</span>
          </span>
          <span className="hero__line">
            <span ref={(el) => (R.lines[1] = el)}>OF TIME.</span>
          </span>
        </h1>
        <p className="hero__sub" ref={(el) => (R.sub = el)}>
          Time is not lost. It takes shape.
        </p>
        <p className="sr-only">시간은 창작의 재료가 된다 — Time is a Material.</p>
      </section>

      <footer className="foot" ref={(el) => (R.chrome[1] = el)}>
        <p className="foot__left">An interactive material study</p>
        <a className="foot__cta" href="#materials" onClick={onExplore} aria-disabled={phase !== 'idle'}>
          Explore the materials <span aria-hidden="true">→</span>
        </a>
      </footer>

      <div className="wash" ref={(el) => (R.wash = el)} aria-hidden="true" />
      <div className="abyss" ref={(el) => (R.abyss = el)} aria-hidden="true" />
      <div className="night" ref={(el) => (R.night = el)} aria-hidden="true" />

      {phase === 'archive' && (
        <Archive
          reduced={reduced}
          coarse={coarse}
          onExit={() => ctl.current.startReturn && ctl.current.startReturn()}
          onOpen={(id) => setExp(id)}
          covered={exp === 'nucleation'}
          backTick={backTick}
        />
      )}
      {phase === 'archive' && exp === 'nucleation' && (
        <Nucleation
          reduced={reduced}
          coarse={coarse}
          onBack={() => {
            setExp(null);
            setImprint(null);
            setBackTick((n) => n + 1);
          }}
          covered={!!imprint}
          onImprint={(traces) => {
            history.replaceState(null, '', '#imprint');
            setImprint(traces);
          }}
        />
      )}
      {phase === 'archive' && exp === 'nucleation' && imprint && (
        <Imprint
          traces={imprint}
          reduced={reduced}
          coarse={coarse}
          onReturn={() => {
            history.replaceState(null, '', '#nucleation');
            setImprint(null);
          }}
        />
      )}
    </main>
  );
}
