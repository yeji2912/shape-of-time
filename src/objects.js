// 레퍼런스(이미지1) 구도를 16:9 스테이지 기준 %로 옮긴 배치표.
// left / bottom / width 는 스테이지 대비 %. 높이는 각 컷아웃의 원본 비율을 따른다.
// depth: 패럴랙스 최대 이동량(px) — 전경 20 / 중간 12 / 후경 6
// motion: Living Materials 부유 파라미터 (null 이면 고정 오브제)
//   p1, p2  : 두 개의 서로 다른 주기(초). 오브제마다 다르고, 비정수비 보조 주기로 기계적 루프를 피함
//   x, y    : 위치 이동 진폭(px) — 부유 범위 5~12px
//   rot     : 아주 미세한 회전 진폭(deg). 형태·비율은 바꾸지 않음
// translucent: 누름(Press) 시 주변에서 미세하게 확장되는 반투명 레이어
// reveal: 진입 시 빛이 지나가며 오브제가 발현되기 시작하는 시각(초)
// tint: 점진적 색 변화 레이어 종류 ('blueprint' = 청사진 색 짙어짐, 'frost' = 살얼음 성장)

const BACK = 6;
const MID = 12;
const FORE = 20;

export const OBJECTS = [
  {
    id: 'ice-crystal',
    src: 'objects/ice-crystal.webp',
    alt: '반투명한 얼음 결정 조형물',
    left: 25.4, bottom: 19.2, width: 23.6,
    depth: BACK,
    shadow: { w: 0.9, h: 0.06, x: -0.12, o: 0.18 },
    motion: { p1: 13.7, p2: 22.1, x: 3, y: 8, rot: 0.3, phase: 0.4 },
    translucent: true,
    reveal: 0.95,
    tint: 'frost',
    delay: 0
  },
  {
    id: 'frost-slab',
    src: 'objects/frost-slab.webp',
    alt: '서리 문양이 새겨진 투명한 얼음 판',
    left: 56.6, bottom: 25.4, width: 12.4,
    depth: BACK,
    shadow: { w: 1.1, h: 0.05, x: -0.15, o: 0.16 },
    motion: { p1: 11.3, p2: 18.4, x: 2, y: 6, rot: 0.2, phase: 2.1 },
    translucent: true,
    reveal: 1.15,
    tint: 'frost',
    delay: 120
  },
  {
    id: 'pink-sheet',
    src: 'objects/pink-sheet.webp',
    alt: '핑크빛 반투명 시트',
    left: 75.2, bottom: 32.6, width: 19.6,
    depth: MID,
    shadow: null,
    motion: { p1: 9.4, p2: 15.3, x: 4, y: 12, rot: 0.55, phase: 4.3 },
    translucent: true,
    reveal: 1.48,
    tint: null,
    delay: 260
  },
  {
    id: 'black-rock',
    src: 'objects/black-rock.webp',
    alt: '검은 암석',
    left: 13.6, bottom: 31.4, width: 10.4,
    depth: MID,
    shadow: { w: 1.25, h: 0.07, x: -0.2, o: 0.28 },
    motion: null,
    reveal: 1.05,
    tint: null,
    delay: 80
  },
  {
    id: 'concrete-block',
    src: 'objects/concrete-block.webp',
    alt: '콘크리트 블록',
    left: 72.3, bottom: 20.2, width: 18.2,
    depth: MID,
    shadow: null,
    motion: null,
    reveal: 1.32,
    tint: null,
    delay: 300
  },
  {
    id: 'cyanotype',
    src: 'objects/cyanotype.webp',
    alt: '서리 문양이 인화된 푸른 청사진 종이',
    left: 8.2, bottom: 12.0, width: 29.4,
    depth: FORE,
    shadow: { w: 0.9, h: 0.07, x: -0.18, o: 0.22 },
    motion: { p1: 14.6, p2: 23.9, x: 2.5, y: 6, rot: 0.35, phase: 1.2 },
    translucent: false,
    reveal: 1.25,
    tint: 'blueprint',
    delay: 180
  },
  {
    id: 'glass-disc',
    src: 'objects/glass-disc.webp',
    alt: '투명한 유리 원반',
    left: 41.4, bottom: 15.6, width: 20.2,
    depth: FORE,
    shadow: null,
    motion: { p1: 12.2, p2: 19.7, x: 2, y: 5, rot: 0.15, phase: 3.4 },
    translucent: true,
    reveal: 1.4,
    tint: null,
    delay: 220
  },
  {
    id: 'blue-chair',
    src: 'objects/blue-chair.webp',
    alt: '푸른 반투명 패브릭 의자 조형',
    left: 67.4, bottom: 15.8, width: 13.0,
    depth: FORE,
    shadow: null,
    motion: { p1: 8.6, p2: 14.1, x: 3.5, y: 9, rot: 0.45, phase: 5.2 },
    translucent: true,
    reveal: 1.58,
    tint: 'blueprint',
    delay: 340
  }
];
