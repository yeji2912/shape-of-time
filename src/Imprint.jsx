import { useEffect, useRef, useState } from 'react';
import './imprint.css';
import { PHASES, fmt, rng, buildFormFrost, buildDropFrost, clamp01 } from './Nucleation.jsx';

// 02 — YOUR IMPRINT
// NUCLEATION에서 사용자가 포착한 두 순간(TRACE 01·02)을 겹치고 변형해 한 장의 청사진(cyanotype)으로 인화한다.
// 종이·안료·궤도 오브제는 studyclaude/청사진 소스에서 가져오고, 흰 결정 구조는 실제 포착 데이터로 매번 새로 만든다.

const BASE = import.meta.env.BASE_URL;
const AW = 1536; // 청사진 캔버스 (paper.webp / pigment.webp 와 같은 크기)
const AH = 1024;

// 궤도 오브제: 레퍼런스 배치(1672×941 기준 %), [left, top, width, height]
const ORBIT = [
  { id: 'contact_small', box: [30.483, 25.57, 4.609, 3.896] },
  { id: 'contact_clear', box: [40.449, 19.102, 5.271, 4.364] },
  { id: 'lavender_sheet', box: [49.063, 16.645, 9.275, 7.746] },
  { id: 'pink_blue_sheet', box: [57.624, 18.883, 15.775, 8.992] },
  { id: 'coral_sheet', box: [69.289, 31.119, 10.042, 18.329] },
  { id: 'small_pink_film', box: [69.499, 56.92, 8.265, 8.791] },
  { id: 'large_crystal_branch', box: [57.228, 69.444, 13.575, 14.906] },
  { id: 'clear_lower_sheet', box: [34.244, 74.649, 14.593, 10.207] },
  { id: 'blue_lower_sheet', box: [19.628, 61.991, 13.457, 14.115] },
  { id: 'small_crystal_branch', box: [21.649, 42.435, 3.623, 12.146] }
];

const phaseName = (id) => (PHASES.find((p) => p.id === id) || PHASES[0]).name;

