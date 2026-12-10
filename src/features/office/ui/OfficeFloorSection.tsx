/**
 * 꾸미기 패널 '방' 묶음의 바닥 무늬 — 고른 방의 무늬를 고르고(나무 널 · 민무늬 · 체크 · 큰 타일 · 작은 타일 · 헤링본 · 카펫 ·
 * 직접 그린 타일) 둘째 색과 크기를 다듬는다. 평소에는 한 줄로 접혀 있다(지금 무늬의 견본과 이름) — 패널이 길어지지 않게.
 *
 * 견본은 장면과 같은 함수(domain/officeFloorArt.ts 의 officeFloorLook)로 그린다: 고른 방의 바탕색으로 그린, 바닥에 깔릴 그 그림이다.
 * 직접 그린 타일은 '직접 그린 그림'의 바닥 그림(바닥에 깔기)이다 — 같은 그림을 러그처럼 한 장 놓을 수도, 방 바닥에 이어 깔 수도 있다.
 * 상태는 OfficeDecoStore 가 쥔다(setRoomPattern). OfficeTilePreview 는 타일을 그리는 동안 이어 붙인 모습을 보여 준다(OfficeArtDraw).
 */
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import type { OfficeFloorPattern, OfficeFloorPatternKind, OfficeFloorPatternSize, OfficeRoom } from '@/shared/officeLayout';
import { OFFICE_ART_LIMIT_NOTE, OFFICE_ART_LOCKED_NOTE } from '../domain/officeArtStore';
import type { OfficeArtPiece, OfficeArtStore } from '../domain/officeArtStore';
import type { OfficeDecoStore } from '../domain/officeDecoStore';
import {
  OFFICE_FLOOR_PATTERNS, OFFICE_FLOOR_PATTERN_ORDER, OFFICE_FLOOR_SIZE_NAMES, officeFloorLook, officeFloorPatternOf, officeFloorSecondOf, officeFloorSwatch,
} from '../domain/officeFloorArt';
import { officePixelsBlank } from '../domain/officePixelEdit';
import type { OfficePixels } from '../domain/officePixels';
import { ColorPick, officeRoveKeys, useOfficeSettle } from './OfficeDecoBits';
import { OfficePixelThumb } from './OfficePixelPane';

/**
 * 견본의 크기(점). 한 칸이 32점이니 가로 두 칸 · 세로 한 칸 남짓이 보인다 — 큰 타일 한 장, 체크 두 칸, 헤링본 두 묶음이 들어가
 * 무늬가 무엇인지 알아볼 수 있는 가장 작은 크기다. 줄이지 않고 점 그대로 그린다.
 */
const SW_W = 64, SW_H = 40;
const SIZES: readonly OfficeFloorPatternSize[] = [1, 2, 3];
/** 무늬 견본은 한 줄에 세 개. 위 · 아래 방향키가 한 줄씩 옮긴다(office.css 의 .office-floor-grid 와 같은 수). */
const COLS = 3;

type Floor = Pick<OfficeRoom, 'floor' | 'pattern'>;
type ArtLookup = (id: string) => OfficePixels | null;

