import { forwardRef, memo, useImperativeHandle, useMemo, useState } from 'react';
import { ChevronDown, Shirt } from 'lucide-react';
import { OFFICE_AVATAR_POSES, OFFICE_SAVED_ART, officeBytesToBase64, parseOfficeSavedArt } from '@/shared/officeArt';
import type { OfficeSavedArt, OfficeSavedAvatar } from '@/shared/officeArt';
import { officeArtLibraryFromSaved } from '../domain/officeArtStore';
import type { OfficeArtStore } from '../domain/officeArtStore';
import type { OfficePixelEditor } from '../domain/officePixelEditor';
import { officeArtShown } from '../domain/officeSprite';
import type { OfficeArt } from '../domain/officeSprite';
import { OfficePixelThumb } from './OfficePixelPane';
import './office-wardrobe.css';

/** 옷장은 사무실의 원래 저장 파일과 분리한다. 편집기가 바꾸는 배열을 보관하지 않는다. */
type Outfit = { name: string; avatar: OfficeSavedAvatar };
type Closet = { raw: string | null; items: Outfit[]; blocked?: boolean };
const file = (avatar: OfficeSavedAvatar): OfficeSavedArt => ({ version: OFFICE_SAVED_ART.version, avatar, arts: [], colors: [] });

function snapshot(art: OfficeArt): OfficeSavedAvatar {
  const avatar = {} as OfficeSavedAvatar;
  for (const dir of OFFICE_AVATAR_POSES) avatar[dir] = officeBytesToBase64(art[dir].data);
  return avatar;
}

function readCloset(key: string): Closet {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { raw, items: [] };
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) throw new Error();
    const names = new Set<string>();
    const items = data.map((item) => {
      const avatar = parseOfficeSavedArt(file(item?.avatar))?.avatar;
      if (!avatar || typeof item.name !== 'string' || !item.name.trim() || names.has(item.name)) throw new Error();
      names.add(item.name);
      return { name: item.name, avatar };
    });
    return { raw, items };
  } catch {
    // 읽지 못한 옷장을 빈 목록으로 덮어쓰지 않는다.
    return { raw: null, items: [], blocked: true };
  }
}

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

export interface OfficeWardrobeHandle { protect: (name: string) => boolean }

