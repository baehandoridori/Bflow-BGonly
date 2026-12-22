import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { createRetryManager } from './retry-utils';
import { notePresenceCall } from './officeLiveChannel';

// ─── Realtime 구독 관리 ────────────────────────
// 모든 테이블 변경을 하나의 채널로 구독 (무료 플랜 연결 수 절약)

type ChangePayload = RealtimePostgresChangesPayload<Record<string, unknown>>;
export type SharedCalendarRealtimeTable =
  | 'calendars'
  | 'calendar_members'
  | 'calendar_events'
  | 'calendar_tags';

export type SharedCalendarRealtimeInvalidation = {
  eventType: ChangePayload['eventType'];
};

/** Renderer가 최초 join과 retry 뒤 join을 구분하되 DB 행은 받지 않는 상태 메타데이터. */
export type RealtimeStatusMetadata = {
  reconnected: boolean;
};

const SHARED_CALENDAR_REALTIME_TABLES: readonly SharedCalendarRealtimeTable[] = [
  'calendars',
  'calendar_members',
  'calendar_events',
  'calendar_tags',
];

export interface RealtimeCallbacks {
  onGanttChange?: () => void;
  onThreadTodosChange?: () => void;
  /** 사무실 공지 게시판(office_notes): 메모지가 바뀌었을 수 있다 — 내용 없는 신호. */
  onOfficeNotesChange?: () => void;
  onHabitatChange?: () => void;
  /** 사무실 '같이 있기': 볼 수 있는 사람이나 켜짐이 바뀌었을 수 있다 — 내용 없는 신호. */
  onOfficeAccessChange?: () => void;
  /** 씬 댓글 서버 알림(PR 6): 내 줄이 생겼을 수 있다 — 내용 없는 신호. */
  onCommentNotificationsChange?: () => void;
  onVacationChange?: () => void;
  onSceneChange: (payload: ChangePayload) => void;
  onCommentChange: (payload: ChangePayload) => void;
  onRevisionChange: (payload: ChangePayload) => void;
  onRevisionSetChange?: (payload: ChangePayload) => void;
  onEpisodeChange: (payload: ChangePayload) => void;
  onPartChange: (payload: ChangePayload) => void;
  onSceneWorkLinkChange?: (payload: ChangePayload) => void;
  onCalendarChange: (
    table: SharedCalendarRealtimeTable,
    payload: SharedCalendarRealtimeInvalidation,
  ) => void;
  /** 캘린더 행·간트 연결이 바뀌었거나, 끊긴 사이 바뀌었을 수 있을 때(재연결). 내용 없이 알리기만 한다. */
  onCalendarDataMaybeChanged?: () => void;
  onCalendarNotificationInsert?: (payload: ChangePayload) => void;
  onActivityInsert: (payload: ChangePayload) => void;
  onStatusChange: (status: string, metadata: RealtimeStatusMetadata) => void;
  /** Supabase presence sync/join/leave — 전체 presence 상태 스냅샷 전달 */
  onPresenceSync?: (state: Record<string, unknown[]>) => void;
}

let channel: RealtimeChannel | null = null;
let savedCallbacks: RealtimeCallbacks | null = null;
// 마지막으로 track한 presence 페이로드 — 재연결(SUBSCRIBED) 시 최신 채널로 재track.
let lastPresencePayload: unknown | null = null;
// 현재 채널이 SUBSCRIBED(join 완료) 상태인지. join 전 track()은 reject → unhandled rejection이 되므로 게이트로 막는다.
let isSubscribed = false;
// presence track 실패(비-ok status/reject) 시 바운드 재시도 타이머. 항상 최신 payload를 재track.
let presenceTrackRetryTimer: NodeJS.Timeout | null = null;
const retry = createRetryManager('Realtime');

/**
 * 재시도 한도(10번)를 넘긴 뒤에도 이 간격으로 다시 붙어 본다(v1.149.1). 예전에는 한도를 넘기면 그 세션
 * 내내 다시 붙지 않아, 보이는 창이 1분마다 '전부 다시 받기'(안전망)로 버텼다.
 */