/** 바닥에 깔릴 그림의 견본. rev 는 직접 그린 그림이 고쳐질 때마다 오른다. */
function FloorSwatch({ room, lookup, rev, w = SW_W, h = SW_H }: { room: Floor; lookup: ArtLookup; rev: number; w?: number; h?: number }) {
  const { floor, pattern } = room;
  const pixels = useMemo(() => {
    // 그림의 모서리(네 장이 만나는 곳)를 견본의 한가운데에 둔다: 어떤 크기로 다듬어도 줄눈 · 칸의 경계가 견본 안에 보인다.
    return officeFloorSwatch(officeFloorLook({ floor, pattern }, lookup), w, h, -(w >> 1), -(h >> 1));
    // rev: 그림판은 같은 것을 고쳐 쓰므로 판이 바뀐 것은 번호로 안다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floor, pattern?.kind, pattern?.second, pattern?.size, pattern?.art, lookup, rev, w, h]);
  return <OfficePixelThumb pixels={pixels} rev={rev} scale={1} />;
}

/**
 * 타일을 그리는 동안: 그 그림을 가로세로로 이어 붙인 모습(작은 타일은 3×3, 큰 타일은 2×2). 빈 점은 방의 바닥색으로 채워 보인다 —
 * 바닥에 깔리는 그대로다. 이음매가 맞는지 그리면서 본다.
 */
export function OfficeTilePreview({ piece, floor, rev }: { piece: OfficeArtPiece; floor: string; rev: number }) {
  const times = Math.max(piece.pixels.w, piece.pixels.h) > 32 ? 2 : 3;
  const pixels = useMemo(() => {
    const look = officeFloorLook({ floor, pattern: { kind: 'art', art: piece.id } }, () => piece.pixels);
    return officeFloorSwatch(look, piece.pixels.w * times, piece.pixels.h * times);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece, floor, times, rev]);
  return (
    <div className="office-floor-tiled">
      <OfficePixelThumb pixels={pixels} rev={rev} scale={1} />
      <span>이어 붙인 모습 · {times}×{times}장</span>
    </div>
  );
}

export function OfficeFloorSection({ store, art, roomIndex, onDraw }: {
  store: OfficeDecoStore; art: OfficeArtStore; roomIndex: number;
  /**
   * 타일을 그리러 간다(fresh: 방금 만든 빈 그림). 다 그리면 이 방에 깐다. 방은 번호가 아니라 id 로 넘긴다 — 그리는 동안에도
   * 무대는 꾸미기 입력을 받아서(걷어 내기 · 되돌리기) 방의 순서가 바뀔 수 있다.
   */
  onDraw: (id: string, fresh: boolean, tileRoomId: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { deco } = useSyncExternalStore(store.subscribe, store.getState);
  const { arts, rev } = useSyncExternalStore(art.subscribe, art.getState);
  const settle = useOfficeSettle();
  const room = deco.layout.rooms[roomIndex];
  // 깔 수 있는 타일: 바닥 그림 가운데 무엇이라도 그려진 것.
  const tiles = useMemo(() => arts.filter((piece) => piece.kind === 'floor' && !officePixelsBlank(piece.pixels)), [arts, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookup = useMemo<ArtLookup>(() => (artId) => art.piece(artId)?.pixels ?? null, [art]);
  if (!room) return null;

  const saved = officeFloorPatternOf(room);
  // 그림 무늬인데 그 그림이 없으면(지웠거나 못 읽은 날) 바닥은 나무 널로 보인다. 패널도 그렇게 보여 준다.
  const pattern: OfficeFloorPattern = saved.kind === 'art' && !tiles.some((piece) => piece.id === saved.art) ? { kind: 'wood' } : saved;
  const info = OFFICE_FLOOR_PATTERNS[pattern.kind];
  const second = officeFloorSecondOf({ floor: room.floor, pattern });
  const shown: Floor = { floor: room.floor, pattern };

  /** 견본 칸에 그릴 모습: 지금 무늬의 칸은 다듬은 그대로, 다른 칸은 그 무늬의 처음 모습. */
  const sample = (kind: OfficeFloorPatternKind): Floor => {
    if (kind === pattern.kind) return shown;
    if (kind !== 'art') return { floor: room.floor, pattern: { kind } };
    return tiles.length ? { floor: room.floor, pattern: { kind: 'art', art: tiles[0].id } } : { floor: room.floor, pattern: { kind: 'plain' } };
  };
  const draw = (cells: 1 | 2) => {
    const piece = art.createArt('floor', cells, cells);
    if (!piece) { store.note(art.writable ? OFFICE_ART_LIMIT_NOTE : OFFICE_ART_LOCKED_NOTE); return; }
    onDraw(piece.id, true, room.id);
  };
  const pick = (kind: OfficeFloorPatternKind) => {
    if (kind !== 'art') { store.setRoomPattern(roomIndex, { kind }); return; }
    if (pattern.kind === 'art') return;
    // 그려 둔 타일이 있으면 그것을 깔고, 없으면 그리러 간다.
    if (tiles.length) store.setRoomPattern(roomIndex, { kind: 'art', art: tiles[0].id });
    else draw(1);
  };

  return (
    <div className="office-floor">
      <div className="office-floor-head">
        <span id={`${id}-label`}>무늬</span>
        <button type="button" className="office-floor-toggle" aria-expanded={open} aria-controls={`${id}-body`} aria-labelledby={`${id}-label ${id}-name`} onClick={() => setOpen(!open)}>
          <FloorSwatch room={shown} lookup={lookup} rev={rev} w={40} h={20} />
          <b id={`${id}-name`}>{info.name}</b>
          <span>{open ? '접기' : '바꾸기'}</span>
        </button>
      </div>
      {open && (
        <div id={`${id}-body`} className="office-floor-body">
          <div className="office-floor-grid" role="group" aria-label="바닥 무늬" onKeyDown={(event) => officeRoveKeys(event, COLS)}>
            {OFFICE_FLOOR_PATTERN_ORDER.map((kind) => (
              <button
                key={kind} type="button" className="office-floor-sw" aria-pressed={pattern.kind === kind}
                onClick={(event) => { pick(kind); settle(event); }}
              >
                <FloorSwatch room={sample(kind)} lookup={lookup} rev={rev} />
                <span>{kind === 'art' ? '직접 그리기' : OFFICE_FLOOR_PATTERNS[kind].name}</span>
              </button>
            ))}
          </div>

          {info.second && (
            <div className="office-floor-tune">
              <span>{info.second} 색</span>
              <div className="office-deco-row">
                <ColorPick
                  label={`${info.second} 색 직접 고르기`} value={second}
                  onLive={(hex) => store.setRoomPattern(roomIndex, { second: hex }, true)} onDone={(hex) => store.setRoomPattern(roomIndex, { second: hex })}
                />
                <button
                  type="button" className="office-deco-btn" aria-disabled={pattern.second === undefined}
                  onClick={(event) => { if (pattern.second !== undefined) store.setRoomPattern(roomIndex, { second: null }); settle(event); }}
                >
                  바닥색에 맞추기
                </button>
              </div>
            </div>
          )}
          {info.sized && (
            <div className="office-floor-tune">
              <span id={`${id}-size`}>크기</span>
              <div className="office-deco-row" role="group" aria-labelledby={`${id}-size`} onKeyDown={(event) => officeRoveKeys(event)}>
                {SIZES.map((size) => (
                  <button
                    key={size} type="button" className="office-deco-btn" aria-pressed={(pattern.size ?? 2) === size}
                    onClick={(event) => { store.setRoomPattern(roomIndex, { size }); settle(event); }}
                  >
                    {OFFICE_FLOOR_SIZE_NAMES[size]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {pattern.kind === 'art' && (
            <div className="office-floor-tiles">
              <span id={`${id}-tiles`}>그린 타일</span>
              <div className="office-deco-row" role="group" aria-labelledby={`${id}-tiles`} onKeyDown={(event) => officeRoveKeys(event)}>
                {tiles.map((piece, index) => (
                  <button
                    key={piece.id} type="button" className="office-floor-tile" aria-pressed={pattern.art === piece.id} aria-label={`그린 타일 ${index + 1} (${piece.tw}×${piece.th}칸)`}
                    onClick={(event) => { store.setRoomPattern(roomIndex, { kind: 'art', art: piece.id }); settle(event); }}
                  >
                    <OfficePixelThumb pixels={piece.pixels} rev={rev} scale={Math.max(piece.pixels.w, piece.pixels.h) > 32 ? 0.5 : 1} />
                  </button>
                ))}
              </div>
              <div className="office-deco-row">
                <button type="button" className="office-deco-btn" onClick={() => { if (pattern.art) onDraw(pattern.art, false, room.id); }}>고치기</button>
                <button type="button" className="office-deco-btn" onClick={() => draw(1)}>새 타일 1칸</button>
                <button type="button" className="office-deco-btn" onClick={() => draw(2)}>새 타일 2칸</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
