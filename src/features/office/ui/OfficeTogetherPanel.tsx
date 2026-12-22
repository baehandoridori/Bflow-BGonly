/**
 * '같이 있기' 패널 — 한솔만 여는 옆 패널이다. 이 PC 의 사무실을 올리고, 보일 사람을 고르고, 걷는 모습과 채팅을 켜고 끈다.
 * 설정 화면이 아니라 사무실 안에 두는 까닭: 설정에 두면 다른 관리자의 화면이 달라진다.
 *
 * 값은 모두 props 로 받는다(가게도 다리도 가져오지 않는다). 거는 쪽(OfficeView)이 지킬 것:
 *  - access 는 officeGrant 의 답(없으면 OFFICE_ACCESS_CLOSED), why 는 마지막 물음이 실패한 까닭이다. 다시 된 뒤에는 null 로 돌린다.
 *  - onViewer · onLive 는 답을 그대로 돌려준다. 성공한 답은 access 에도 넣는다(setOfficeGrant).
 *  - onRetry 는 '아직 못 올렸어요'와 '연결이 안 돼요' 옆의 '다시'다: 출입을 다시 묻고, 밀린 저장도 다시 보낸다.
 *  - OfficeSettleContext 로 감싸면 마우스로 고른 뒤 포커스가 무대로 돌아간다(시점 패널과 같은 규칙).
 *
 * 체크는 누르자마자 바뀌고, 저장이 안 되면 되돌리고 그 사람 아래에 한 줄로 알린다. 한 사람을 저장하는 동안에도 다른 사람은 누를 수 있다.
 * 보내는 것은 누른 차례대로 하나씩이다(OfficePicks) — 거는 쪽은 줄을 세우지 않고 부르는 대로 보내면 된다.
 *
 * 겉모습은 시점 패널과 같은 부품이다(office.css 의 .office-deco …). 새로 필요한 규칙은 보이는 사람의 줄뿐이다:
 *   .office-together-list { display:flex; flex-direction:column; gap:2px; margin:0; padding:0; list-style:none; }
 *   .office-together-person { display:flex; align-items:center; gap:6px; min-height:24px; padding:0 4px; border-radius:6px; cursor:pointer; }
 *   .office-together-person:hover { background:rgb(var(--color-bg-primary)); }
 *   .office-together-person[aria-busy="true"] { opacity:0.6; cursor:default; }
 *   .office-together-person input { flex:none; margin:0; accent-color:rgb(var(--color-accent)); cursor:inherit; }
 *   .office-together-name { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
 *   .office-together-name small, .office-together-seat { color:rgb(var(--color-text-secondary)); font-size:11px; }
 *   .office-together-name small { margin-left:4px; }
 *   .office-together-seat { flex:none; }
 *   .office-deco .office-together-list .office-deco-note { margin:2px 0 4px; }
 *   .office-deco .office-deco-group > .office-together-state { display:flex; align-items:center; gap:8px; min-height:24px; }
 * 여는 단추의 클래스는 office-together-toggle 이다(.office-view-toggle 과 같은 모양, 포커스 테두리 두 줄에도 함께 적는다).
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { isExplicitPlaygroundPreviewMode } from '../../playground/featureFlag';
import type { OfficeAccess, OfficeAnswer, OfficeSceneStatus, OfficeTitle, OfficeWhy } from '@/shared/officeTogether';
import type { OfficeTitles } from '../domain/officeTitles';
import { useOfficeSettle } from './OfficeDecoBits';
import { DecoActions, DecoGroup, DecoHead, DecoHelp, DecoRow, DecoSteps, useOfficePanelEsc } from './OfficeDecoKit';
import { OfficeTitleEdit, officeTitled } from './OfficeTitle';

export interface OfficeTogetherPanelProps {
  access: OfficeAccess;
  /** 마지막 답이 실패였으면 그 까닭. */
  why: OfficeWhy | null;
  scene: OfficeSceneStatus;
  /** 이 PC 의 사무실에 있는 것의 수(올리기 전에 무엇이 올라가는지 보인다). */
  here: { rooms: number; props: number; wallItems: number; arts: number };
  users: readonly { id: string; name: string }[];
  me: string;
  /** 자리가 있는 계정. */
  seated: ReadonlySet<string>;
  onUpload(): void;
  onRetry(): void;
  onViewer(userId: string, on: boolean): Promise<OfficeAnswer<OfficeAccess>>;
  onLive(on: boolean): Promise<OfficeAnswer<OfficeAccess>>;
  /** 칭호 전부와 정하기(안 된 까닭은 부르는 쪽이 알린다). 둘 다 있을 때만 사람 줄에 칭호와 '칭호' 단추가 선다. */
  titles?: OfficeTitles | null;
  onTitle?(userId: string, title: OfficeTitle | null): void;
  /** 시험 숫자. 없으면 그 자리를 그리지 않는다. */
  meter?: ReactNode;
  /** 맨 아래의 '시험용 인물' 묶음(ui/OfficeDummyBox.tsx). 올리기 전에도 · 같이 있기가 꺼져 있어도 쓴다. */
  dummies?: ReactNode;
  /** 걷는 모습과 채팅이 아직 없는 묶음에서는 거짓이다(켜고 끄는 줄을 감춘다). */
  showLive: boolean;
  onClose(): void;
  /** 보드나 내 자리 화면이 위에 열려 있다 — 그동안의 Esc 는 그것의 것이다(시점 패널의 covered 와 같다). */
  covered?: boolean;
}

