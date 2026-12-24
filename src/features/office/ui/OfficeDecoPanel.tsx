/**
 * 꾸미기 패널 — 도구 고르기(가구 · 바닥 깔기 · 걷어 내기 · 벽), 가구 고르기(묶음마다 펼치는 줄과 견본 그림)와 고른 가구(모양 옵션·
 * 색·자리의 주인과 이름·돌리기·하나 더·지우기·내 자리로 — 여럿을 골랐으면 '가구 N개'와 색·돌리기·복제·지우기), 직접 그린 그림(ui/OfficeArtSection.tsx — 그리는 동안에는 패널이 도트 편집기로 바뀐다), 바닥을 까는 방식(이어 붙이기 ·
 * 새 방으로), 벽(붙이기 — 붙일 것과 고른 것의 옵션: 문짝 · 창의 모양 · 폭 · 블라인드 / 재질 — 유리 · 젖빛 유리 · 난간과 고른 벽의 비침 · 블라인드),
 * 방(고른 방의 이름 · 색과 바닥 무늬 — ui/OfficeFloorSection.tsx, 옆방과 합치기), 되돌리기·다시 하기·처음 배치로.
 * 맨 위 줄에는 이름과 '크게 보기'가 있다: 패널을 크게 보거나(글자 · 칸 · 견본 그림이 함께 커진다) 왼쪽 가장자리를 끌어 폭을 맞춘다
 * (ui/OfficePanelSize.tsx — 고른 크기는 이 PC 에 기억한다).
 *
 * 모든 묶음은 같은 부품으로 놓는다(ui/OfficeDecoKit.tsx — 묶음 제목 · 옵션 줄 · 고르기 칸 · 단계 고르기 · 색 고르기 · 글자 칸 · 접는 묶음 ·
 * 안내 글). 색은 가구 · 벽 · 바닥 · 무늬가 모두 DecoColor 하나이고, 직접 고른 색은 한곳에 모인다(최근에 쓴 색 — 그림 파일의 '내 색').
 * 방금 한 일을 알리는 한 줄은 무대 아래(OfficeView 의 office-hint)에 뜬다.
 * 상태는 domain/officeDecoStore.ts 의 OfficeDecoStore 가 쥐고, 이 패널은 보여 주고 단추를 그 함수로 넘기기만 한다.
 * 조절판의 색은 Bflow 토큰만 쓴다(office.css). 색 견본 단추의 바탕색만 가구·방의 색 그대로다.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { OFFICE_MAX_EXTENT, OFFICE_WALL_ITEM_KINDS } from '@/shared/officeLayout';
import type { OfficeWallItemKind } from '@/shared/officeLayout';
import { OFFICE_MAX_ARTS, officeArtShape } from '@/shared/officeArt';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { OFFICE_FLOOR_SWATCHES, OFFICE_ROOM_NAME_INPUT, OFFICE_SEAT_NAME_INPUT, OFFICE_SEAT_SET, OFFICE_WALL_SWATCHES } from '../domain/officeDeco';
import { OFFICE_ART_GROUP } from '../domain/officeDecoStore';
import type { OfficeDecoStore, OfficeEditTool, OfficeWallMode } from '../domain/officeDecoStore';
import type { OfficeDeskStore } from '../domain/officeDeskStore';
import { OFFICE_DECO_DRAW_PANEL, OFFICE_DECO_PANEL, OFFICE_PANEL_SIZE_DEFAULT, officePanelThumbScale } from '../domain/officePanelSize';
import type { OfficePanelSize } from '../domain/officePanelSize';
import { officeMyDeskLook, officeMyDeskOf } from '../domain/officeDeskTop';
import { OFFICE_FURNITURE, OFFICE_FURNITURE_GROUPS, OFFICE_FURNITURE_KINDS, OFFICE_ACTIVITY_FURNITURE, OFFICE_ACTIVITY_GROUPS, officeArtOfKey, officeFurniture, officePropOption, officePropTint } from '../domain/officeFurniture';
import { OFFICE_WALL_ITEM_SHAPES, OFFICE_WHITEBOARD_SIZES, OFFICE_WHITEBOARD_SIZE_KEYS, officeRoomNeighbors, officeWhiteboardSizeOf } from '../domain/officeRooms';
import type { OfficeFloorMode } from '../domain/officeRooms';
import {
  OFFICE_BLINDS, OFFICE_BLIND_NAMES, OFFICE_DOOR_LEAF_NAMES, OFFICE_DOOR_LEAF_ORDER, OFFICE_GLASS_DIMS, OFFICE_GLASS_DIM_NAMES, OFFICE_WALL_SKIN_NAMES, OFFICE_WALL_SKIN_ORDER,
  OFFICE_WINDOW_FORM_ORDER, OFFICE_WINDOW_MAX_WIDTH, OFFICE_WINDOW_MIN_WIDTH, OFFICE_WINDOW_SHAPES, officeWallSpanLook, officeWindowFormOf,
} from '../domain/officeWallSkins';
import { officeBoardNumber, officeBoardTitle } from '@/shared/officeBoards';
import { OfficeArtDraw, OfficeArtSection } from './OfficeArtSection';
import { officeFurnitureSketch } from '../render/officeFurnitureSketch';
import type { OfficeSketchPart } from '../render/officeFurnitureSketch';
import { OfficeSettleContext } from './OfficeDecoBits';
import { DecoActions, DecoChoices, DecoColor, DecoDrawer, DecoDrawers, DecoGroup, DecoHead, DecoHelp, DecoPick, DecoPicked, DecoRow, DecoSteps, DecoText } from './OfficeDecoKit';
import type { DecoChoice } from './OfficeDecoKit';
import { OfficePixelThumb } from './OfficePixelPane';
import { OfficeFloorSection } from './OfficeFloorSection';
import { OfficePanelFitContext, OfficePanelGrip, OfficePanelSizeButton, useOfficePanelFit, useOfficePanelSizing } from './OfficePanelSize';

const TOOLS: ReadonlyArray<DecoChoice<OfficeEditTool>> = [
  { value: 'prop', name: '가구 배치' },
  { value: 'wall', name: '벽 · 문 · 창문' },
  { value: 'floor', name: '바닥 깔기' },
  { value: 'erase', name: '바닥 걷어 내기' },
];

/** 벽에 붙이는 것: 어디에 붙는지 한마디씩. */
const WALL_WHERE: Readonly<Record<string, string>> = {
  door: '방 사이 벽', terrace: '바깥벽', window: '바깥벽', whiteboard: '북쪽 벽', notice: '북쪽 벽', calendar: '북쪽 벽',
};
const WALL_CHOICES: ReadonlyArray<DecoChoice<OfficeWallItemKind>> = OFFICE_WALL_ITEM_KINDS.map((kind) => ({ value: kind, name: OFFICE_WALL_ITEM_SHAPES[kind].name, hint: WALL_WHERE[kind] }));

