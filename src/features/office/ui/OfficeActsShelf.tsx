/**
 * 동작 탭의 맨 아래 — 옷마다 한 벌인 액팅을 다루는 자리: 다른 옷에서 가져오기 · 지금 그림 색에 맞추기 · 쓴 크기 · 쓰는 옷이 없는 벌.
 * 옷장에서 옷을 지워도 그 옷의 액팅은 저절로 지우지 않는다. 여기에 모아 두고 직접 지우게 한다(같은 단추를 한 번 더 눌러야 지운다).
 */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { OFFICE_ACTS_OUTFITS, OFFICE_ACTS_TEXT_MAX } from '@/shared/officeActs';
import { OFFICE_ACTS_UNREAD_NOTE, officeActs } from '../domain/officeActsBook';
import type { OfficeActsBookState } from '../domain/officeActsBook';
import { officeLooseOutfits, officeOutfitName } from '../domain/officeActsCloset';
import type { OfficeClosetMark } from '../domain/officeActsCloset';
import './office-acts.css';

/** closet: 옷장의 옷들(읽지 못했으면 null). others: 가져올 수 있는 다른 벌의 수. */
export function OfficeActsShelf({ book, closet, others, onAsk }: {
  book: OfficeActsBookState; closet: readonly OfficeClosetMark[] | null; others: number; onAsk: (mode: 'bring' | 'match') => void;
}) {
  const [open, setOpen] = useState(false);
  const [doomed, setDoomed] = useState('');
  const mine = book.outfits.find((one) => one.id === book.outfit), drawn = book.outfits.filter((one) => one.drawn.length > 0);
  const loose = officeLooseOutfits(book.outfits, book.outfit, closet);
  const used = (mine?.size ?? 0) / OFFICE_ACTS_TEXT_MAX, percent = mine ? Math.max(1, Math.round(used * 100)) : 0;
  const drop = (id: string) => {
    if (doomed !== id) { setDoomed(id); return; }
    setDoomed('');
    officeActs.drop(id);
  };
  return (
    <div className="office-acts-shelf">
      <p className="office-deco-help">동작은 옷마다 한 벌씩이에요. 옷장에서 갈아입으면 그 옷의 동작으로 바뀌어요.</p>
      <div className="office-anim-options">
        <button type="button" className="office-deco-btn" aria-disabled={!others}
          title={others ? '다른 옷에 그린 동작을 이 옷의 색으로 바꿔 가져와요.' : '동작을 그린 다른 옷이 아직 없어요.'}
          onClick={() => { if (others) onAsk('bring'); }}>다른 옷에서 가져오기</button>
        <button type="button" className="office-deco-btn" aria-disabled={!mine?.drawn.length}
          title={mine?.drawn.length ? '캐릭터 그림의 색을 고친 뒤, 이미 그린 동작의 색도 지금 그림에 맞춰요.' : '이 옷에 그린 동작이 아직 없어요.'}
          onClick={() => { if (mine?.drawn.length) onAsk('match'); }}>지금 그림 색에 맞추기</button>
      </div>
      <div className="office-acts-size" data-full={used > 0.9 || undefined}>
        <span>이 옷의 동작 크기</span>
        <div role="meter" aria-label="이 옷의 동작 크기" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)}><i style={{ width: Math.min(100, percent) + '%' }} /></div>
        <output>{percent}%</output>
      </div>
      {used > 0.9 && <p className="office-deco-note">{used > 1 ? '너무 커서 이 옷의 동작은 이 PC에만 저장돼요.' : '거의 찼어요. 넘으면 이 옷의 동작은 이 PC에만 저장돼요.'} 안 쓰는 칸을 지우면 줄어들어요.</p>}
      {drawn.length > OFFICE_ACTS_OUTFITS && <p className="office-deco-note">동작을 그린 옷이 {drawn.length}벌이에요. 계정에는 {OFFICE_ACTS_OUTFITS}벌까지 올라가요.</p>}
      {book.unread > 0 && <p className="office-deco-note">{OFFICE_ACTS_UNREAD_NOTE}</p>}
      {loose.length > 0 && (
        <div className="office-acts-loose">
          <button type="button" className="office-deco-btn" aria-expanded={open} onClick={() => { setOpen(!open); setDoomed(''); }}>
            옷장에 없는 옷의 동작 <span>{loose.length}벌</span><ChevronDown size={13} aria-hidden />
          </button>
          {open && (
            <ul>
              {loose.map((one) => (
                <li key={one.id}>
                  <b>{officeOutfitName(one, closet ?? [])}</b><span>동작 {one.drawn.length}가지</span>
                  <button type="button" className="office-deco-btn office-wardrobe-remove" aria-pressed={doomed === one.id}
                    onClick={() => drop(one.id)} onBlur={() => setDoomed((was) => (was === one.id ? '' : was))}>{doomed === one.id ? '한 번 더 누르면 지워요' : '지우기'}</button>
                </li>
              ))}
            </ul>
          )}
          {doomed && <p className="office-deco-note" role="alert">이 옷에 그린 동작을 계정에서도 지워요. 되돌릴 수 없어요.</p>}
        </div>
      )}
    </div>
  );
}
