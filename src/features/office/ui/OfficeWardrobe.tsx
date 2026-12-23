/**
 * 옷장 — 내 캐릭터의 네 장(앞 · 뒤 · 왼쪽 · 오른쪽)을 한 벌로 이 PC 에 보관한다(계정마다, 사무실의 그림 파일과 따로). v1.170.0 부터 계정 맞추기
 * (domain/officeKitSync.ts)가 그 글을 계정에도 한 벌 올리고 다른 PC 의 옷과 합친다 — 열쇠와 모양은 그대로다.
 *
 * 입기 · 기본 캐릭터로 · 밑그림처럼 지금 모습을 덮는 일은 먼저 지금 모습을 옷장에 '자동 보관'한다(protect). 보관하지 못하면 덮지 않고
 * 누른 단추 곁에 까닭과 '그래도 바꾸기'를 보인다(why — 그 단추를 가진 쪽이 보인다). 그래도 바꾸면 지금 모습은 그림판의 되돌리기에만
 * 남는다(패널을 닫으면 사라진다).
 * 자동 보관한 옷은 없어도 되는 표시 auto 로 가른다(이름으로 가르지 않는다 — 사람이 같은 이름을 붙일 수 있다). 저절로 지우지 않는다:
 * 그 모습의 하나뿐인 사본일 수 있다. 접힌 '자동 보관' 묶음에 모아 두고, '자동 보관 정리'는 같은 단추를 한 번 더 눌러야 지운다.
 * 옛 버전은 auto 를 모르고 버린 채 읽는다(그 버전이 옷장을 다시 쓰면 표시만 빠진다 — 옷은 그대로다).
 * 액팅은 옷마다 한 벌이다: 옷을 갈아입으면 그 옷의 벌로 바뀌고, 옷장의 옷을 고쳐 새 이름으로 넣으면 색을 맞춘 새 벌이 생긴다
 * (domain/officeActsBook.ts). 옷을 지워도 그 옷의 동작은 지우지 않는다(동작 탭의 크기 막대 곁에서 직접 지운다).
 */
import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ChevronDown, Shirt } from 'lucide-react';
import { OFFICE_AVATAR_POSES, OFFICE_SAVED_ART, officeBytesToBase64 } from '@/shared/officeArt';
import type { OfficeSavedArt, OfficeSavedAvatar } from '@/shared/officeArt';
import { officeActs } from '../domain/officeActsBook';
import { officeArtLibraryFromSaved } from '../domain/officeArtStore';
import { closetFromAccount } from '../domain/officeKitLocal';
import { officeClosetRead } from '../domain/officeKitMerge';
import type { OfficeArtStore } from '../domain/officeArtStore';
import type { OfficePixelEditor } from '../domain/officePixelEditor';
import { officeArtShown } from '../domain/officeSprite';
import type { OfficeArt } from '../domain/officeSprite';
import { OfficeKitAsk, useOfficeKitLine } from './OfficeKitNote';
import { OfficePixelThumb } from './OfficePixelPane';
import './office-wardrobe.css';

/** 옷장은 사무실의 원래 저장 파일과 분리한다. 편집기가 바꾸는 배열을 보관하지 않는다. auto: 입기 · 기본으로 · 밑그림 전에 저절로 넣은 것. */
type Outfit = { name: string; avatar: OfficeSavedAvatar; auto?: true };
type Closet = { raw: string | null; items: Outfit[]; blocked?: boolean };
const file = (avatar: OfficeSavedAvatar): OfficeSavedArt => ({ version: OFFICE_SAVED_ART.version, avatar, arts: [], colors: [] });

const artOf = (item: Outfit): OfficeArt | null => officeArtLibraryFromSaved(file(item.avatar)).avatar ?? null;

/** 보관하지 못한 까닭(누른 단추 곁에 보인다). */
export const OFFICE_WARDROBE_BLOCKED = '옷장을 읽지 못해 지금 모습을 옷장에 보관하지 못했어요.';
export const OFFICE_WARDROBE_RELOADED = '다른 창에서 옷장을 바꿔 새 목록을 읽었어요. 한 번 더 누르면 보관하고 바꿔요.';
export const OFFICE_WARDROBE_WRITE = '옷장에 저장하지 못했어요. 이 PC의 저장 공간이 모자랄 수 있어요 — 안 쓰는 옷을 지운 뒤 다시 눌러 주세요.';
/** 지우기를 한 번 누른 것이 '자동 보관 정리'일 때의 표시(옷 이름과 겹치지 않는다 — 옷 이름은 앞뒤 빈칸을 떼고 적는다). */
const AUTO = ' 자동 보관 정리 ';
/** 보관하지 못한 채 바꿀 때의 약속. */
export const OFFICE_WARDROBE_FORCE_NOTE = '그래도 바꾸면 지금 모습은 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.';