/** 벽 도구의 두 갈래: 붙이기(문 · 창 · 보드)와 재질(유리 · 난간). */
const WALL_MODES: ReadonlyArray<DecoChoice<OfficeWallMode>> = [
  { value: 'item', name: '벽에 붙이기', hint: '문 · 창 · 보드' },
  { value: 'skin', name: '벽 재질 바꾸기', hint: '유리 · 난간' },
];
/** 벽의 재질: 무엇이 달라지는지 한마디씩. */
const SKIN_NOTE: Readonly<Record<string, string>> = { plain: '재질 지우기', glass: '뒤가 비쳐요', frost: '윤곽만 비쳐요', rail: '허리 높이' };
const SKIN_CHOICES = OFFICE_WALL_SKIN_ORDER.map((kind) => ({ value: kind, name: OFFICE_WALL_SKIN_NAMES[kind], hint: SKIN_NOTE[kind] }));
const DIM_STEPS = OFFICE_GLASS_DIMS.map((dim) => ({ value: dim, name: OFFICE_GLASS_DIM_NAMES[dim] }));
const BLIND_STEPS = OFFICE_BLINDS.map((blind) => ({ value: blind, name: OFFICE_BLIND_NAMES[blind] }));
const LEAF_STEPS = OFFICE_DOOR_LEAF_ORDER.map((leaf) => ({ value: leaf, name: OFFICE_DOOR_LEAF_NAMES[leaf] }));
const FORM_STEPS = OFFICE_WINDOW_FORM_ORDER.map((form) => ({ value: form, name: OFFICE_WINDOW_SHAPES[form].name }));

/**
 * 가구의 견본 그림(작은 도트 그림). 장면과 같은 그리는 법으로 그린다(render/officeFurnitureSketch.ts) — 색은 그 가구의 기본 색이다.
 * 보통은 두 배, 패널을 크게 볼 때는 세 배로 보인다(정수 배 — 점이 고르게 커진다).
 */
function PickThumb({ parts }: { parts: readonly OfficeSketchPart[] }) {
  const { roomy } = useOfficePanelFit();
  const pixels = officeFurnitureSketch(parts);
  return pixels ? <OfficePixelThumb pixels={pixels} rev={0} scale={officePanelThumbScale(2, roomy)} className="office-pick-thumb" /> : null;
}

/** 고를 수 있는 것 하나: 이름, 크기, 견본 그림(자리 세트는 책상과 그 앞의 의자). */
const choiceOf = (place: string, name: string, size: string, parts: readonly OfficeSketchPart[]): DecoChoice<string> => ({ value: place, name, hint: size, thumb: <PickThumb parts={parts} /> });

/** 가구 목록을 묶음으로 나눈 것(사무 · 휴게 · 탕비 · 화장실 · 야외). 자리 세트는 사무의 맨 앞이다. */
const PICK_GROUPS: ReadonlyArray<{ key: string; name: string; choices: ReadonlyArray<DecoChoice<string>> }> = OFFICE_FURNITURE_GROUPS.map((group) => ({
  key: group.key, name: group.name,
  choices: [
    ...(group.key === 'work' ? [choiceOf(OFFICE_SEAT_SET, '자리 세트', '책상+의자', [{ kind: 'desk' }, { kind: 'chair', z: 1 }])] : []),
    ...OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].group === group.key)
      .map((kind) => choiceOf(kind, OFFICE_FURNITURE[kind].name, `${OFFICE_FURNITURE[kind].w}×${OFFICE_FURNITURE[kind].d}칸`, [{ kind }])),
  ],
}));

const ALL_PICK_GROUPS = [
  ...OFFICE_ACTIVITY_GROUPS.map(({ key, name }) => ({
    key, name, choices: Object.values(OFFICE_ACTIVITY_FURNITURE).filter((item) => item.group === key)
      .map(({ kind, name: label, w, d }) => choiceOf(kind, label, `${w}×${d}칸`, [{ kind }])),
  })),
  ...PICK_GROUPS,
];
const SEARCH_HINTS: Readonly<Record<string, string>> = {
  aquarium: '수조 어항 물고기 상어 돌고래', gameboard:'보드게임판 보드게임탁자 체스 바둑 오목 오셀로 얼음땡', treadmill: '런닝머신 달리기 헬스', benchpress: '헬스 역기', siren: '공습 경보',
  meetingtable: '탁자 회의실테이블 회의실책상 회의책상', meetingchair: '의자 회의실의자', monitor: '화면 스크린 이동식 회의실모니터', desk: '모니터',
  cattower: '고양이 캣타워 밧줄 기둥 스크래처 숨숨집', catbed: '고양이 방석 쿠션 침대',
};

/** 놓으려는 것이 든 묶음. 직접 그린 그림이면 'art'. */
function groupOfPlace(place: string): string {
  if (!place) return '';
  if (place === OFFICE_SEAT_SET) return 'work';
  return officeFurniture(place)?.group ?? OFFICE_ART_GROUP;
}

const FLOOR_MODES: ReadonlyArray<DecoChoice<OfficeFloorMode>> = [
  { value: 'join', name: '이어 붙이기', hint: '닿은 방에 벽 없이' },
  { value: 'new', name: '새 방으로', hint: '벽으로 나뉜 방' },
];

const BOARD_SIZES = OFFICE_WHITEBOARD_SIZE_KEYS.map((size) => ({ value: size, name: OFFICE_WHITEBOARD_SIZES[size].name }));

/** 방의 종류: 실내(기본)와 테라스(바깥 — 나가야 보인다). */
const ROOM_KINDS: ReadonlyArray<{ value: 'indoor' | 'terrace'; name: string }> = [{ value: 'indoor', name: '실내' }, { value: 'terrace', name: '테라스' }];

