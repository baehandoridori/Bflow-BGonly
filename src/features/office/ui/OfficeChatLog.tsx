/**
 * 최근 채팅 — 왼쪽 위, 방 이름 아래에 게임의 채팅창처럼 마지막 여섯 줄을 늘 보인다(고르기는 domain/officeChatLog.ts, 겉모습은 office-chat-log.css).
 * 보기만 하는 글이다: 누르기와 휠은 그대로 무대로 가고, 화면 읽기 프로그램에는 감춘다(말은 옆 패널의 목록이 읽어 준다). 안 본 점도 건드리지 않는다 —
 * 여기 보였다고 본 것으로 치지 않는다. 같이 있기가 켜져 있을 때만 useOfficeLive.tsx 가 세운다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPreferences, savePreferences } from '@/services/settingsService';
import type { OfficeChatEntry } from '../domain/officeChat';
import { OFFICE_LOG_FRESH_MS, officeChatLogMark, officeChatRecent } from '../domain/officeChatLog';
import { officeChatLogFromPrefs, saveOfficeChatLog } from '../officeSeatPrefs';
import './office-chat-log.css';

/** shown 이 거짓이어도 세워 둔다: 옆 패널을 여닫는 동안에도 '새 말이 온 지 10초'를 이어서 센다. */
export function OfficeChatLog({ lines, me, shown }: { lines: readonly OfficeChatEntry[]; me: { id: string }; shown: boolean }) {
  const recent = officeChatRecent(lines), mark = officeChatLogMark(recent);
  /** 10초가 지난 내역. 지금 것과 같으면 옅게 보인다. */
  const [settled, setSettled] = useState('');
  useEffect(() => {
    if (!mark) return undefined;
    const timer = window.setTimeout(() => setSettled(mark), OFFICE_LOG_FRESH_MS);
    return () => window.clearTimeout(timer);
  }, [mark]);
  if (!shown || recent.length === 0) return null;
  return (
    <ul className="office-log" data-quiet={settled === mark || undefined} aria-hidden="true">
      {recent.map((line) => (
        <li key={line.clientId} className={line.state === 'failed' ? 'office-log-line office-log-line--failed' : 'office-log-line'}>
          <p><b className={line.userId === me.id ? 'office-log-mine' : undefined}>{line.name}{line.activity && <span className="office-chat-activity"> ({line.activity})</span>}</b>{line.body}</p>
          {line.state === 'failed' && <small>못 보냈어요</small>}
        </li>
      ))}
    </ul>
  );
}

/**
 * '화면에도 보이기'(옆 패널 '채팅'의 머리 줄)를 이 PC 의 설정에서 읽고 적는다. 계정마다 따로다. 읽기 전에는 null — 꺼 둔 사람의 화면에 잠깐
 * 떴다 사라지지 않게 그동안은 감춘다. active 가 거짓이면(같이 있기가 꺼짐) 설정을 읽지 않는다.
 */
export function useOfficeChatLogOn(userId: string, active: boolean, say: (text: string) => void): readonly [boolean | null, (next: boolean) => void] {
  const [on, setOn] = useState<boolean | null>(null);
  /** 설정 파일이 읽혔는가. 읽혔던 파일이 적을 때 읽히지 않으면 덮어쓰지 않는다(officeSeatPrefs.ts). */
  const existed = useRef(false);
  const tell = useRef(say);
  tell.current = say;
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    setOn(null);
    void loadPreferences().then((prefs) => {
      if (!alive) return;
      existed.current = prefs !== null;
      // 읽는 사이에 벌써 바꿨으면 그것을 둔다.
      setOn((before) => before ?? officeChatLogFromPrefs(prefs, userId));
    });
    return () => { alive = false; };
  }, [userId, active]);
  const change = useCallback((next: boolean) => {
    setOn(next);
    void saveOfficeChatLog({ load: loadPreferences, save: savePreferences }, userId, next, existed.current).then((ok) => {
      if (ok) existed.current = true; else tell.current('설정을 저장하지 못했어요. 다음에 열면 예전대로 보여요.');
    });
  }, [userId]);
  return [on, change];
}