function snapshot(art: OfficeArt): OfficeSavedAvatar {
  const avatar = {} as OfficeSavedAvatar;
  for (const dir of OFFICE_AVATAR_POSES) avatar[dir] = officeBytesToBase64(art[dir].data);
  return avatar;
}

/**
 * 저장된 옷장 글을 읽는다. 모양이 틀리면 throw. auto 는 꼭 true 일 때만 남긴다(다른 값 · 모르는 칸은 버린다).
 * 읽기의 본체는 계정 맞추기와 같은 것(domain/officeKitMerge.ts 의 officeClosetRead)이다 — 둘이 다르게 읽으면 맞추기가 옷장을 '읽지 못함'으로 본다.
 */
export function officeReadCloset(raw: string): Outfit[] {
  return officeClosetRead(raw);
}

function readCloset(key: string): Closet {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { raw, items: [] };
    return { raw, items: officeReadCloset(raw) };
  } catch {
    // 읽지 못한 옷장을 빈 목록으로 덮어쓰지 않는다.
    return { raw: null, items: [], blocked: true };
  }
}

/**
 * 옷을 갈아입는다(입기 · 기본 캐릭터로 — 그림판의 그림을 바꾸기 바로 앞에 부른다): 액팅도 그 옷의 벌로 바뀐다. 지금 옷에는 그린 동작이 있는데
 * 그 옷에는 없으면 그렇게 알리는 한마디를, 아니면 빈 글을 돌려준다. before: 갈아입기 전의 모습(지금 그림판의 그림).
 */
export function officeWearOutfit(next: OfficeArt, before: OfficeArt, name: string): string {
  const had = officeActs.drawnFor(before).length > 0 || !!officeActs.getState().outfits.find((one) => one.id === officeActs.getState().outfit)?.drawn.length;
  const bare = had && officeActs.drawnFor(next).length === 0;
  officeActs.wear(next, before, name);
  return bare ? '이 옷에는 그린 동작이 없어요. 다른 옷의 동작을 색 맞춰 가져올 수 있어요.' : '';
}

/** 옷을 갈아입는 일(입기 · 기본 캐릭터로)에 붙이는 그림판의 이름표: 그 일을 되돌리면 동작도 따라 무른다(ui/OfficeCharPanel.tsx). */
export const OFFICE_OUTFIT_MARK = 'outfit';

function OutfitPreview({ avatar }: { avatar: OfficeSavedAvatar }) {
  const shown = useMemo(() => {
    const art = officeArtLibraryFromSaved(file(avatar)).avatar;
    return art && officeArtShown(art);
  }, [avatar]);
  return (
    <div className="office-wardrobe-preview" role="img" aria-label="앞, 뒤, 왼쪽, 오른쪽 모습">
      {shown && OFFICE_AVATAR_POSES.map((dir) => (
        <OfficePixelThumb key={dir} pixels={shown[dir]} rev={0} scale={1} className="office-px-walk" />
      ))}
    </div>
  );
}

/** protect: 지금 모습을 자동 보관한다(이미 같은 옷이 있으면 그대로 true). why: 마지막으로 보관하지 못한 까닭. */
export interface OfficeWardrobeHandle { protect: (name: string) => boolean; why?: () => string }