// ─── 글 ───

/** 마지막 물음이 안 된 까닭. 다시 해 볼 수 있는 것(AGAIN)에는 '다시'가 함께 놓인다. */
const WHY_NOTE: Record<OfficeWhy, string> = {
  'sign-in': '다시 로그인하면 사무실이 올라가요.',
  'not-ready': '아직 함께 볼 준비가 되지 않았어요. 지금은 이 PC에서 혼자 쓰는 사무실이에요.',
  denied: '지금은 함께 보는 사무실을 쓸 수 없어요.',
  offline: '지금은 연결이 안 돼요. 이 PC의 사무실은 그대로 쓸 수 있어요.',
  conflict: '지금은 확인하지 못했어요.',
  refused: '지금은 확인하지 못했어요.',
  held: '지금은 확인하지 못했어요.',
};
const AGAIN: readonly (OfficeWhy | null)[] = ['offline', 'conflict', 'refused', 'held'];
/** 올리기 단추가 꺼진 까닭. 빈 글이면 켜져 있다. */
const UPLOAD_NOTE: Record<OfficeSceneStatus['upload'], string> = {
  ready: '',
  done: '',
  'no-file': '이 PC에는 꾸민 사무실이 없어요. 꾸민 PC에서 올려 주세요.',
  default: '이 PC에는 꾸민 사무실이 없어요. 꾸민 PC에서 올려 주세요.',
  unread: '저장해 둔 배치나 그림을 읽지 못했어요. 앱을 다시 켜 보세요.',
  off: '개발용 앱에서는 함께 보는 사무실에 저장하지 않아요.',
};
const SAVE_STATE: Record<OfficeSceneStatus['save'], string> = {
  none: '', saved: '저장됨', waiting: '10초 뒤에 저장해요', sending: '저장하는 중…', stuck: '아직 못 올렸어요',
};
const LIVE_STEPS = [{ value: 1, name: '켬' }, { value: 0, name: '끔' }] as const;

/** 고르기 하나가 저장되지 않은 까닭 한 줄. 서버나 앱이 까닭을 말한 것(refused · held)은 그 글 그대로다. 답이 없으면(null) 연결이 안 된 것이다. */
export function officeTogetherFail(answer: { why: OfficeWhy; message: string } | null): string {
  switch (answer?.why) {
    case 'refused': case 'held': return answer.message || '저장하지 못했어요.';
    case 'conflict': return '다른 곳에서 먼저 바뀌었어요. 다시 눌러 주세요.';
    case 'sign-in': return '저장하지 못했어요. 다시 로그인해 주세요.';
    case 'not-ready': case 'denied': return '저장하지 못했어요. 지금은 바꿀 수 없어요.';
    default: return '연결이 안 돼 저장하지 못했어요. 잠시 뒤에 다시 눌러 주세요.';
  }
}

