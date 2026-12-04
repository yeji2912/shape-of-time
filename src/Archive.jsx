import { useEffect, useRef, useState } from 'react';
import './archive.css';

// Explore Material 아카이브 — 블랙 배경, 세 오브제를 세로로 배치하고 오른쪽에 번호·제목·설명.
// 배치는 레퍼런스(16:9) 기준 스테이지 %.
const BASE = import.meta.env.BASE_URL;
const TAU = Math.PI * 2;

export const MATERIALS = [
  {
    id: 'nucleation',
    no: '01',
    title: 'NUCLEATION',
    desc: 'The moment of formation.',
    src: 'archive/nucleation.webp',
    left: 26.7, top: 12.4, width: 46.0,
    label: 24.2,
    float: { amp: 7, p1: 7.9, p2: 12.7, ph: 0.2, dir: 1 }
  },
  {
    id: 'diffusion',
    no: '02',
    title: 'DIFFUSION',
    desc: 'The spread of change.',
    src: 'archive/diffusion.webp',
    left: 29.6, top: 41.0, width: 41.3,
    label: 49.4,
    float: { amp: 9, p1: 10.3, p2: 15.1, ph: 2.4, dir: -1 }
  },
  {
    id: 'layering',
    no: '03',
    title: 'LAYERING',
    desc: 'The overlap of moments.',
    src: 'archive/layering.webp',
    left: 27.2, top: 69.0, width: 43.6,
    label: 75.4,
    float: { amp: 6, p1: 8.8, p2: 13.9, ph: 4.1, dir: 1 }
  }
];

const ZOOM_MS = 1150; // 선택한 오브제가 중앙으로 이동·확대되는 시간
const LEAVE_MS = 650; // 아카이브 → 메인 복귀 시 사라지는 시간

// 투명 영역을 호버 판정에서 빼기 위한 알파 맵 (1/4 해상도)
function buildAlphaMap(img) {
  const w = Math.max(1, Math.round(img.naturalWidth / 4));
  const h = Math.max(1, Math.round(img.naturalHeight / 4));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  try {
    const d = ctx.getImageData(0, 0, w, h).data;
    const a = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
    return { w, h, a };
  } catch (e) {
    return null; // 판정 불가 시 사각 영역으로 대체
  }
}