export const OfficeWardrobe = memo(forwardRef<OfficeWardrobeHandle, {
  userId: string; art: OfficeArtStore; editor: OfficePixelEditor;
  /** 옷을 갈아입었다. bare: 앞 옷에는 그린 동작이 있는데 이 옷에는 없다. */
  onWorn?: (bare: boolean) => void;
}>(function OfficeWardrobe({ userId, art, editor, onWorn }, ref) {
  const key = 'bflow:baeside:wardrobe:v1:' + userId;
  const [closet, setCloset] = useState(() => readCloset(key));
  // 계정 맞추기가 다른 PC 의 옷을 이 PC 의 옷장에 합쳐 적었다(v1.170.0 — domain/officeKitSync.ts): 새 목록을 읽는다.
  useEffect(() => closetFromAccount(userId, () => setCloset(readCloset(key))), [userId, key]);
  const kit = useOfficeKitLine('closet');
  const [open, setOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [edit, setEdit] = useState<{ name: string; value: string } | null>(null);
  // 지우기를 한 번 누른 옷('' 이면 없음, 자동 보관 정리는 AUTO). 한 번 더 누르면 지운다. 다른 데로 가면 풀린다.
  const [doomed, setDoomed] = useState('');
  // 입기를 눌렀지만 지금 모습을 보관하지 못한 옷과 그 까닭.
  const [stuck, setStuck] = useState<{ name: string; why: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const lastWhy = useRef('');
  const { items } = closet;
  const named = items.filter((item) => !item.auto), autos = items.filter((item) => item.auto);

  const fail = (message: string, quiet: boolean) => {
    lastWhy.current = message;
    if (!quiet) { setNotice(''); setError(message); }
    return false;
  };
  /** quiet: 실패를 옷장 아래에 띄우지 않는다(누른 단추 곁에 보이는 쪽 — protect). */
  const save = (next: Outfit[], message: string, quiet = false) => {
    if (closet.blocked) return fail(OFFICE_WARDROBE_BLOCKED, quiet);
    try {
      // 두 창이 열려 있어도 나중에 연 창의 옷을 지우지 않도록 한다.
      if (localStorage.getItem(key) !== closet.raw) {
        setCloset(readCloset(key));
        setEdit(null);
        setDoomed('');
        return fail(quiet ? OFFICE_WARDROBE_RELOADED : '다른 창에서 옷장을 바꿨어요. 새 목록을 확인하고 다시 눌러 주세요.', quiet);
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(key, raw);
      setCloset({ raw, items: next });
      setError('');
      setNotice(message);
      return true;
    } catch {
      return fail(OFFICE_WARDROBE_WRITE, quiet);
    }
  };

  // 입기 · 기본으로 · 밑그림 직전의 네 장을 자동 보관한다. 보관에 실패하면 그림판도 그대로 둔다(그래도 바꿀지는 누른 쪽이 묻는다).
  function protect(label: string) {
    const avatar = snapshot(art.getState().avatar);
    if (items.some((item) => OFFICE_AVATAR_POSES.every((dir) => avatar[dir] === item.avatar[dir]))) return true;
    let name = label;
    for (let n = 2; items.some((item) => item.name === name); n++) name = label + ' ' + n;
    if (!save([{ name, avatar, auto: true }, ...items], '지금 모습을 ‘' + name + '’ 이름으로 자동 보관했어요.', true)) return false;
    officeActs.kept(art.getState().avatar);
    return true;
  }
  useImperativeHandle(ref, () => ({ protect, why: () => lastWhy.current }));

  const submit = (value: string, from?: string) => {
    if (closet.blocked) return fail('옷장을 읽지 못해 지금은 옷장에 넣을 수 없어요.', false);
    const name = value.trim().normalize('NFC');
    if (!name) return fail('옷 이름을 입력해 주세요.', false);
    if (items.some((item) => item.name === name && item.name !== from)) return fail('같은 이름의 옷이 있어요. 다른 이름으로 넣어 주세요.', false);
    if (from) {
      // 이름을 붙이면 자동 보관이 아니라 내 옷이다.
      if (save(items.map((item) => item.name === from ? { name, avatar: item.avatar } : item), '옷 이름을 바꿨어요.')) {
        setEdit(null);
        const renamed = artOf(items.find((item) => item.name === from)!);
        if (renamed) officeActs.renamed(renamed, name);
      }
    } else {
      const avatar = snapshot(art.getState().avatar);
      const said = '앞 · 뒤 · 왼쪽 · 오른쪽을 한 벌로 옷장에 넣었어요.';
      if (save([{ name, avatar }, ...items], said)) {
        setDraft('');
        officeActs.added(art.getState().avatar, name, named.flatMap((item) => artOf(item) ?? []), (copied) => {
          if (copied) setNotice(said + ' 그려 둔 동작도 색을 맞춰 이 옷의 것으로 따로 복사했어요.');
        });
      }
    }
    return true;
  };
  const wear = (item: Outfit, force = false) => {
    const avatar = artOf(item);
    if (!avatar) return;
    setEdit(null);
    setDoomed('');
    if (!force && !protect('갈아입기 전')) { setStuck({ name: item.name, why: lastWhy.current }); return; }
    setStuck(null);
    const follow = officeWearOutfit(avatar, art.getState().avatar, item.name);
    editor.replaceAll(avatar, force ? '옷을 입었어요. 지금 모습은 옷장에 없어요 — 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요.' : '옷을 입었어요. 되돌리기로 취소할 수 있어요.', OFFICE_OUTFIT_MARK);
    setError('');
    setNotice('‘' + item.name + '’ 옷을 입었어요.' + (follow ? ' ' + follow : ''));
    onWorn?.(!!follow);
  };
  const remove = (item: Outfit) => {
    if (doomed !== item.name) { setDoomed(item.name); setEdit(null); return; }
    setDoomed('');
    save(items.filter((other) => other !== item), '옷장에서 지웠어요. 입고 있는 모습은 그대로예요.');
  };
  const tidy = () => {
    if (!autos.length) return;
    if (doomed !== AUTO) { setDoomed(AUTO); setEdit(null); return; }
    setDoomed('');
    if (save(items.filter((item) => !item.auto), `자동 보관한 옷 ${autos.length}벌을 지웠어요. 입고 있는 모습은 그대로예요.`)) setAutoOpen(false);
  };
  const release = (name: string) => () => setDoomed((was) => (was === name ? '' : was));

  const row = (item: Outfit) => (
    <li key={item.name} aria-label={item.name}>
      {edit?.name === item.name ? (
        <form className="office-wardrobe-form" onSubmit={(event) => { event.preventDefault(); submit(edit.value, item.name); }}>
          <input autoFocus aria-label="새 옷 이름" className="office-deco-input" value={edit.value}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setEdit({ ...edit, value: event.target.value })}
            onKeyDown={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) setEdit(null); }} />
          <button type="submit" className="office-deco-btn">이름 저장</button>
          <button type="button" className="office-deco-btn" onClick={() => setEdit(null)}>그만두기</button>
        </form>
      ) : (
        <>
          <OutfitPreview avatar={item.avatar} />
          <div className="office-wardrobe-actions">
            <b title={item.name}>{item.name}</b>
            <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => wear(item)}>입기</button>
            <button type="button" className="office-deco-btn" onClick={() => { setEdit({ name: item.name, value: item.name }); setDoomed(''); }}>이름 바꾸기</button>
            <button type="button" className="office-deco-btn office-wardrobe-remove" aria-pressed={doomed === item.name}
              onClick={() => remove(item)} onBlur={release(item.name)}>{doomed === item.name ? '한 번 더 누르면 지워요' : '지우기'}</button>
            {doomed === item.name && <p className="office-deco-note" role="alert">이 옷을 옷장에서 지워요. 입고 있는 모습은 그대로예요. 되돌릴 수 없어요.</p>}
            {stuck?.name === item.name && (
              <>
                <p className="office-deco-note" role="alert">{stuck.why} {OFFICE_WARDROBE_FORCE_NOTE}</p>
                <button type="button" className="office-deco-btn" onClick={() => wear(item, true)}>그래도 바꾸기</button>
              </>
            )}
          </div>
        </>
      )}
    </li>
  );

  return (
    <div className="office-wardrobe" data-office-keys="">
      <button type="button" className="office-deco-btn office-wardrobe-toggle" aria-expanded={open}
        aria-controls="office-wardrobe-list" aria-label="옷장" onClick={() => setOpen(!open)}>
        <Shirt size={15} aria-hidden /><b>옷장</b>
        <span>{items.length > 0 ? items.length + '벌' : '옷장 열기'}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      <div id="office-wardrobe-list" hidden={!open}>
        <form className="office-wardrobe-form" onSubmit={(event) => { event.preventDefault(); submit(draft); }}>
          <input className="office-deco-input" value={draft} aria-label="옷 이름" placeholder="옷 이름 · 예) 월요일 후드"
            onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" className="office-deco-btn office-deco-btn--main" aria-disabled={closet.blocked}>옷장에 넣기</button>
        </form>
        <p className="office-deco-help">지금 모습(앞 · 뒤 · 왼쪽 · 오른쪽)을 이 PC에 한 벌로 넣어 둬요. 입기 · 기본 캐릭터로 · 밑그림 전의 모습은 ‘자동 보관’에 저절로 들어가요. {kit}</p>
        <OfficeKitAsk part="closet" />
        {notice && <p role="status">{notice}</p>}
        <ul className="office-wardrobe-list">
          {open && named.map(row)}
        </ul>
        {open && autos.length > 0 && (
          <div className="office-wardrobe-auto">
            <button type="button" className="office-deco-btn office-wardrobe-auto-toggle" aria-expanded={autoOpen} onClick={() => setAutoOpen(!autoOpen)}>
              자동 보관 <span>{autos.length}벌</span><ChevronDown size={13} aria-hidden />
            </button>
            {autoOpen && (
              <>
                <ul className="office-wardrobe-list">{autos.map(row)}</ul>
                <button type="button" className="office-deco-btn office-wardrobe-remove" aria-pressed={doomed === AUTO}
                  onClick={tidy} onBlur={release(AUTO)}>{doomed === AUTO ? '한 번 더 누르면 지워요' : '자동 보관 정리'}</button>
                {doomed === AUTO && <p className="office-deco-note" role="alert">자동 보관한 옷 {autos.length}벌을 모두 지워요. 이름을 붙인 옷과 입고 있는 모습은 그대로예요. 되돌릴 수 없어요.</p>}
              </>
            )}
          </div>
        )}
      </div>
      {(closet.blocked || error) && <p role="alert" className="office-deco-note">{closet.blocked ? '옷장을 읽지 못했어요. 저장된 옷은 그대로 두었어요 — 그래서 지금은 옷장에 넣거나 자동 보관할 수 없어요.' : error}</p>}
    </div>
  );
}));
