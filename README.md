# THE SHAPE OF TIME — Layer/Ply 메인 페이지

```bash
npm install
npm run dev      # 개발 서버
npm run build    # dist/ 에 정적 사이트 생성
```

- `src/objects.js` — 8개 오브제의 위치(16:9 스테이지 %), 패럴랙스 깊이(6/12/20px), 느린 물성 변화 파라미터
- `src/App.jsx` — requestAnimationFrame 루프 (패럴랙스 보간, Slow Material Motion, 등장 애니메이션 단계)
- `src/timeField.js` — Time Reveal / Press and Accumulate 캔버스
- `src/styles.css` — 레이아웃, 타이포(Pretendard), 등장 애니메이션, 모바일·prefers-reduced-motion
- `src/Archive.jsx`, `src/archive.css` — Explore Material 아카이브 (부유, 투명 영역 제외 호버, 클릭 확대 전환)
- `src/Nucleation.jsx`, `src/nucleation.css` — 01 NUCLEATION 실험 (실험 시간 60초: CONTACT 0–8초 → CRYSTALLIZE 8–34초 → ACCUMULATE 34–60초, 재생/일시정지·탐색·CAPTURE MOMENT, 클릭하면 물방울이 떨어져 결정화)
- `src/nucleationFx.js` — NUCLEATION 사실감 효과: 흐르며 출렁이는 물줄기(굴절 테두리·하이라이트, 떨어지는 머리), 착수 지점의 물결 링·왕관·포물선 물방울, 노이즈로 불규칙하게 번지는 결빙 전선·서리 질감·반짝임
- `public/nucleation/` — 물줄기·살얼음 형태 PNG(webp)
- `src/Imprint.jsx`, `src/imprint.css` — 02 YOUR IMPRINT (`#imprint`). NUCLEATION에서 CAPTURE MOMENT로 포착한 최근 두 순간(TRACE 01·02: 경과 시간, 단계, 결정화·축적 정도, 색 상태, 물방울, 형태 렌더)을 겹치고 뒤집고 변형해 청사진을 캔버스로 생성. 노광 → 현상 → 정착 순서의 등장, RETURN TO EXPERIMENT(실험 상태 유지), SAVE ARTWORK(PNG)
- `public/imprint/` — studyclaude/청사진 소스에서 만든 배경 종이, 궤도 오브제 10개, 청사진 종이(가장자리 deckle)와 프러시안 블루 안료 텍스처
- `public/objects/` — 메인 컷아웃 이미지(투명 배경 webp), `public/archive/` — 아카이브 오브제 3개, `public/fonts/` — Pretendard (SIL OFL 1.1)