const loadImg = (src) =>
  new Promise((res) => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

// 결정선 (인화용으로 굵고 또렷하게)
const IW = [3, 1.5, 0.9, 0.8];
function strokeSegs(ctx, segs, sx, ox, oy, age = Infinity, k = 1) {
  ctx.lineCap = 'round';
  let cur = -1;
  for (const s of segs) {
    if (s.t > age) continue;
    if (s.d !== cur) {
      cur = s.d;
      ctx.lineWidth = IW[cur] * k;
    }
    ctx.beginPath();
    ctx.moveTo(ox + s.x1 * sx, oy + s.y1 * sx);
    ctx.lineTo(ox + s.x2 * sx, oy + s.y2 * sx);
    ctx.stroke();
  }
}

// 깃털 모양(우상) 결정: 줄기에서 양쪽으로 번갈아 가지가 나고 끝으로 갈수록 짧아짐
function fern(rand, x, y, ang, len, depth, out) {
  const n = depth === 0 ? 46 : depth === 1 ? 14 : 6;
  const step = len / n;
  const bend = (rand() - 0.5) * (depth === 0 ? 0.014 : 0.06);
  let a = ang;
  for (let i = 0; i < n; i++) {
    a += bend + (rand() - 0.5) * (depth === 0 ? 0.06 : 0.16);
    const nx = x + Math.cos(a) * step;
    const ny = y + Math.sin(a) * step;
    out.push({ x1: x, y1: y, x2: nx, y2: ny, t: 0, d: depth });
    x = nx;
    y = ny;
    if (depth < 2 && i > 1 && i < n - 1 && rand() < (depth === 0 ? 0.92 : 0.7)) {
      const taper = Math.pow(1 - i / n, 0.7);
      const side = i % 2 ? 1 : -1;
      const bl = len * (depth === 0 ? 0.3 : 0.34) * taper * (0.6 + rand() * 0.6);
      if (bl > 0.006) fern(rand, x, y, a + side * (0.55 + rand() * 0.35), bl, depth + 1, out);
    }
  }
}

// 한 순간(trace)을 흰 구조로 바꾼다: 얼음 형태의 밝은 질감 + 그 순간까지 자란 결정선 + 큰 수지상 결정 + 물방울 결정
function traceStructure(trace, formImg, TW) {
  const aspect = trace.aspect || 0.46;
  const TH = TW * aspect;
  const c = canvas(TW, TH);
  const x = c.getContext('2d');

  // 1) 포착된 형태 렌더 → 밝은 부분만 남긴 흰 막 (얼음판의 질감)
  if (formImg) {
    const t = canvas(TW, TH);
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.drawImage(formImg, 0, 0, TW, TH);
    try {
      const img = tx.getImageData(0, 0, t.width, t.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
        const a = d[i + 3] / 255;
        const v = a * clamp01((l - 0.62) * 2.6);
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = 255 * v * (0.3 + 0.2 * trace.ci);
      }
      tx.putImageData(img, 0, 0);
      x.drawImage(t, 0, 0);
    } catch (e) {
      /* 이미지 데이터를 읽을 수 없으면 질감 없이 진행 */
    }
  }

  x.strokeStyle = '#fff';
  // 2) 실험에서 그 순간까지 자란 결정선 (형태 좌표 그대로)
  x.globalAlpha = 0.45;
  strokeSegs(x, buildFormFrost(), TW, 0, 0, trace.t, (TW / 900) * 0.7);

  // 3) 인화될 큰 결정: 결정화 진행도만큼 길고, 축적 단계면 두 번째 층이 겹친다
  const rand = rng(0.07 + (trace.t / 60) * 0.86);
  const main = [];
  const len = 0.36 + 0.44 * trace.ci;
  fern(rand, 0.1, 0.36, -0.4 + (rand() - 0.5) * 0.16, len, 0, main);
  if (trace.ci > 0.3) fern(rand, 0.38, 0.24, -1.15 + (rand() - 0.5) * 0.3, len * 0.42, 1, main);
  if (trace.acc > 0.05) fern(rand, 0.9, 0.32, -2.75 + (rand() - 0.5) * 0.3, 0.16 + 0.24 * trace.acc, 0, main);
  main.sort((p, q) => p.d - q.d);
  x.globalAlpha = 1;
  strokeSegs(x, main, TW, 0, 0, Infinity, (TW / 900) * (0.8 + 0.35 * trace.ci));

  // 4) 사용자가 떨어뜨린 물방울 → 작은 별 결정
  for (const d of trace.drops || []) {
    const age = (d.age - 1.75) * 1.4;
    if (age <= 0) continue;
    x.globalAlpha = 0.85;
    strokeSegs(x, buildDropFrost(d.seed), TW * 1.6, d.x * TW, d.y * TW, age, TW / 900);
    x.beginPath();
    x.fillStyle = 'rgba(255,255,255,0.7)';
    x.arc(d.x * TW, d.y * TW, TW * 0.006, 0, Math.PI * 2);
    x.fill();
  }
  x.globalAlpha = 1;
  return c;
}

// 두 흔적을 겹쳐 하나의 노광 마스크(흰 구조)를 만든다
function composeWhites(traces, structs) {
  const c = canvas(AW, AH);
  const x = c.getContext('2d');
  const [a, b] = traces;
  const gap = clamp01(Math.abs(b.t - a.t) / 60);
  const place = [
    { cx: 0.43, cy: 0.47, w: 0.8, rot: -0.16, flip: 1 },
    { cx: 0.58 + 0.05 * gap, cy: 0.57 + 0.04 * gap, w: 0.72, rot: 0.2 - 0.12 * gap, flip: -1 }
  ];
  const draw = (s, p, alpha, blur, dx = 0, dy = 0, drot = 0) => {
    const w = AW * p.w;
    const h = w * (s.height / s.width);
    x.save();
    x.translate(AW * p.cx + dx, AH * p.cy + dy);
    x.rotate(p.rot + drot);
    x.scale(p.flip, 1);
    x.globalAlpha = alpha;
    x.filter = blur ? `blur(${blur}px)` : 'none';
    x.drawImage(s, -w / 2, -h / 2, w, h);
    x.restore();
  };
  // 잔상: 첫 순간이 살짝 어긋난 자리에 흐리게 한 번 더
  draw(structs[0], place[0], 0.3, 4, AW * 0.024, AH * 0.022, 0.05);
  structs.forEach((s, i) => {
    draw(s, place[i], 0.55, 12); // 번짐 (빛이 종이에 스며든 자리)
    draw(s, place[i], 1, 0.7); // 결정 (종이에 닿은 빛처럼 살짝 무른 가장자리)
  });
  x.filter = 'none';
  return c;
}

// 인화 결과 레이어: 안료(구조가 빠진 자리 = 흰 결정) / 흰 결정의 은은한 광
async function buildArtwork(traces) {
  const [pigment, ...forms] = await Promise.all([
    loadImg(`${BASE}imprint/pigment.webp`),
    ...traces.map((t) => loadImg(t.form))
  ]);
  const structs = traces.map((t, i) => traceStructure(t, forms[i], 900));
  const whites = composeWhites(traces, structs);

  const pig = canvas(AW, AH);
  const px = pig.getContext('2d');
  if (pigment) px.drawImage(pigment, 0, 0, AW, AH);
  // 축적이 많을수록 더 깊은 프러시안 블루
  const acc = (traces[0].acc + traces[1].acc) / 2;
  const ci = (traces[0].ci + traces[1].ci) / 2;
  px.globalCompositeOperation = 'source-atop';
  px.fillStyle = `rgba(8,26,64,${(0.08 + 0.18 * acc + 0.06 * ci).toFixed(3)})`;
  px.fillRect(0, 0, AW, AH);
  px.globalCompositeOperation = 'destination-out';
  px.globalAlpha = 0.94;
  px.drawImage(whites, 0, 0);
  px.globalAlpha = 1;
  px.globalCompositeOperation = 'source-over';

  const glow = canvas(AW, AH);
  const gx = glow.getContext('2d');
  gx.drawImage(whites, 0, 0);
  gx.globalCompositeOperation = 'source-in';
  gx.fillStyle = '#fdfcf8';
  gx.fillRect(0, 0, AW, AH);
  return { pig, glow };
}

export default function Imprint({ traces, reduced, coarse, onReturn }) {
  const [entered, setEntered] = useState(false);
  const [developed, setDeveloped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [save, setSave] = useState('idle'); // idle | saving | saved | error
  const pigRef = useRef(null);
  const glowRef = useRef(null);
  const art = useRef(null);
  const dl = useRef(undefined); // downloads capability (undefined: 확인 중, null: 없음)
  const ok = traces && traces.length >= 2;

  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => cancelAnimationFrame(r);
  }, []);

  // 청사진 생성 → 화면 캔버스에 옮기고 현상 시작
  useEffect(() => {
    if (!ok) return undefined;
    let alive = true;
    buildArtwork(traces).then((res) => {
      if (!alive) return;
      art.current = res;
      [
        [pigRef.current, res.pig],
        [glowRef.current, res.glow]
      ].forEach(([el, src]) => {
        if (!el) return;
        el.width = AW;
        el.height = AH;
        el.getContext('2d').drawImage(src, 0, 0);
      });
      requestAnimationFrame(() => alive && setDeveloped(true));
    });
    return () => {
      alive = false;
    };
  }, [traces, ok]);

  // 게시된 페이지에서는 Claude의 downloads 기능으로 저장 (없으면 일반 다운로드)
  useEffect(() => {
    const c = window.claude;
    if (!c || typeof c.use !== 'function') {
      dl.current = null;
      return;
    }
    c.use('downloads')
      .then((d) => (dl.current = d || null))
      .catch(() => (dl.current = null));
  }, []);

  const back = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(onReturn, reduced ? 200 : 700);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const saveArtwork = async () => {
    if (!art.current || save === 'saving') return;
    setSave('saving');
    try {
      const blob = await exportPng(art.current, traces);
      const name = `your-imprint-${fmt(traces[0].t).replace(':', '')}-${fmt(traces[1].t).replace(':', '')}.png`;
      const d = dl.current;
      if (d) {
        try {
          await d.save({ filename: name, data: blob });
          setSave('saved');
        } catch (err) {
          const code = err && err.code;
          if (code === 'declined' || code === 'rate_limited') setSave('idle');
          else if (code === 'host_unavailable') setSave('error');
          else {
            anchorDownload(blob, name);
            setSave('saved');
          }
        }
      } else {
        anchorDownload(blob, name);
        setSave('saved');
      }
    } catch (e) {
      setSave('error');
    }
  };

  useEffect(() => {
    if (save !== 'saved' && save !== 'error') return undefined;
    const id = setTimeout(() => setSave('idle'), 2600);
    return () => clearTimeout(id);
  }, [save]);

  const cls = ['imp', entered ? 'is-in' : '', developed ? 'is-dev' : '', leaving ? 'is-leaving' : '', reduced ? 'is-reduced' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section className={cls} aria-label="02 Your imprint" style={{ '--bg': `url(${BASE}imprint/background.webp)` }}>
      <div className="imp__stage">
        <svg className="imp__lines" viewBox="0 0 1648 928" preserveAspectRatio="none" aria-hidden="true">
          <ellipse className="imp__orbit" cx="823" cy="489" rx="470" ry="300" />
          <path d="M806 137h35M824 118v44M806 803h35M824 782v40" />
          <path className="imp__rule imp__rule--1" d="M64 467h233l57 52" />
          <circle cx="354" cy="519" r="5" />
          <path className="imp__rule imp__rule--2" d="M1585 467h-232l-62 40" />
          <circle cx="1291" cy="507" r="5" />
          <path d="M1189 231l62-58M319 696l57-35M1171 678l57 39" />
          <path d="M55 813h266" className="imp__uline" />
          <path d="M49 859h1551" />
        </svg>

        <div className="imp__orbits" aria-hidden="true">
          {ORBIT.map((o, i) => (
            <img
              key={o.id}
              className="imp__obj"
              src={`${BASE}imprint/${o.id}.webp`}
              alt=""
              draggable="false"
              style={{
                left: `${o.box[0]}%`,
                top: `${o.box[1]}%`,
                width: `${o.box[2]}%`,
                '--d': `${200 + i * 60}ms`,
                '--fd': `${9 + (i % 4) * 1.7}s`,
                '--fx': `${(i % 2 ? 1 : -1) * (3 + (i % 3))}px`,
                '--fy': `${(i % 3 ? -1 : 1) * (4 + (i % 4))}px`
              }}
            />
          ))}
        </div>

        <header className="imp__nav imp__fade" style={{ '--d': '150ms' }}>
          <nav className="imp__side" aria-label="주 메뉴">
            <a href="#about">About</a>
            <span aria-hidden="true">/</span>
            <a
              href="#nucleation"
              onClick={(e) => {
                e.preventDefault();
                back();
              }}
            >
              Archive
            </a>
          </nav>
          <span className="imp__logo">LAYER/PLY</span>
          <div className="imp__side imp__side--end">
            <span>Material Study</span>
            <span aria-hidden="true">/</span>
            <span>EN</span>
          </div>
        </header>

        <div className="imp__head imp__fade" style={{ '--d': '250ms' }}>
          <p className="imp__kicker">02 — Your Imprint</p>
          <h1 className="imp__title">
            Your
            <br />
            Imprint.
          </h1>
          <p className="imp__sub">Two moments. One imprint.</p>
        </div>

        <p className="imp__note imp__note--a imp__fade" style={{ '--d': '900ms' }}>
          Crystallization
          <br />& Diffusion
        </p>
        <p className="imp__note imp__note--b imp__fade" style={{ '--d': '980ms' }}>
          Temporal
          <br />
          Accumulation
        </p>
        <p className="imp__note imp__note--c imp__fade" style={{ '--d': '1060ms' }}>
          Layering
          <br />& Overlay
        </p>

        <figure className="imp__art">
          <div className="imp__paper">
            <img className="imp__paperimg" src={`${BASE}imprint/paper.webp`} alt="" draggable="false" />
            <canvas ref={pigRef} className="imp__pig" aria-hidden="true" />
            <canvas ref={glowRef} className="imp__glow" aria-hidden="true" />
            <span className="imp__bath" aria-hidden="true" />
          </div>
          <figcaption className="imp__sr">
            {ok ? `TRACE 01 ${fmt(traces[0].t)}와 TRACE 02 ${fmt(traces[1].t)}를 겹쳐 만든 청사진` : '청사진'}
          </figcaption>
        </figure>

        <div className="imp__traces">
          {(ok ? traces : []).map((tr, i) => (
            <div key={i} className={`imp__trace imp__trace--${i + 1}`}>
              <p className="imp__tlabel">Trace 0{i + 1}</p>
              <div className="imp__thumb">
                {tr.form ? <img src={tr.form} alt="" draggable="false" /> : <img src={tr.thumb} alt="" draggable="false" />}
                {tr.form && !reduced && <img className="imp__ghost" src={tr.form} alt="" aria-hidden="true" draggable="false" />}
              </div>
              <p className="imp__tmeta">
                <span className="imp__ttime">{fmt(tr.t)}</span>
                <span className="imp__tstate">{phaseName(tr.phase)}</span>
              </p>
            </div>
          ))}
        </div>

        <button type="button" className="imp__return imp__fade" style={{ '--d': '1100ms' }} onClick={back}>
          Return to experiment <span aria-hidden="true">↗</span>
        </button>
        <button
          type="button"
          className={`imp__save imp__fade is-${save}`}
          style={{ '--d': '1200ms' }}
          onClick={saveArtwork}
          disabled={!developed}
          aria-live="polite"
        >
          {save === 'saving' ? 'Saving…' : save === 'saved' ? 'Saved' : save === 'error' ? 'Try again' : 'Save artwork'}{' '}
          <span aria-hidden="true">↗</span>
        </button>

        <footer className="imp__foot imp__fade" style={{ '--d': '1250ms' }}>
          <p>The Shape of Time — Interactive Material Study</p>
          <p>02 / 04</p>
        </footer>
      </div>
    </section>
  );
}

function anchorDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// 저장용 PNG: 청사진 + 제목 + 두 순간의 시간
async function exportPng(art, traces) {
  const EW = 1800;
  const EH = 1460;
  const c = canvas(EW, EH);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(EW / 2, EH * 0.38, 0, EW / 2, EH * 0.45, EW * 0.75);
  g.addColorStop(0, '#ece8e2');
  g.addColorStop(1, '#ddd7cf');
  x.fillStyle = g;
  x.fillRect(0, 0, EW, EH);

  const paper = await loadImg(`${BASE}imprint/paper.webp`);
  const ox = (EW - AW) / 2;
  const oy = 120;
  x.save();
  x.shadowColor = 'rgba(60,50,40,0.22)';
  x.shadowBlur = 28;
  x.shadowOffsetY = 10;
  if (paper) x.drawImage(paper, ox, oy, AW, AH);
  x.restore();
  x.drawImage(art.pig, ox, oy);
  x.globalAlpha = 0.5;
  x.drawImage(art.glow, ox, oy);
  x.globalAlpha = 1;

  try {
    await Promise.all([document.fonts.load('300 64px Pretendard'), document.fonts.load('500 18px Pretendard')]);
  } catch (e) {
    /* 글꼴 로드 실패 시 기본 글꼴 */
  }
  const L = ox + 8;
  const R = ox + AW - 8;
  const y0 = oy + AH + 110;
  x.fillStyle = '#383838';
  x.textBaseline = 'alphabetic';
  x.font = '300 64px Pretendard, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '-1px';
  x.fillText('YOUR IMPRINT.', L, y0);
  x.font = '400 20px Pretendard, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '2px';
  x.fillText('Two moments. One imprint.', L + 2, y0 + 44);

  x.textAlign = 'right';
  x.font = '500 18px Pretendard, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '4px';
  traces.forEach((t, i) => {
    x.fillText(`TRACE 0${i + 1}  ${fmt(t.t)}  ·  ${phaseName(t.phase).toUpperCase()}`, R, y0 - 30 + i * 36);
  });
  x.fillStyle = '#777';
  x.font = '400 14px Pretendard, sans-serif';
  if ('letterSpacing' in x) x.letterSpacing = '3px';
  x.fillText('THE SHAPE OF TIME — NUCLEATION', R, y0 + 44);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/png'));
}