const NO_PEOPLE: readonly { id: string; name: string }[] = [];
/** '주인' 줄에서 아무도 고르지 않은 것. 빈 글자는 계정 id 가 될 수 없다. */
const NO_OWNER = '';
const NO_SETTLE = () => {};
const NO_SIZE = () => {};
/** 내 책상 저장소를 받지 못했을 때의 빈 구독(바뀔 것이 없다). */
const NO_DESK_WATCH = () => NO_SETTLE;
const NO_DESK = () => null;
/** '고른 가구' 묶음의 제목 id. 여럿을 고르면 이 묶음이 보이는 데까지 패널을 내린다. */
const SELECTED_ID = 'office-deco-selected';

export function OfficeDecoPanel({ store, art, desk = null, note, artNote, userName = '', people = NO_PEOPLE, me = '', onSettle = NO_SETTLE, size = OFFICE_PANEL_SIZE_DEFAULT, onSize = NO_SIZE, guest = null, onWeather }: {
  /**
   * '꾸미기를 끝내고 테라스 시간·날씨 조절' 단추가 부를 것. 꾸미기를 끝내고 날씨 창을 여는 일은 모두 이쪽(OfficeView)이 한다 —
   * 꾸미는 동안에는 테라스 바깥이 그려지지 않아 조명을 볼 수 없다. 주지 않으면 단추가 없다(가구 검색 칸과는 상관없다).
   */
  onWeather?: () => void;
  store: OfficeDecoStore; art: OfficeArtStore; note: string; artNote: string;
  /** 내 책상에 해 둔 것. 내 책상의 모양 옵션을 여기서 다시 고르면 '내 책상'에서 덮어 둔 값을 지운다(방금 고른 것이 보이게). */
  desk?: OfficeDeskStore | null;
  /** 내 이름. 내 자리의 이름표는 따로 적지 않으면 이 이름이다. */
  userName?: string;
  /** 자리의 주인으로 고를 수 있는 사람들(팀의 사용자 목록)과 내 계정 id. 비어 있으면 '주인' 줄이 없다. */
  people?: readonly { id: string; name: string }[];
  me?: string;
  /** 마우스로 색 · 무늬를 고른 뒤 포커스를 돌려줄 곳(사무실 무대). */
  onSettle?: () => void;
  /** 패널의 크기(크게 보는 중인지와 그때의 폭 — 이 PC 에 기억해 둔 것)와, 사람이 그것을 바꿨을 때 알릴 곳. */
  size?: OfficePanelSize;
  onSize?: (next: OfficePanelSize) => void;
  /** 무대에서 고른 손님의 그림(v1.164.0 — 주인은 지우기만 한다). 고르지 않았으면 없다. */
  guest?: { name: string; onRemove: () => void } | null;
}) {
  const { deco, edit, canUndo, canRedo, recentTints, picked, group } = useSyncExternalStore(store.subscribe, store.getState);
  const [query, setQuery] = useState('');
  const catalog = ALL_PICK_GROUPS;
  const keyword = query.replace(/\s+/g, '');
  const matches = keyword ? catalog.flatMap(({ name, choices }) => choices.filter((entry) =>
    (name + entry.name + (SEARCH_HINTS[entry.value] ?? '')).replace(/\s+/g, '').includes(keyword))) : [];
  const artCount = useSyncExternalStore(art.subscribe, () => art.getState().arts.length);
  // 내 책상에 해 둔 것(없으면 null): 내 책상의 모양 옵션은 여기서 덮어 둔 값까지 쳐서 보여 준다.
  const myDesk = useSyncExternalStore(desk ? desk.subscribe : NO_DESK_WATCH, desk ? desk.getState : NO_DESK);
  useEffect(() => {
    if (!desk || edit.place !== 'monitor') return;
    const mine = officeMyDeskOf(deco.layout.props, deco.mySeat, store.getGrid());
    if (!mine) return;
    store.setPersonalMonitor({
      id: mine.id, screens: officePropOption({ kind: mine.kind, look: officeMyDeskLook(mine, myDesk) }, 'screens'),
      clear: () => desk.usePlacedMonitor(),
    });
    return () => store.setPersonalMonitor(null);
  }, [desk, myDesk, store, deco, edit.place]);
  // 그리고 있는 그림. 있는 동안에는 패널이 도트 편집기로 바뀐다. tileRoomId 는 방 바닥에 깔 타일을 그리는 중일 때 그 방의 id.
  const [drawing, setDrawing] = useState<{ id: string; fresh: boolean; tileRoomId?: string } | null>(null);
  // 그리기를 끝내면 누른 단추가 사라진다: 포커스가 갈 데를 잃지 않게 무대에 돌려준다(바로 걷거나 R · Ctrl+Z 를 쓸 수 있다).
  const endDrawing = useCallback(() => { setDrawing(null); onSettle(); }, [onSettle]);
  // 패널의 폭: '크게 보기'와 왼쪽 가장자리의 손잡이. 그리는 동안에는 보통 폭이 더 넓다(도트 편집기).
  const sizing = useOfficePanelSizing({ size, onSize, spec: drawing ? OFFICE_DECO_DRAW_PANEL : OFFICE_DECO_PANEL });
  const rooms = deco.layout.rooms, roomIndex = Math.min(edit.roomIndex, rooms.length - 1), room = rooms[roomIndex];
  const roomLabel = (index: number) => rooms[index]?.name || `방 ${index + 1}`;
  const terrace = room?.kind === 'terrace';
  // 고른 방과 벽을 사이에 두고 맞닿은 방들(합칠 수 있는 방).
  const neighbors = useMemo(() => officeRoomNeighbors(rooms, roomIndex), [rooms, roomIndex]);
  const tool = edit.tool, wallItem = edit.wallId ? deco.layout.wallItems.find((item) => item.id === edit.wallId) ?? null : null;
  // 옵션을 보여 줄 벽붙이의 갈래: 붙이는 중이면 그 종류, 아니면 고른 것의 종류. 문과 테라스 문은 문짝, 창문은 모양 · 폭 · 블라인드.
  const wallKindNow = edit.wallKind || wallItem?.kind || '';
  const wallOf = wallKindNow === 'door' || wallKindNow === 'terrace' ? 'door' : wallKindNow === 'window' ? 'window' : '';
  // 고른 벽 구간이 지금 보여 주는 재질(보통 벽이면 null).
  const skinLook = edit.skinSpan ? officeWallSpanLook(deco.layout.wallSkins, edit.skinSpan) : null;
  const selected = edit.selectedId ? deco.layout.props.find((prop) => prop.id === edit.selectedId) ?? null : null;
  const isSet = edit.place === OFFICE_SEAT_SET;
  // 색을 고를 대상: 놓으려는 것(자리 세트면 그 책상) 또는 고른 가구.
  const template = edit.place ? officeFurniture(isSet ? 'desk' : edit.place) : selected ? officeFurniture(selected.kind) : null;
  const canRotate = !!template && store.canRotate(edit.place || selected?.kind || '');
  const tint = !template ? null : edit.place ? edit.tint ?? template.colors[0] : selected ? officePropTint(selected) : null;
  // 여럿을 고른 것(둘 이상): 개수, 색을 받는 가구들의 견본(종류마다의 견본을 겹치지 않게 모은 것), 모두 같은 색이면 그 색.
  const many = useMemo(() => {
    if (edit.place || picked.length < 2) return null;
    const ids = new Set(picked), colors: string[] = [], tints = new Set<string>();
    let count = 0;
    for (const prop of deco.layout.props) {
      const kind = ids.has(prop.id) ? officeFurniture(prop.kind) : null;
      if (!kind) continue;
      count += 1;
      if (!kind.colors.length) continue;
      tints.add(officePropTint(prop));
      for (const hex of kind.colors) if (!colors.includes(hex)) colors.push(hex);
    }
    return count > 1 ? { count, colors, tint: tints.size === 1 ? [...tints][0] : null } : null;
  }, [deco.layout.props, picked, edit.place]);
  // 여럿을 고르면 '고른 가구' 묶음(개수 · 색 · 돌리기 · 복제 · 지우기)이 보이는 데까지만 패널을 내린다. 움직임 없이 바로.
  // (가구 고르기의 묶음을 여럿 펼쳐 두면 그 묶음이 화면 아래로 밀려나 있다.)
  const isMany = !!many;
  useEffect(() => { if (isMany) document.getElementById(SELECTED_ID)?.parentElement?.scrollIntoView({ block: 'nearest' }); }, [isMany]);
  const mine = !!selected && deco.mySeat === selected.id;
  // 직접 그린 그림 · 3D 가구에는 크기를 붙인다(그림 목록 · 손님 패널과 같게 — 여럿을 두면 어느 것인지 알게). 알림 글이 쓰는 store.placeName 은 그대로 둔다.
  const sizedName = (kind: string) => {
    const shape = officeArtShape(officeArtOfKey(kind));
    return shape ? `${store.placeName(kind)} ${shape.tw}×${shape.th}칸` : store.placeName(kind);
  };
  const name = edit.place
    ? `${sizedName(edit.place)} (놓는 중)`
    : many ? `가구 ${many.count}개`
    : selected && template ? `${sizedName(selected.kind)}${mine ? ' · 내 자리' : ''}` : '없음';
  // 이름표를 적을 자리: 놓여 있는 의자를 골랐을 때.
  const seat = !edit.place && selected && template?.seat ? selected : null;
  // 그 자리의 주인. 이름표를 따로 적지 않으면 그 사람의 이름이 뜬다.
  const owner = seat?.seat?.owner ?? NO_OWNER, ownerName = people.find((person) => person.id === owner)?.name ?? '';
  // 고를 사람들: 다른 자리를 가진 사람에게는 그렇다고 적는다(고르면 그 자리에서는 빠진다). 목록에 없는 주인(지운 계정)도 보여 준다.
  const owners = useMemo(() => {
    if (!seat || people.length === 0) return null;
    const seated = new Set(deco.layout.props.filter((prop) => prop.id !== seat.id && prop.seat?.owner).map((prop) => prop.seat!.owner));
    return [
      { value: NO_OWNER, name: '없음' },
      ...people.map((person) => ({ value: person.id, name: seated.has(person.id) ? `${person.name} (자리 있음)` : person.name })),
      ...(owner && !people.some((person) => person.id === owner) ? [{ value: owner, name: '없는 계정' }] : []),
    ];
  }, [deco.layout.props, seat, people, owner]);
  const boardPicked = edit.wallKind === 'whiteboard' || (!edit.wallKind && wallItem?.kind === 'whiteboard');
  // 놓으려는 것이 든 묶음(접혀 있어도 그 줄에 '놓는 중'이라고 보인다).
  const placing = groupOfPlace(edit.place);
  // 고른 가구가 내 책상인가(놓는 중이 아닐 때). 내 책상은 '내 책상'에서 고른 모니터 수가 배치의 값을 덮어 그려진다.
  const isMyDesk = !!desk && !!selected && !edit.place && officeMyDeskOf(deco.layout.props, deco.mySeat, store.getGrid())?.id === selected.id;
  // 옵션 줄에 눌려 보일 값: 내 책상이면 지금 화면에 그려진 값(내가 덮어 둔 것까지) — 줄과 책상이 서로 다른 말을 하지 않게.
  const optionValue = (key: string) => (
    edit.place ? officePropOption({ kind: isSet ? 'desk' : edit.place, look: edit.look }, key)
      : selected ? officePropOption(isMyDesk ? { kind: selected.kind, look: officeMyDeskLook(selected, myDesk) } : selected, key) : 0
  );
  // 모양 옵션을 골랐다. 고른 가구가 내 책상이면 '내 책상'에서 덮어 둔 그 옵션을 지운다: 덮어 둔 채로는 여기서 무엇을 골라도
  // 내 책상이 그대로라 고장처럼 보인다. 어디서 고르든 마지막에 고른 것이 보인다.
  const pickOption = (key: string, value: number) => {
    store.setOption(key, value);
    if (desk && isMyDesk) desk.dropLook(key);
  };

  if (drawing) {
    return (
      <OfficePanelFitContext.Provider value={sizing.fit}>
        <OfficePanelGrip sizing={sizing} />
        <aside className={sizing.className('office-deco office-deco--wide')} style={sizing.style} aria-label="꾸미기">
          <OfficeArtDraw
            store={store} art={art} id={drawing.id} fresh={drawing.fresh} tileRoomId={drawing.tileRoomId} note={artNote} onDone={endDrawing}
            tools={<OfficePanelSizeButton sizing={sizing} />}
          />
        </aside>
      </OfficePanelFitContext.Provider>
    );
  }

  return (
    <OfficeSettleContext.Provider value={onSettle}>
    <OfficePanelFitContext.Provider value={sizing.fit}>
    <OfficePanelGrip sizing={sizing} />
    <aside className={sizing.className('office-deco')} style={sizing.style} aria-label="꾸미기">
      <DecoHead id="office-deco-title" title="꾸미기"><OfficePanelSizeButton sizing={sizing} /></DecoHead>
      <DecoGroup id="office-deco-tool" title="도구">
        <DecoChoices label="도구" cols={2} items={TOOLS} value={tool} onPick={(next) => store.setTool(next)} />
        {/* 꾸미기를 끝내고 날씨 창을 여는 일은 받은 onWeather 하나가 한다(포커스 정리까지). 패널은 그것만 부른다. */}
        {onWeather && <button type="button" className="office-deco-btn" onClick={() => onWeather()} title="서울 현재 시각을 따라가거나 원하는 시간과 날씨를 고정해요">꾸미기를 끝내고 테라스 시간·날씨 조절</button>}
      </DecoGroup>

      {tool === 'prop' && (
        <>
          <DecoGroup id="office-deco-pick" title="가구 고르기">
            <input className="office-deco-input" type="search" aria-label="가구 검색" placeholder="가구 검색  ·  운동, 의자, 모니터…"
              value={query} onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && query) {
                  event.stopPropagation(); event.preventDefault(); setQuery('');
                } else if (event.key === 'Enter' && matches.length === 1) {
                  event.stopPropagation(); event.preventDefault(); store.choose(matches[0].value); onSettle();
                }
              }}
            />
            {keyword ? (matches.length
              ? <DecoChoices label="검색한 가구" items={matches} value={edit.place} onPick={(place) => store.choose(place)} />
              : <DecoHelp>일치하는 가구가 없어요. 다른 이름으로 검색해 보세요.</DecoHelp>)
            : <DecoDrawers>
              {catalog.map((item) => {
                const open = group === item.key, bodyId = `office-pick-${item.key}`, on = placing === item.key && !open;
                return (
                  <DecoDrawer key={item.key} id={bodyId} title={item.name} open={open} onToggle={() => store.openGroup(item.key)} note={on ? '놓는 중' : item.choices.length} noteOn={on}>
                    <DecoChoices id={bodyId} label={`${item.name} 가구`} items={item.choices} value={edit.place} onPick={(place) => store.choose(place)} />
                  </DecoDrawer>
                );
              })}
              <DecoDrawer
                id="office-pick-art" title="직접 그린 그림 · 3D 가구" open={group === OFFICE_ART_GROUP} onToggle={() => store.openGroup(OFFICE_ART_GROUP)}
                note={placing === OFFICE_ART_GROUP && group !== OFFICE_ART_GROUP ? '놓는 중' : `${artCount}/${OFFICE_MAX_ARTS}`} noteOn={placing === OFFICE_ART_GROUP && group !== OFFICE_ART_GROUP}
              >
                <OfficeArtSection id="office-pick-art" store={store} art={art} note={artNote} onDraw={(id, fresh) => setDrawing({ id, fresh })} />
              </DecoDrawer>
            </DecoDrawers>}
            {edit.place ? <DecoHelp>
              {edit.place === 'monitor' ? '책상을 누르면 모니터를 한 대 추가해요. 빈 바닥에 놓으면 이동식이에요.' : '바닥을 눌러 놓으세요.'}
              {' '}{canRotate && <><kbd>R</kbd> 회전 · </>}<kbd>Esc</kbd> 놓기 끝내기
            </DecoHelp> : !keyword && group === 'work' ? <DecoHelp>자리 세트는 책상과 의자가 마주 보게 한 번에 놓입니다.</DecoHelp>
              : <DecoHelp>가구를 고른 뒤 바닥을 누르세요. 놓인 가구는 끌어서 옮겨요.</DecoHelp>}
          </DecoGroup>

          <DecoGroup id={SELECTED_ID} title="고른 가구">
            {guest ? (
              <DecoPicked name={`${guest.name}님이 놓은 그림`}>
                <DecoActions>
                  <button type="button" className="office-deco-btn" onClick={guest.onRemove}>지우기 <kbd>Del</kbd></button>
                </DecoActions>
              </DecoPicked>
            ) : (
            <DecoPicked name={name}>
              {/* 모양 옵션: 책상의 모니터 수. 놓는 중이면 놓을 것의, 놓인 가구를 골랐으면 그 가구의 것이다. */}
              {template?.options?.map((option) => (
                <DecoRow key={option.key} label={option.name} labelId={`office-deco-option-${option.key}`}>
                  <DecoSteps labelledBy={`office-deco-option-${option.key}`} options={option.choices} value={optionValue(option.key)} onPick={(value) => pickOption(option.key, value)} />
                </DecoRow>
              ))}
              {/* 색: 그 가구에 어울리는 견본, 아무 색이나 고르는 칸, 최근에 쓴 색. 직접 그린 그림에는 없다. */}
              {template && template.colors.length > 0 && tint && (
                <DecoRow label="색">
                  <DecoColor
                    label="가구 색" swatches={template.colors} value={tint} recent={recentTints}
                    onPick={(hex) => store.pickTint(hex)} onLive={(hex) => store.pickTint(hex, { live: true })} onDone={(hex) => store.pickTint(hex, { custom: true })}
                  />
                </DecoRow>
              )}
              {/* 여럿을 골랐을 때의 색: 색을 받는 가구에만 간다. 견본은 고른 종류들의 것을 모았다. 색이 섞여 있으면 눌린 견본이 없고(mark),
                  색 칸은 견본의 첫 색을 보여 준다 — 창에서 Esc 를 누르면 그 색이 다시 오므로, 칸이 보여 주던 색(from)을 함께 넘겨 섞인 색
                  그대로 돌아가게 한다. */}
              {many && many.colors.length > 0 && (
                <DecoRow label="색">
                  <DecoColor
                    label="가구 색" swatches={many.colors} value={many.tint ?? many.colors[0]} mark={many.tint} recent={recentTints}
                    onPick={(hex) => store.pickTint(hex)} onLive={(hex) => store.pickTint(hex, { live: true, from: many.tint ?? many.colors[0] })} onDone={(hex) => store.pickTint(hex, { custom: true })}
                  />
                </DecoRow>
              )}
              {/* 자리의 주인: 그 앞의 책상을 그 사람이 꾸민다. 한 사람에 한 자리다. */}
              {seat && owners && (
                <DecoRow label="주인">
                  <DecoPick
                    key={seat.id} label="자리의 주인" value={owner} options={owners}
                    onPick={(id) => store.setSeatOwner(seat.id, id || null, id === me ? '' : people.find((person) => person.id === id)?.name ?? '')}
                  />
                </DecoRow>
              )}
              {/* 자리 이름: 의자마다 이름표를 적는다. 주인이 있는 자리는 적지 않아도 그 사람의 이름이 뜬다. */}
              {seat && (
                <DecoRow label="이름">
                  <DecoText
                    key={seat.id} label="자리 이름" value={seat.seat?.name ?? ''} max={OFFICE_SEAT_NAME_INPUT}
                    placeholder={ownerName || (mine && userName) || '이름표 없음'} onCommit={(text) => store.setSeatName(seat.id, text)}
                  />
                </DecoRow>
              )}
              {many ? (
                <DecoActions>
                  <button type="button" className="office-deco-btn" onClick={() => store.rotate()}>돌리기 <kbd>R</kbd></button>
                  <button type="button" className="office-deco-btn" onClick={() => store.duplicateSelected()}>복제 <kbd>Ctrl</kbd>+<kbd>D</kbd></button>
                  <button type="button" className="office-deco-btn" onClick={() => store.removeSelected()}>지우기 <kbd>Del</kbd></button>
                </DecoActions>
              ) : (
                <DecoActions>
                  <button type="button" className="office-deco-btn" aria-disabled={!canRotate} onClick={() => { if (canRotate) store.rotate(); }}>돌리기 <kbd>R</kbd></button>
                  <button type="button" className="office-deco-btn" aria-disabled={!selected} onClick={() => { if (selected) store.duplicateSelected(); }}>하나 더</button>
                  <button type="button" className="office-deco-btn" aria-disabled={!selected} onClick={() => { if (selected) store.removeSelected(); }}>지우기 <kbd>Del</kbd></button>
                  <button type="button" className="office-deco-btn" aria-disabled={!selected || !template?.seat || mine} onClick={() => { if (selected && template?.seat && !mine) store.makeMine(); }}>내 자리로</button>
                </DecoActions>
              )}
            </DecoPicked>
            )}
            {seat && owners && <DecoHelp>자리에 주인을 정하면 그 앞의 책상을 그 사람이 꾸밉니다. 한 사람에 한 자리입니다.</DecoHelp>}
            {seat && <DecoHelp>이름표는 &lsquo;시점&rsquo;에서 자리 이름을 켜면 걸어 다닐 때도 보입니다.</DecoHelp>}
            {/* 앉는 가구를 골랐을 때만: 어떻게 앉는지 한 줄. */}
            {selected && template?.rest && <DecoHelp>가까이 가서 <kbd>F</kbd>를 누르면 앉아요.</DecoHelp>}
            {template?.group === 'play' && <DecoHelp>꾸미기를 마치고 가까이 가서 <kbd>F</kbd>로 {template.kind === 'aquarium' ? '수족관을 열어요. 유리 너머로 지나가는 동료가 보여요.' : template.kind === 'gameboard' ? '앉아서 게임 방을 열어요.' : template.kind === 'siren' ? '사이렌을 켜세요.' : '운동을 시작하세요.'}</DecoHelp>}
          </DecoGroup>
        </>
      )}

      {(tool === 'floor' || tool === 'erase') && (
        <DecoGroup id="office-deco-floor" title={tool === 'floor' ? '바닥 깔기' : '바닥 걷어 내기'}>
          {tool === 'floor' ? (
            <>
              <DecoChoices label="바닥을 까는 방식" cols={2} items={FLOOR_MODES} value={edit.floorMode} onPick={(mode) => store.setFloorMode(mode)} />
              {edit.floorMode === 'join' ? (
                <ul className="office-deco-list">
                  <li>깔린 바닥에 닿게(겹쳐도 됩니다) 네모를 끌면 <b>그 방이 넓어집니다</b>. 사이에 벽이 생기지 않습니다.</li>
                  <li>어느 바닥에도 닿지 않으면 <b>새 방</b>이 됩니다.</li>
                  <li>두 방에 함께 닿으면 끌기 시작한 쪽 방에 붙고, 다른 방과는 벽이 남습니다.</li>
                  <li>깔린 바닥 바로 옆의 빈칸은 한 번만 눌러도 이어 붙습니다.</li>
                </ul>
              ) : (
                <ul className="office-deco-list">
                  <li>끌어 잡은 네모가 <b>벽으로 나뉜 새 방</b>이 됩니다. 깔린 바닥에 닿아 있어도 그렇습니다.</li>
                  <li>지나다니려면 &lsquo;벽&rsquo; 도구에서 문을 붙이세요.</li>
                  <li>나뉜 방은 아래 &lsquo;방&rsquo;에서 다시 합칠 수 있습니다.</li>
                </ul>
              )}
              <DecoHelp>방을 한 번 누르면 그 방이 골라집니다. 꾸미는 동안 바닥 위의 보라색 띠는 방과 방 사이의 벽입니다(낮춰 둔 것).</DecoHelp>
            </>
          ) : (
            <ul className="office-deco-list">
              <li>네모를 끌어 잡은 만큼 바닥을 걷어 냅니다.</li>
              <li>그 위의 가구와, 벽이 없어진 자리의 문·창문·보드도 함께 지워집니다.</li>
              <li>사람이 서 있는 자리는 걷어 낼 수 없습니다.</li>
            </ul>
          )}
          <DecoHelp>사무실은 가로세로 {OFFICE_MAX_EXTENT}칸까지 넓힐 수 있습니다. 지금 방 {rooms.length}개.</DecoHelp>
        </DecoGroup>
      )}

      {tool === 'wall' && (
        <DecoGroup id="office-deco-wallmode" title="벽">
          <DecoChoices label="벽에 할 일" cols={2} items={WALL_MODES} value={edit.wallMode} onPick={(mode) => store.setWallMode(mode)} />
        </DecoGroup>
      )}

      {tool === 'wall' && edit.wallMode === 'skin' && (
        <>
          <DecoGroup id="office-deco-skin" title="벽 재질">
            <DecoChoices label="벽 재질" cols={2} items={SKIN_CHOICES} value={edit.skinKind} onPick={(kind) => store.chooseSkin(kind)} />
            <DecoHelp>벽을 따라 끌면 한 칸씩 칠해집니다. 유리와 난간도 벽이라 지나갈 수는 없습니다.</DecoHelp>
          </DecoGroup>

          <DecoGroup id="office-deco-skin-selected" title="고른 벽">
            <DecoPicked name={skinLook && edit.skinSpan ? `${OFFICE_WALL_SKIN_NAMES[skinLook.kind]} ${edit.skinSpan.to - edit.skinSpan.from}칸` : '없음'}>
              {/* 유리만: 비치는 정도와 블라인드. 난간에는 없다. */}
              {skinLook && skinLook.kind !== 'rail' && (
                <>
                  <DecoRow label="비침" labelId="office-deco-skin-dim">
                    <DecoSteps labelledBy="office-deco-skin-dim" options={DIM_STEPS} value={skinLook.dim} onPick={(dim) => store.setSkinOption({ dim })} />
                  </DecoRow>
                  <DecoRow label="블라인드" labelId="office-deco-skin-blind">
                    <DecoSteps labelledBy="office-deco-skin-blind" options={BLIND_STEPS} value={skinLook.blind} onPick={(blind) => store.setSkinOption({ blind })} />
                  </DecoRow>
                </>
              )}
              <DecoActions>
                <button type="button" className="office-deco-btn" aria-disabled={!skinLook} onClick={() => { if (skinLook) store.removeSelected(); }}>보통 벽으로 <kbd>Del</kbd></button>
              </DecoActions>
            </DecoPicked>
          </DecoGroup>
        </>
      )}

      {tool === 'wall' && edit.wallMode === 'item' && (
        <>
          <DecoGroup id="office-deco-wall" title="벽에 붙일 것">
            <DecoChoices label="벽에 붙일 것" items={WALL_CHOICES} value={edit.wallKind} onPick={(kind) => store.chooseWall(kind)} />
            <DecoHelp>문은 한 칸씩, 나머지는 반 칸씩 벽을 따라 맞춰집니다.</DecoHelp>
          </DecoGroup>

          <DecoGroup id="office-deco-wall-selected" title="고른 것">
            <DecoPicked
              name={edit.wallKind ? `${OFFICE_WALL_ITEM_SHAPES[edit.wallKind].name} (붙이는 중)`
                : wallItem ? (wallItem.kind === 'whiteboard' ? officeBoardTitle('whiteboard', officeBoardNumber(wallItem.id)) : OFFICE_WALL_ITEM_SHAPES[wallItem.kind].name) : '없음'}
            >
              {/* 화이트보드의 크기: 붙이는 중이면 다음에 붙일 크기, 붙여 둔 것을 골랐으면 그 보드의 크기. */}
              {boardPicked && (
                <DecoRow label="크기">
                  <DecoSteps
                    label="화이트보드 크기" options={BOARD_SIZES}
                    value={edit.wallKind ? edit.wallSize : wallItem ? officeWhiteboardSizeOf(wallItem) : edit.wallSize} onPick={(size) => store.chooseWallSize(size)}
                  />
                </DecoRow>
              )}
              {/* 문짝: 붙이는 중이면 다음에 붙일 문의 것, 붙여 둔 문을 골랐으면 그 문의 것. */}
              {wallOf === 'door' && (
                <DecoRow label="문짝" labelId="office-deco-wall-leaf">
                  <DecoSteps labelledBy="office-deco-wall-leaf" options={LEAF_STEPS} value={edit.wallKind ? edit.wallLeaf : wallItem?.leaf ?? 'none'} onPick={(leaf) => store.chooseDoorLeaf(leaf)} />
                </DecoRow>
              )}
              {wallOf === 'window' && (
                <DecoRow label="모양" labelId="office-deco-wall-form">
                  <DecoSteps labelledBy="office-deco-wall-form" options={FORM_STEPS} value={edit.wallKind ? edit.wallForm : wallItem ? officeWindowFormOf(wallItem) : 'normal'} onPick={(form) => store.chooseWindowForm(form)} />
                </DecoRow>
              )}
              {/* 폭과 블라인드는 붙여 둔 창을 골랐을 때만. */}
              {!edit.wallKind && wallItem?.kind === 'window' && (
                <>
                  <DecoRow label="폭">
                    <DecoActions label="창의 폭">
                      <button type="button" className="office-deco-btn" aria-label="한 칸 좁게" aria-disabled={wallItem.to - wallItem.from <= OFFICE_WINDOW_MIN_WIDTH} onClick={() => store.nudgeWindowWidth(-1)}>−</button>
                      <span className="office-deco-count" aria-live="polite">{wallItem.to - wallItem.from}칸</span>
                      <button type="button" className="office-deco-btn" aria-label="한 칸 넓게" aria-disabled={wallItem.to - wallItem.from >= OFFICE_WINDOW_MAX_WIDTH} onClick={() => store.nudgeWindowWidth(1)}>+</button>
                    </DecoActions>
                  </DecoRow>
                  <DecoRow label="블라인드" labelId="office-deco-wall-blind">
                    <DecoSteps labelledBy="office-deco-wall-blind" options={BLIND_STEPS} value={wallItem.blind ?? 0} onPick={(blind) => store.setWindowBlind(blind)} />
                  </DecoRow>
                </>
              )}
              <DecoActions>
                <button type="button" className="office-deco-btn" aria-disabled={!wallItem} onClick={() => { if (wallItem) store.removeSelected(); }}>떼기 <kbd>Del</kbd></button>
              </DecoActions>
            </DecoPicked>
            {(edit.wallKind === 'whiteboard' || wallItem?.kind === 'whiteboard') && (
              <DecoHelp>1번 화이트보드는 기존 공유 화이트보드입니다. 더 붙인 보드도 다 같이 그리고 번호마다 그림이 따로 있으며, 떼어도 그림은 남습니다.</DecoHelp>
            )}
            {wallOf === 'door' && <DecoHelp>문짝은 가까이 가면 열리고 지나가면 닫힙니다. 테라스 문은 앞에서 <kbd>F</kbd>로 여닫습니다.</DecoHelp>}
          </DecoGroup>
        </>
      )}

      <DecoGroup id="office-deco-room" title="방">
        {rooms.length > 1 && (
          <select className="office-deco-select" aria-label="고른 방" value={roomIndex} onChange={(event) => store.pickRoom(Number(event.currentTarget.value))}>
            {rooms.map((item, index) => <option key={item.id} value={index}>{roomLabel(index)}{item.kind === 'terrace' ? ' · 테라스' : ''}</option>)}
          </select>
        )}
        {/* 방 이름: 사무실 화면의 제목 아래에, 내가 서 있는 방의 이름으로 뜬다. 빈 이름은 예전 이름 그대로다. */}
        <DecoRow label="이름">
          <DecoText key={room.id} label="방 이름" value={roomLabel(roomIndex)} max={OFFICE_ROOM_NAME_INPUT} onCommit={(text) => store.renameRoom(roomIndex, text)} />
        </DecoRow>
        {/* 방의 종류: 테라스는 바깥이다 — 안에서는 그 방으로 가는 문만 보이고, 나가야 방이 보인다. */}
        <DecoRow label="종류" labelId="office-deco-room-kind">
          <DecoSteps labelledBy="office-deco-room-kind" options={ROOM_KINDS} value={terrace ? 'terrace' : 'indoor'} onPick={(kind) => store.setRoomKind(roomIndex, kind === 'terrace')} />
        </DecoRow>
        {terrace && <DecoHelp>테라스는 나가야 보입니다. 실내와 떨어져 있으면 마주 보는 바깥벽에 테라스 문을 붙이세요.</DecoHelp>}
        <DecoRow label="바닥">
          <DecoColor
            label="바닥 색" swatches={OFFICE_FLOOR_SWATCHES} value={room.floor} recent={recentTints}
            onPick={(hex) => store.setRoomColor(roomIndex, 'floor', hex)}
            onLive={(hex) => store.setRoomColor(roomIndex, 'floor', hex, true, true)} onDone={(hex) => store.setRoomColor(roomIndex, 'floor', hex, false, true)}
          />
        </DecoRow>
        <DecoRow label="벽">
          <DecoColor
            label="벽 색" swatches={OFFICE_WALL_SWATCHES} value={room.wall} recent={recentTints}
            onPick={(hex) => store.setRoomColor(roomIndex, 'wall', hex)}
            onLive={(hex) => store.setRoomColor(roomIndex, 'wall', hex, true, true)} onDone={(hex) => store.setRoomColor(roomIndex, 'wall', hex, false, true)}
          />
        </DecoRow>
        <OfficeFloorSection store={store} art={art} roomIndex={roomIndex} onDraw={(id, fresh, tileRoomId) => setDrawing({ id, fresh, tileRoomId })} />
        {/* 벽으로 나뉜 옆방을 이 방에 합쳐 넣는다. 맞닿은 방이 있을 때만 보인다. */}
        {neighbors.length > 0 && (
          <div className="office-deco-merge">
            <span id="office-deco-merge">옆방과 합치기</span>
            <div className="office-deco-row" role="group" aria-labelledby="office-deco-merge">
              {neighbors.map((index) => (
                <button key={rooms[index].id} type="button" className="office-deco-btn" onClick={() => store.mergeRoom(index)}>{roomLabel(index)} 합치기</button>
              ))}
            </div>
            <DecoHelp>사이 벽이 없어지고 &lsquo;{roomLabel(roomIndex)}&rsquo;의 이름과 색을 따릅니다. 그 벽에 붙인 문과 보드는 함께 떼어집니다.</DecoHelp>
          </div>
        )}
      </DecoGroup>

      <DecoGroup id="office-deco-layout" title="배치">
        <DecoActions>
          <button type="button" className="office-deco-btn" aria-disabled={!canUndo} onClick={() => { if (canUndo) store.undo(); }}>되돌리기</button>
          <button type="button" className="office-deco-btn" aria-disabled={!canRedo} onClick={() => { if (canRedo) store.redo(); }}>다시 하기</button>
          <button type="button" className="office-deco-btn" onClick={() => store.reset()}>처음 배치로</button>
        </DecoActions>
        {note && <p className="office-deco-note" role="alert">{note}</p>}
        <DecoHelp>방 모양과 이름, 배치, 색과 바닥 무늬는 바꿀 때마다 이 PC에 저장됩니다.</DecoHelp>
      </DecoGroup>

      <DecoGroup id="office-deco-keys" title="조작">
        <dl className="office-deco-keys">
          {tool === 'prop' && (
            <>
              <dt>놓기</dt><dd>가구를 고른 뒤 바닥 누르기</dd>
              <dt>옮기기</dt><dd>놓인 가구를 끌기. 반 칸씩 맞춰집니다</dd>
              <dt>여러 개</dt><dd>빈 바닥 끌기 · <kbd>Shift</kbd>+누르기 · <kbd>Ctrl</kbd>+<kbd>A</kbd></dd>
              <dt>함께 옮기기</dt><dd>고른 것 끌기 · 방향키</dd>
              <dt>복제</dt><dd><kbd>Ctrl</kbd>+<kbd>D</kbd></dd>
              <dt>돌리기</dt><dd><kbd>R</kbd></dd>
              <dt>지우기</dt><dd><kbd>Delete</kbd></dd>
            </>
          )}
          {tool === 'floor' && (
            <>
              <dt>깔기</dt><dd>네모 끌기</dd>
              <dt>한 칸만</dt><dd>깔린 바닥 옆 빈칸 누르기</dd>
              <dt>방 고르기</dt><dd>방을 한 번 누르기</dd>
            </>
          )}
          {tool === 'erase' && (
            <>
              <dt>걷어 내기</dt><dd>네모를 끌어 잡기</dd>
            </>
          )}
          {tool === 'wall' && edit.wallMode === 'item' && (
            <>
              <dt>붙이기</dt><dd>고른 뒤 벽 누르기</dd>
              <dt>옮기기</dt><dd>붙인 것을 끌기</dd>
              <dt>떼기</dt><dd><kbd>Delete</kbd></dd>
            </>
          )}
          {tool === 'wall' && edit.wallMode === 'skin' && (
            <>
              <dt>칠하기</dt><dd>재질을 고른 뒤 벽을 따라 끌기</dd>
              <dt>고르기</dt><dd>칠한 벽 누르기</dd>
              <dt>보통 벽으로</dt><dd><kbd>Delete</kbd></dd>
            </>
          )}
          <dt>패널 크기</dt><dd>&lsquo;크게 보기&rsquo; · 왼쪽 가장자리 끌기</dd>
          <dt>그만두기</dt><dd><kbd>Esc</kbd></dd>
          <dt>돌려 보기</dt><dd><kbd>Q</kbd> · <kbd>E</kbd></dd>
          <dt>전체 보기</dt><dd>마우스 휠로 물러나기</dd>
          <dt>되돌리기</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> · 다시 하기 <kbd>Ctrl</kbd>+<kbd>Y</kbd></dd>
        </dl>
      </DecoGroup>
    </aside>
    </OfficePanelFitContext.Provider>
    </OfficeSettleContext.Provider>
  );
}