export const REALTIME_GAVE_UP_RETRY_MS = 5 * 60_000;
let gaveUpRetryTimer: ReturnType<typeof setTimeout> | null = null;
// 지금 채널의 마지막 상태가 끊김(TIMED_OUT·CLOSED·CHANNEL_ERROR)인가 — 절전에서 깨어났을 때 바로 다시 붙을지 본다.
let lastStatusWasFailure = false;

function clearGaveUpRetry(): void {
  if (gaveUpRetryTimer) {
    clearTimeout(gaveUpRetryTimer);
    gaveUpRetryTimer = null;
  }
}

function scheduleGaveUpRetry(): void {
  if (gaveUpRetryTimer) return;
  console.log(`[Realtime] 재시도 한도 초과 — ${REALTIME_GAVE_UP_RETRY_MS / 60_000}분 뒤 다시 연결 시도`);
  gaveUpRetryTimer = setTimeout(() => {
    gaveUpRetryTimer = null;
    if (!savedCallbacks) return;
    reconnect(savedCallbacks, true);
    // 새 채널이 끊김을 알려 오지 않은 채 멈춰도 5분 뒤 또 시도한다(붙으면 SUBSCRIBED 가 이 예약을 지운다).
    scheduleGaveUpRetry();
  }, REALTIME_GAVE_UP_RETRY_MS);
}

/**
 * 현재 채널로 lastPresencePayload를 track 시도.
 * Supabase channel.track()은 push 실패를 reject가 아니라 'error'/'timed out' status로 resolve하므로,
 * status !== 'ok' 이거나 reject면 바운드 재시도를 예약한다(성공을 놓치지 않기 위함).
 */
function attemptTrackPresence(): void {
  if (!isSubscribed || !channel || lastPresencePayload == null) return;
  notePresenceCall(); // 프레즌스 한도(접속 하나에 30초 5번)는 사무실 채널과 나눠 쓴다 — 여기가 잦으면 사무실이 기다린다.
  channel.track(lastPresencePayload as Record<string, unknown>)
    .then((status) => { if (status !== 'ok') scheduleTrackPresenceRetry(); })
    .catch(() => scheduleTrackPresenceRetry());
}

/** 재시도 예약(항상 하나의 pending 재시도만). 최신 lastPresencePayload로 재시도해 수렴. */
function scheduleTrackPresenceRetry(): void {
  if (presenceTrackRetryTimer) return;
  presenceTrackRetryTimer = setTimeout(() => {
    presenceTrackRetryTimer = null;
    attemptTrackPresence();
  }, 2000);
}

/** pending 재시도 타이머 정리. */
function clearTrackPresenceRetry(): void {
  if (presenceTrackRetryTimer) {
    clearTimeout(presenceTrackRetryTimer);
    presenceTrackRetryTimer = null;
  }
}