export const OfficeWardrobe = memo(forwardRef<OfficeWardrobeHandle, {
  userId: string; art: OfficeArtStore; editor: OfficePixelEditor;
}>(function OfficeWardrobe({ userId, art, editor }, ref) {
  const key = 'bflow:baeside:wardrobe:v1:' + userId;
  const [closet, setCloset] = useState(() => readCloset(key));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [edit, setEdit] = useState<{ name: string; value: string } | null>(null);
  const [remove, setRemove] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { items } = closet;

  const fail = (message: string) => {
    setNotice('');
    setError(message);
    return false;
  };
  const save = (next: Outfit[], message: string) => {
    if (closet.blocked) return false;
    try {
      // 두 창이 열려 있어도 나중에 연 창의 옷을 지우지 않도록 한다.
      if (localStorage.getItem(key) !== closet.raw) {
        setCloset(readCloset(key));
        setEdit(null);
        setRemove(null);
        return fail('다른 창에서 옷장을 바꿨어요. 새 목록을 확인하고 다시 시도해 주세요.');
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(key, raw);
      setCloset({ raw, items: next });
      setError('');
      setNotice(message);
      return true;
    } catch {
      return fail('옷장에 저장하지 못했어요. 이 브라우저의 저장 공간을 확인해 주세요.');
    }
  };

  // 입기·밑그림 전환 직전의 네 장을 보관한다. 보관에 실패하면 그림판도 그대로 둔다.
  function protect(label: string) {
    const avatar = snapshot(art.getState().avatar);
    if (items.some((item) => OFFICE_AVATAR_POSES.every((dir) => avatar[dir] === item.avatar[dir]))) return true;
    let name = label;
    for (let n = 2; items.some((item) => item.name === name); n++) name = label + ' ' + n;
    return save([{ name, avatar }, ...items], '옷장에 ‘' + name + '’ 이름으로 보관했어요.');
  }
  useImperativeHandle(ref, () => ({ protect }));

  const submit = (value: string, from?: string) => {
    const name = value.trim().normalize('NFC');
    if (!name) return fail('옷 이름을 입력해 주세요.');
    if (items.some((item) => item.name === name && item.name !== from)) return fail('같은 이름의 옷이 있어요. 다른 이름으로 저장해 주세요.');
    if (from) {
      if (save(items.map((item) => item.name === from ? { ...item, name } : item), '옷 이름을 바꿨어요.')) setEdit(null);
    } else {
      const avatar = snapshot(art.getState().avatar);
      if (save([{ name, avatar }, ...items], '앞뒤좌우 네 장을 한 벌로 저장했어요.')) setDraft('');
    }
  };
  const wear = (item: Outfit) => {
    const avatar = officeArtLibraryFromSaved(file(item.avatar)).avatar;
    if (!avatar || !protect('갈아입기 전')) return;
    editor.replaceAll(avatar, '옷을 입었어요. 되돌리기로 취소할 수 있어요.');
    setEdit(null);
    setRemove(null);
    setError('');
    setNotice('‘' + item.name + '’ 옷을 입었어요.');
  };

  return (
    <div className="office-wardrobe" data-office-keys="">
      <button type="button" className="office-deco-btn office-wardrobe-toggle" aria-expanded={open}
        aria-controls="office-wardrobe-list" aria-label="옷장" onClick={() => setOpen(!open)}>
        <Shirt size={15} aria-hidden /><b>옷장</b>
        <span>{items.length > 0 ? items.length + '벌' : '현재 모습 저장하기'}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      <div id="office-wardrobe-list" hidden={!open}>
        <form className="office-wardrobe-form" onSubmit={(event) => { event.preventDefault(); submit(draft); }}>
          <input className="office-deco-input" value={draft} aria-label="옷 이름" placeholder="옷 이름 · 예) 월요일 후드"
            onChange={(event) => setDraft(event.target.value)} />
          <button type="submit" className="office-deco-btn office-deco-btn--main" disabled={closet.blocked}>현재 모습 저장</button>
        </form>
        <p className="office-deco-help">앞 · 뒤 · 왼쪽 · 오른쪽을 이 브라우저에 한 벌로 보관해요.</p>
        {notice && <p role="status">{notice}</p>}
        <ul className="office-wardrobe-list">
          {open && items.map((item) => (
            <li key={item.name} aria-label={item.name}>
              {edit?.name === item.name ? (
                <form className="office-wardrobe-form" onSubmit={(event) => { event.preventDefault(); submit(edit.value, item.name); }}>
                  <input autoFocus aria-label="새 옷 이름" className="office-deco-input" value={edit.value}
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) => setEdit({ ...edit, value: event.target.value })}
                    onKeyDown={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) setEdit(null); }} />
                  <button type="submit" className="office-deco-btn">이름 저장</button>
                  <button type="button" className="office-deco-btn" onClick={() => setEdit(null)}>취소</button>
                </form>
              ) : (
                <>
                  <OutfitPreview avatar={item.avatar} />
                  <div className="office-wardrobe-actions">
                    <b title={item.name}>{item.name}</b>
                    {remove === item.name ? (
                      <>
                        <button type="button" className="office-deco-btn office-wardrobe-remove" onClick={() => {
                          if (save(items.filter((other) => other !== item), '옷장에서 삭제했어요. 입고 있는 모습은 그대로예요.')) setRemove(null);
                        }}>삭제 확인</button>
                        <button type="button" className="office-deco-btn" onClick={() => setRemove(null)}>취소</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="office-deco-btn office-deco-btn--main" onClick={() => wear(item)}>입기</button>
                        <button type="button" className="office-deco-btn" onClick={() => { setEdit({ name: item.name, value: item.name }); setRemove(null); }}>이름 변경</button>
                        <button type="button" className="office-deco-btn" onClick={() => { setRemove(item.name); setEdit(null); }}>삭제</button>
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
      {(closet.blocked || error) && <p role="alert" className="office-deco-note">{closet.blocked ? '옷장을 읽지 못했어요. 저장된 그림은 그대로 보존했어요.' : error}</p>}
    </div>
  );
}));