export default function Archive({ reduced, coarse, onExit, onOpen, covered = false, backTick = 0 }) {
  const [hover, setHover] = useState(-1);
  const [selected, setSelected] = useState(-1);
  const [opened, setOpened] = useState(-1); // 확대가 끝나고 실험 페이지로 넘어간 상태
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);

  const rootRef = useRef(null);
  const floatRefs = useRef([]);
  const hitRefs = useRef([]);
  const focusRefs = useRef([]);
  const maps = useRef([]);
  const busy = useRef(false); // 전환 중 중복 클릭 방지
  const hoverRef = useRef(-1);

  // 등장: 세 오브제가 서로 다른 타이밍에 → 마지막으로 타이포그래피
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
    return () => cancelAnimationFrame(r);
  }, []);

  // 알파 맵 준비
  useEffect(() => {
    MATERIALS.forEach((m, i) => {
      const im = new Image();
      im.src = BASE + m.src;
      im.decode()
        .then(() => (maps.current[i] = buildAlphaMap(im)))
        .catch(() => {});
    });
  }, []);

  // 부유: 아주 천천히 위아래로, 오브제마다 다른 속도·방향 (5~10px)
  useEffect(() => {
    if (reduced) return undefined;
    let raf = 0;
    const t0 = Math.random() * 100;
    const k = coarse ? 0.6 : 1;
    const loop = (now) => {
      const t = now / 1000 + t0;
      MATERIALS.forEach((m, i) => {
        const el = floatRefs.current[i];
        if (!el) return;
        const f = m.float;
        const v = 0.7 * Math.sin((TAU * t) / f.p1 + f.ph) + 0.3 * Math.sin((TAU * t) / f.p2 + f.ph * 1.6);
        el.style.transform = `translate3d(0, ${(v * f.amp * f.dir * k).toFixed(2)}px, 0)`;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced, coarse]);

  // 좌표 → 오브제 (투명 영역 제외)
  const hitTest = (x, y) => {
    for (let i = 0; i < MATERIALS.length; i++) {
      const el = hitRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const map = maps.current[i];
      if (!map) return i;
      const mx = Math.floor(((x - r.left) / r.width) * map.w);
      const my = Math.floor(((y - r.top) / r.height) * map.h);
      // 가장자리의 얇은 틈은 메워 판정이 깜빡이지 않도록 주변 3×3 확인
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = Math.min(map.w - 1, Math.max(0, mx + dx));
          const py = Math.min(map.h - 1, Math.max(0, my + dy));
          if (map.a[py * map.w + px] > 40) return i;
        }
      }
    }
    return -1;
  };

  const setHov = (i) => {
    if (hoverRef.current === i) return;
    hoverRef.current = i;
    setHover(i);
  };

  const select = (i) => {
    if (busy.current || i < 0) return;
    busy.current = true;
    setHov(-1);
    const el = focusRefs.current[i];
    if (el && !reduced) {
      const r = el.getBoundingClientRect();
      const dx = window.innerWidth / 2 - (r.left + r.width / 2);
      const dy = window.innerHeight / 2 - (r.top + r.height / 2);
      const s = Math.min(1.75, (window.innerWidth * (coarse ? 0.92 : 0.66)) / r.width);
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
    }
    setSelected(i);
    window.setTimeout(() => {
      setOpened(i);
      try {
        history.replaceState(null, '', `#${MATERIALS[i].id}`);
      } catch (e) {
        /* noop */
      }
      if (onOpen) onOpen(MATERIALS[i].id);
      busy.current = false;
    }, reduced ? 450 : ZOOM_MS);
  };

  // 실험 페이지에서 아카이브로 되돌아오기 (실험 페이지가 연결되기 전까지의 임시 복귀 경로)
  const unselect = () => {
    if (busy.current || selected < 0) return;
    busy.current = true;
    const el = focusRefs.current[selected];
    if (el) el.style.transform = '';
    setOpened(-1);
    setSelected(-1);
    try {
      history.replaceState(null, '', '#materials');
    } catch (e) {
      /* noop */
    }
    window.setTimeout(() => (busy.current = false), reduced ? 400 : ZOOM_MS);
  };

  // 실험 페이지에서 돌아오면 확대된 오브제를 원래 자리로
  const lastBack = useRef(backTick);
  useEffect(() => {
    if (backTick !== lastBack.current) {
      lastBack.current = backTick;
      unselect();
    }
  });

  const exit = () => {
    if (busy.current) return;
    busy.current = true;
    setLeaving(true);
    window.setTimeout(onExit, LEAVE_MS);
  };

  useEffect(() => {
    const root = rootRef.current;
    const onMove = (e) => {
      if (covered || e.pointerType !== 'mouse' || busy.current || selected >= 0) return;
      if (e.target.closest && e.target.closest('.arc__label')) return;
      setHov(hitTest(e.clientX, e.clientY));
    };
    const onLeave = () => setHov(-1);
    const onClick = (e) => {
      if (covered) return;
      if (e.target.closest && e.target.closest('a,button')) return;
      if (selected >= 0) {
        if (opened >= 0) unselect();
        return;
      }
      select(hitTest(e.clientX, e.clientY));
    };
    const onKey = (e) => {
      if (covered) return;
      if (e.key !== 'Escape') return;
      if (opened >= 0) unselect();
      else if (selected < 0) exit();
    };
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  });

  const cls = [
    'arc',
    entered ? 'is-entered' : '',
    hover >= 0 ? 'has-hover' : '',
    selected >= 0 ? 'has-selected' : '',
    leaving ? 'is-leaving' : '',
    reduced ? 'is-reduced' : '',
    hover >= 0 ? 'is-pointing' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const current = hover >= 0 ? hover : selected >= 0 ? selected : 0;

  return (
    <section className={cls} ref={rootRef} aria-label="Explore Material">
      <div className="arc__stage">
        <header className="arc__nav arc__fade" style={{ '--d': '560ms' }}>
          <nav className="arc__menu" aria-label="주 메뉴">
            <a href="#about">About</a>
            <a href="#materials" aria-current="page">Explore</a>
            <a href="#archive">Archive</a>
          </nav>
          <a
            className="arc__logo"
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              exit();
            }}
          >
            Layer/Ply
          </a>
          <div className="arc__lang">EN / KR</div>
        </header>

        <div className="arc__intro arc__fade" style={{ '--d': '460ms' }}>
          <h1 className="arc__title">
            THE
            <br />
            SHAPE
            <br />
            OF TIME
          </h1>
          <p className="arc__lede">
            A material study
            <br />
            on the changing form of time.
          </p>
        </div>

        {MATERIALS.map((m, i) => (
          <div
            key={m.id}
            className={`arc__obj arc__obj--${m.id}${hover === i ? ' is-hover' : ''}${selected === i ? ' is-selected' : ''}`}
            style={{ left: `${m.left}%`, top: `${m.top}%`, width: `${m.width}%`, '--d': `${i * 120}ms` }}
          >
            <div className="arc__focus" ref={(el) => (focusRefs.current[i] = el)}>
              <div className="arc__float" ref={(el) => (floatRefs.current[i] = el)}>
                <div className="arc__hover" ref={(el) => (hitRefs.current[i] = el)}>
                  <img src={BASE + m.src} alt={`${m.title} — ${m.desc}`} draggable="false" />
                </div>
              </div>
            </div>
          </div>
        ))}

        {MATERIALS.map((m, i) => (
          <button
            key={m.id}
            type="button"
            className={`arc__label arc__label--${m.id} arc__fade${hover === i ? ' is-hover' : ''}`}
            style={{ top: `${m.label}%`, '--d': `${420 + i * 60}ms` }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && !busy.current && selected < 0 && setHov(i)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHov(-1)}
            onFocus={() => selected < 0 && setHov(i)}
            onBlur={() => setHov(-1)}
            onClick={() => select(i)}
            aria-label={`${m.no} ${m.title}, ${m.desc} 실험 페이지로 이동`}
          >
            <span className="arc__rule" aria-hidden="true" />
            <span className="arc__no">{m.no}</span>
            <span className="arc__name">{m.title}</span>
            <span className="arc__desc">{m.desc}</span>
          </button>
        ))}

        <footer className="arc__foot arc__fade" style={{ '--d': '600ms' }}>
          <p>Material Study&nbsp;&nbsp;/&nbsp;&nbsp;Trace Series</p>
          <div className="arc__count">
            <span className="arc__bar" aria-hidden="true">
              <span style={{ transform: `translateX(${current * 100}%)` }} />
            </span>
            <span>
              {MATERIALS[current].no} / 0{MATERIALS.length}
            </span>
          </div>
        </footer>
      </div>
    </section>
  );
}