function createChannel(callbacks: RealtimeCallbacks): RealtimeChannel {
  const built = supabase
    .channel('bflow-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'scenes' },
      (payload) => {
        console.log('[Realtime] scenes 이벤트 수신:', payload.eventType, payload.new && (payload.new as Record<string, unknown>).id);
        callbacks.onSceneChange(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'comments' },
      (payload) => {
        console.log('[Realtime] comments 이벤트 수신:', payload.eventType);
        callbacks.onCommentChange(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'comp_revisions' },
      (payload) => {
        console.log('[Realtime] comp_revisions 이벤트 수신:', payload.eventType);
        callbacks.onRevisionChange(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'comp_revision_sets' },
      (payload) => {
        console.log('[Realtime] comp_revision_sets 이벤트 수신:', payload.eventType);
        callbacks.onRevisionSetChange?.(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'episodes' },
      (payload) => {
        console.log('[Realtime] episodes 이벤트 수신:', payload.eventType);
        callbacks.onEpisodeChange(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'parts' },
      (payload) => {
        console.log('[Realtime] parts 이벤트 수신:', payload.eventType);
        callbacks.onPartChange(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'scene_work_links' },
      (payload) => {
        console.log('[Realtime] scene_work_links 이벤트 수신:', payload.eventType);
        callbacks.onSceneWorkLinkChange?.(payload);
      },
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activity_log' },
      (payload) => {
        // 활동 기록은 INSERT 만 추적 (UPDATE/DELETE 없음)
        callbacks.onActivityInsert(payload);
      },
    );
  for (const table of SHARED_CALENDAR_REALTIME_TABLES) {
    built.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => {
        console.log(`[Realtime] ${table} 이벤트 수신:`, payload.eventType);
        // 공유 캘린더 행은 renderer 권한 경계 밖으로 전달하지 않는다. 변경 종류만 알리고,
        // 각 renderer가 현재 actor 기준의 canonical IPC를 다시 읽어 권한을 재검증한다.
        callbacks.onCalendarDataMaybeChanged?.();
        callbacks.onCalendarChange(table, { eventType: payload.eventType });
      },
    );
  }
  built.on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'calendar_notifications' },
    (payload) => callbacks.onCalendarNotificationInsert?.(payload),
  );
  // presence 는 와일드카드('*') 미지원 → sync/join/leave 3개 이벤트를 개별 구독.
  // 각 이벤트마다 전체 상태를 다시 병합하도록 스냅샷을 넘긴다.
  // 간트 테이블은 publication 에 없다(행 내용이 anon 구독자에게 흘러가지 않게). DB 트리거가
  // realtime.send 로 같은 공개 채널에 '변경됐다' 신호만 보내고, 앱은 RPC 로 다시 읽는다.
  built.on('broadcast', { event: 'gantt-changed' }, () => {
    callbacks.onCalendarDataMaybeChanged?.();
    callbacks.onGanttChange?.();
  });
  // 팀 할 일(comment_thread_todos)도 같은 방식 — 트리거가 내용 없는 신호만 보내고 앱이 래퍼로 다시 읽는다 (피드백 58).
  built.on('broadcast', { event: 'thread-todos-changed' }, () => callbacks.onThreadTodosChange?.());
  // 사무실 공지 게시판(office_notes)도 같은 방식 — 트리거가 내용 없는 신호만 보내고 앱이 래퍼로 다시 읽는다(사무실 PR 1-6).
  built.on('broadcast', { event: 'office-notes-changed' }, () => callbacks.onOfficeNotesChange?.());
  built.on('broadcast', { event: 'office-habitat-changed' }, () => callbacks.onHabitatChange?.());
  // 사무실 '같이 있기'의 출입도 같은 방식 — 명단이나 켜짐이 바뀌면 서버가 내용 없는 신호만 보내고, 메인이 자기 출입을 다시 묻는다(2단계).
  built.on('broadcast', { event: 'office-access-changed' }, () => callbacks.onOfficeAccessChange?.());
  // 씬 댓글 서버 알림(씬 댓글 B안 PR 6)도 같은 방식 — 댓글 트리거가 알림 줄을 만들면 내용 없는 신호만 보내고,
  //   앱은 세션 래퍼로 '내 줄'을 다시 읽는다(받는 사람 id 도 싣지 않는다).
  built.on('broadcast', { event: 'comment-notifications-changed' }, () => callbacks.onCommentNotificationsChange?.());
  // 휴가도 같은 방식 — 휴가 시스템(같은 Supabase 프로젝트의 hr 스키마) DB 트리거가 휴가·대휴가 바뀔 때
  //   내용 없는 신호만 보내고, 앱은 휴가 API 로 다시 읽는다. 슬랙 워크플로·/휴가나 다른 사람이 등록한 휴가가
  //   열린 화면에 바로 반영되게 한다(휴가 시스템 레포 §4-3 C27).
  built.on('broadcast', { event: 'vacation-changed' }, () => callbacks.onVacationChange?.());
  const emitPresence = () => callbacks.onPresenceSync?.(built.presenceState() as Record<string, unknown[]>);
  built
    .on('presence', { event: 'sync' }, emitPresence)
    .on('presence', { event: 'join' }, emitPresence)
    .on('presence', { event: 'leave' }, emitPresence);
  return built;
}

function scheduleRetry(): void {
  if (!savedCallbacks) return;
  const scheduled = retry.schedule(() => {
    if (savedCallbacks) reconnect(savedCallbacks, true);
  });
  // 최대 재시도 초과 → 끊김 알림, 그 뒤로는 5분마다 다시 시도(성공하면 retry.reset() 으로 평소 재시도로 돌아온다)
  if (!scheduled) {
    savedCallbacks.onStatusChange('CLOSED', { reconnected: false });
    scheduleGaveUpRetry();
  }
}

/**
 * 절전에서 깨어났을 때(main 의 powerMonitor 'resume') 부른다. 끊긴 채로 재시도를 기다리는 중이면 지금 바로
 * 다시 붙는다. 붙어 있거나 붙는 중인 채널은 건드리지 않는다 — 깨어난 뒤 진짜로 끊긴 것이면 SDK 가 알려 와
 * 평소 재시도로 간다. 다시 붙는 길은 평소 재시도와 같아서, 성공하면 reconnected: true 가 한 번만 간다.
 */
export function reconnectRealtimeIfDisconnected(): boolean {
  if (!savedCallbacks || !lastStatusWasFailure) return false;
  retry.reset();
  clearGaveUpRetry();
  reconnect(savedCallbacks, true);
  return true;
}

function reconnect(callbacks: RealtimeCallbacks, isRetry: boolean): void {
  // 기존 채널 정리 — 먼저 떼어 둔다. SDK 의 removeChannel 은 그 채널의 구독 콜백을 CLOSED 로 바로 부르는데,
  //   그때 아직 '지금 채널'이면 끊김으로 보고 평소 재시도를 또 걸어, 방금 만든 새 채널이 몇 초 뒤 다시 갈아 끼워졌다
  //   (v1.149.1 리뷰). 떼어 둔 뒤라 그 CLOSED 는 아래 '교체된 채널' 확인에 걸려 무시된다.
  if (channel) {
    const previous = channel;
    channel = null;
    supabase.removeChannel(previous);
  }

  const newChannel = createChannel(callbacks);
  channel = newChannel;
  // 새 채널은 아직 join 전 → track 금지 상태로 초기화.
  isSubscribed = false;
  lastStatusWasFailure = false;
  // retry로 만든 채널의 첫 성공 join만 renderer catch-up 경계다. 같은 채널이
  // SUBSCRIBED를 중복 통지해도 정본 재조회를 반복하지 않도록 한 번만 소비한다.
  let reconnectCatchUpPending = isRetry;

  newChannel.subscribe((status) => {
    // 이미 교체된 채널의 콜백은 무시 (stale 방지)
    if (channel !== newChannel) return;

    console.log(`[Realtime] 구독 상태: ${status}`);
    // Supabase SDK는 CHANNEL_ERROR/join timeout 뒤 같은 RealtimeChannel 안에서도
    // 자동 rejoin한다. 외부 retry가 새 채널을 만들기 전에 성공할 수 있으므로,
    // 연결 단절을 본 현재 채널도 다음 성공 join에서 catch-up을 한 번 요구한다.
    if (status === 'TIMED_OUT' || status === 'CLOSED' || status === 'CHANNEL_ERROR') {
      reconnectCatchUpPending = true;
      lastStatusWasFailure = true;
    }
    const reconnected = status === 'SUBSCRIBED' && reconnectCatchUpPending;
    if (status === 'SUBSCRIBED') reconnectCatchUpPending = false;
    callbacks.onStatusChange(status, { reconnected });
    // 팀 할 일 신호는 내용 없는 broadcast 라 연결이 끊긴 동안 온 것은 다시 오지 않는다(피드백 58, 코덱스 1차).
    //   재연결에 성공한 첫 join 에서 '바뀌었을 수 있다' 고 한 번 알려 열린 섹션이 다시 읽게 한다(섹션 300ms 디바운스 그대로).
    if (reconnected) callbacks.onThreadTodosChange?.();
    // 공지 게시판 신호도 끊긴 동안 온 것은 사라진다 — 같은 경계에서 한 번 다시 읽게 한다(서버 적용 전이면 화면이 듣지 않는다).
    if (reconnected) callbacks.onOfficeNotesChange?.();
    if (reconnected) callbacks.onHabitatChange?.();
    // 사무실 출입 신호도 같다 — 끊긴 사이 명단이나 켜짐이 바뀌었을 수 있다(메인이 1~3초 흩어 한 번 묻는다).
    if (reconnected) callbacks.onOfficeAccessChange?.();
    // 씬 댓글 서버 알림 신호도 끊긴 동안 온 것은 사라진다 — 같은 경계에서 내 줄을 한 번 다시 읽게 한다.
    if (reconnected) callbacks.onCommentNotificationsChange?.();
    // 휴가 신호도 내용 없는 broadcast 라 끊긴 동안 온 것은 사라진다 — 같은 경계에서 한 번 다시 읽게 한다.
    if (reconnected) callbacks.onVacationChange?.();
    // 알림용 일정 목록도 끊긴 사이 바뀌었을 수 있다.
    if (reconnected) callbacks.onCalendarDataMaybeChanged?.();

    if (status === 'SUBSCRIBED') {
      // 연결 성공 — 재시도 카운터 초기화(한도를 넘긴 뒤의 5분 재시도도 멈춘다 — SDK 가 같은 채널로 다시 붙은 경우 포함)
      retry.reset();
      clearGaveUpRetry();
      lastStatusWasFailure = false;
      isSubscribed = true;
      // 재연결 시 최신 채널로 presence 재track (끊긴 사이 유실 방지). 비-ok status는 바운드 재시도.
      clearTrackPresenceRetry();
      attemptTrackPresence();
    } else if (status === 'TIMED_OUT') {
      // 타임아웃 — CLOSED로 이어지므로 여기서는 로그만
      console.log('[Realtime] 연결 시간 초과, CLOSED 전환 대기...');
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
      // 연결 끊김 — join 무효화 + pending 재시도 정리 후 재연결 스케줄
      isSubscribed = false;
      clearTrackPresenceRetry();
      scheduleRetry();
    }
  });
}

/** Realtime 구독 시작 (자동 재연결 포함) */
export function setupRealtimeSubscription(callbacks: RealtimeCallbacks): () => void {
  savedCallbacks = callbacks;
  retry.reset();
  clearGaveUpRetry();

  reconnect(callbacks, false);

  // cleanup 함수 반환
  return () => {
    teardownRealtime();
  };
}

/**
 * presence 페이로드를 항상 현재(최신) 채널로 track.
 * 마지막 페이로드를 모듈 스코프에 저장해 재연결(SUBSCRIBED) 시 재track한다.
 * `channel`은 reconnect마다 교체되는 모듈 스코프 변수 → 호출 시점의 최신 채널 사용.
 * join(SUBSCRIBED) 전에는 저장만 하고 SUBSCRIBED 핸들러가 재track한다.
 * 새 payload가 오면 pending 재시도를 대체(항상 최신 상태로 수렴, 무한 루프 없음).
 */
export function trackPresence(payload: unknown): void {
  lastPresencePayload = payload;
  clearTrackPresenceRetry();
  attemptTrackPresence();
}

/** Realtime 구독 해제 */
export function teardownRealtime(): void {
  savedCallbacks = null;
  lastPresencePayload = null;
  isSubscribed = false;
  lastStatusWasFailure = false;
  clearTrackPresenceRetry();
  clearGaveUpRetry();
  retry.clear();
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
}