/** 저장한 때를 이 PC 의 시각으로: '12월 14일 15:20'(seconds 면 '15:20:07'). 읽을 수 없으면 빈 글. */
export function officeSavedAtText(savedAt: string | null, seconds = false): string {
  const at = savedAt ? new Date(savedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getMonth() + 1}월 ${at.getDate()}일 ${two(at.getHours())}:${two(at.getMinutes())}${seconds ? `:${two(at.getSeconds())}` : ''}`;
}

/** 고를 사람들: 나를 빼고 이름순. 이름이 같은 사람이 있으면 아이디 앞 네 글자를 붙인다(mark). */
export function officeTogetherPeople(users: OfficeTogetherPanelProps['users'], me: string): { id: string; name: string; mark: string }[] {
  const count = new Map<string, number>();
  for (const { name } of users) count.set(name, (count.get(name) ?? 0) + 1);
  return users.filter(({ id }) => id !== me)
    .map(({ id, name }) => ({ id, name, mark: (count.get(name) ?? 0) > 1 ? id.slice(0, 4) : '' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko') || (a.id < b.id ? -1 : 1));
}

// ─── 누른 것 ───

/** 누른 칸 하나. on 은 화면에 보일 값(null 이면 받은 값 그대로), busy 는 저장하는 중, fail 은 안 된 까닭 한 줄. */
export interface OfficePick { on: boolean | null; busy: boolean; fail: string }
type OfficePicksMap = Readonly<Record<string, OfficePick>>;

/**
 * 누른 것을 먼저 보이고, 저장이 안 되면 받은 값으로 되돌린다. 칸마다 따로다: 한 칸이 저장되는 동안 그 칸만 다시 눌리지 않는다.
 * 저장된 값은 새 답(access)이 올 때까지 그대로 보인다 — 잇달아 고를 때 먼저 온 답에 뒤의 사람이 빠져 있어도 체크가 깜빡이지 않는다.
 * 보내는 것은 누른 차례대로 하나씩이다. 답은 명단 전체라, 겹쳐 보내면 늦게 온 옛 답(뒤의 사람이 빠진 명단)이 저장된 체크를 풀어 보인다.
 */
export class OfficePicks {
  private state: OfficePicksMap = {};
  private listeners = new Set<() => void>();
  /** 앞서 누른 것들의 저장이 모두 끝나는 때. */
  private line: Promise<unknown> = Promise.resolve();

  getState = (): OfficePicksMap => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** 한 칸을 고르고 저장이 끝날 때까지 기다린다. 그 칸이 아직 저장하는 중이면 아무 일도 없다. */
  async pick(key: string, on: boolean, save: () => Promise<OfficeAnswer<OfficeAccess>>): Promise<void> {
    if (this.state[key]?.busy) return;
    this.put({ ...this.state, [key]: { on, busy: true, fail: '' } });
    // 던지거나 값 없이 끝난 저장도 '안 됨'이다 — 칸이 저장 중인 채로 잠기지 않고, 뒤에 선 것도 막히지 않는다.
    const done = this.line.then(save).then((answer) => (answer.ok ? '' : officeTogetherFail(answer))).catch(() => officeTogetherFail(null));
    this.line = done;
    const fail = await done;
    this.put({ ...this.state, [key]: { on: fail ? null : on, busy: false, fail } });
  }

  /** 새 답이 왔다: 저장이 끝난 칸은 이제 그 답을 따른다. 저장하는 중인 칸과 안 된 까닭은 남는다. */
  fresh(): void {
    const kept = Object.entries(this.state).filter(([, pick]) => pick.busy || pick.fail);
    if (kept.length < Object.keys(this.state).length) this.put(Object.fromEntries(kept));
  }

  private put(next: OfficePicksMap): void {
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 패널 ───

export function OfficeTogetherPanel({ access, why, scene, here, users, me, seated, onUpload, onRetry, onViewer, onLive, titles, onTitle, meter, dummies, showLive, onClose, covered = false }: OfficeTogetherPanelProps) {
  const id = useId(), settle = useOfficeSettle();
  const [picks] = useState(() => new OfficePicks());
  const picked = useSyncExternalStore(picks.subscribe, picks.getState, picks.getState);
  useEffect(() => picks.fresh(), [picks, access]);
  useOfficePanelEsc(onClose, covered);
  /** 이름을 누르면 브라우저가 칸을 대신 누르는데, 그 누름은 키보드의 것처럼 온다(detail 0). 마우스로 시작했는지를 줄에서 적어 둔다. */
  const byMouse = useRef(false);
  /** 칭호를 고치는 중인 사람(한 번에 하나). */
  const [titling, setTitling] = useState<string | null>(null);
  const titleOf = (userId: string) => (onTitle ? titles?.get(userId) ?? null : null);
  /** 사람 줄 끝의 '칭호' 단추와, 누르면 그 줄 아래에 열리는 칸. 줄의 이름표(label) 밖에 둔다 — 안에 두면 누를 때마다 체크가 바뀐다. */
  const titleButton = (userId: string, name: string) => (onTitle && titles ? (
    <button type="button" className="office-deco-btn office-together-title" title="이름 앞에 붙는 짧은 문구와 색을 정해요" aria-expanded={titling === userId} aria-label={`${name}의 접두사`} onClick={() => setTitling(titling === userId ? null : userId)}>접두사</button>
  ) : null);
  const titleEdit = (userId: string, name: string) => (onTitle && titles && titling === userId ? (
    <div className="office-together-titling">
      <OfficeTitleEdit key={userId} label={`${name}의 접두사`} value={titleOf(userId)} onSet={(title) => onTitle(userId, title)} onDone={() => setTitling(null)} />
    </div>
  ) : null);

  /** 주인의 답을 받은 적이 있는가. 없으면 누가 보이는지도, 올린 적이 있는지도 모른다. */
  const known = access.allowed && access.owner;
  /** 다시 로그인하거나 준비가 될 때까지는 무엇도 저장되지 않는다. */
  const locked = why === 'sign-in' || why === 'not-ready' || why === 'denied';
  const uploaded = access.version > 0 || scene.version > 0;
  const savedAt = uploaded ? officeSavedAtText(scene.savedAt ?? access.savedAt) : '';
  const uploadNote = locked ? '' : UPLOAD_NOTE[scene.upload];
  const canUpload = !locked && scene.upload === 'ready' && scene.save !== 'sending';
  const people = officeTogetherPeople(users, me);
  const preview = isExplicitPlaygroundPreviewMode();

  return (
    <aside className="office-deco office-together-panel" aria-label="같이 있기">
      <DecoHead id={`${id}-title`} title="같이 있기" onClose={onClose} />
      {preview && <DecoHelp>미리보기에서 바꾼 설정은 실제 팀 사무실에 반영되지 않아요.</DecoHelp>}
      {dummies && <button type="button" className="office-deco-btn" onClick={(event) => {
        const add = event.currentTarget.closest('aside')?.querySelector<HTMLButtonElement>('[data-office-dummy-add]');
        add?.closest('section')?.scrollIntoView({ block: 'nearest' });
        add?.focus({ preventScroll: true });
      }}>시험용 인물 부르기 ↓</button>}

      <DecoGroup id={`${id}-scene`} title={<>함께 보는 사무실{savedAt && ` · 마지막 저장 ${savedAt}`}</>}>
        {!uploaded && (known || why === 'sign-in') && (
          <>
            <p>이 PC의 사무실(방 {here.rooms} · 가구 {here.props} · 벽에 붙인 것 {here.wallItems} · 그림 {here.arts})을 올려요. 올린 뒤에는 보이는 사람 모두가 이 사무실을 봐요.</p>
            <DecoActions>
              <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!canUpload} onClick={() => { if (canUpload) onUpload(); }}>
                {scene.save === 'sending' ? '올리는 중…' : '올리기'}
              </button>
            </DecoActions>
            {scene.save === 'stuck' && <p className="office-together-state" role="status">{SAVE_STATE.stuck}</p>}
            {uploadNote && <DecoHelp>{uploadNote}</DecoHelp>}
          </>
        )}
        {uploaded && !locked && (uploadNote
          ? <DecoHelp>{uploadNote}</DecoHelp>
          : SAVE_STATE[scene.save] && (
            <div className="office-together-state">
              <span role="status">{SAVE_STATE[scene.save]}</span>
              {/* 연결이 안 된 날에는 아래의 '다시' 하나로 충분하다(같은 단추다). */}
              {scene.save === 'stuck' && !AGAIN.includes(why) && <button type="button" className="office-deco-btn" onClick={onRetry}>다시</button>}
            </div>
          ))}
        {scene.note && <p className="office-deco-note">{scene.note}</p>}
        {why && (
          <div className="office-together-state">
            <span role="status">{WHY_NOTE[why]}</span>
            {AGAIN.includes(why) && <button type="button" className="office-deco-btn" onClick={onRetry}>다시</button>}
          </div>
        )}
        {!known && !why && <DecoHelp>확인하는 중이에요…</DecoHelp>}
      </DecoGroup>

      {known && !locked && (
        <DecoGroup id={`${id}-people`} title="보이는 사람">
          <DecoHelp>사무실에 들어올 팀원을 체크하세요. ‘자리 있음’은 의자를 배정했다는 뜻이에요.</DecoHelp>
          {!uploaded && <DecoHelp>사무실을 올려야 고른 사람에게 보여요.</DecoHelp>}
          {people.length > 0 ? (
            <ul className="office-together-list">
              {onTitle && titles && (
                <li>
                  <div className="office-together-row">
                    <span className="office-together-person office-together-person--me"><span className="office-together-name">{officeTitled(titleOf(me), <>{users.find((one) => one.id === me)?.name ?? ''}<small>나</small></>)}</span></span>
                    {titleButton(me, '나')}
                  </div>
                  {titleEdit(me, '나')}
                </li>
              )}
              {people.map((person) => {
                const key = `see:${person.id}`, pick = picked[key], on = pick?.on ?? access.people.includes(person.id), busy = !!pick?.busy;
                return (
                  <li key={person.id}>
                    <div className="office-together-row">
                      <label className="office-together-person" title={on ? '체크를 풀면 이 팀원의 사무실 접근 권한을 해제해요' : '체크하면 이 팀원이 사무실에 들어올 수 있어요'} aria-busy={busy} onPointerDown={() => { byMouse.current = true; }} onKeyDown={() => { byMouse.current = false; }}>
                        <input
                          type="checkbox" checked={on} aria-disabled={busy} aria-describedby={pick?.fail ? `${id}-${person.id}` : undefined}
                          onChange={() => { void picks.pick(key, !on, () => onViewer(person.id, !on)); }}
                          onClick={() => { settle({ detail: byMouse.current ? 1 : 0 }); byMouse.current = false; }}
                        />
                        <span className="office-together-name">{officeTitled(titleOf(person.id), <>{person.name}{person.mark && <small>{person.mark}</small>}</>)}</span>
                        <span className="office-together-seat">{seated.has(person.id) ? '자리 있음' : '자리 없음'}</span>
                      </label>
                      {on && titleButton(person.id, person.name)}
                    </div>
                    {on && titleEdit(person.id, person.name)}
                    {pick?.fail && <p id={`${id}-${person.id}`} className="office-deco-note" role="alert">{pick.fail}</p>}
                  </li>
                );
              })}
            </ul>
          ) : <p>팀원 목록을 아직 받지 못했어요.</p>}
          {!preview && <DecoHelp>고른 사람에게 안 보이면 앱 업데이트나 다시 로그인이 필요할 수 있어요.</DecoHelp>}
        </DecoGroup>
      )}

      {showLive && known && !locked && (
        <DecoGroup id={`${id}-live`} title="같이 있기 켜기 / 끄기">
          {/* 물음이 안 된 동안의 '꺼짐'은 앱이 안전하게 꺼 둔 값이다 — 진짜로 꺼졌는지 모르므로 단추를 보이지 않는다. */}
          {why ? <DecoHelp>지금은 켜져 있는지 알 수 없어요.</DecoHelp> : (
            <DecoRow label="걷는 모습 · 채팅" labelId={`${id}-live-row`}>
              <DecoSteps
                labelledBy={`${id}-live-row`} options={LIVE_STEPS} value={(picked.live?.on ?? access.live) ? 1 : 0}
                onPick={(value) => { const on = value === 1; if (on !== (picked.live?.on ?? access.live)) void picks.pick('live', on, () => onLive(on)); }}
              />
            </DecoRow>
          )}
          {picked.live?.fail && <p className="office-deco-note" role="alert">{picked.live.fail}</p>}
          <DecoHelp>끄면 걷는 모습과 채팅이 사라지고 오늘 채팅도 지워져요. 사무실과 책상은 그대로 보여요.</DecoHelp>
        </DecoGroup>
      )}

      {meter}

      {dummies}
    </aside>
  );
}
