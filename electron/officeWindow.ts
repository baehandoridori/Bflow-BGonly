/**
 * 사무실을 새 창으로 띄우기(v1.169.0). **사무실은 한 번에 한 창에서만 돈다** — 사무실 새 창(src/shared/officeWindow.ts 의 OFFICE_WINDOW_ID)이
 * 열려 있으면 그 창이 '사무실 화면'이고, 본 창은 사무실 자리에 안내를 띄운다(src/features/office/OfficeScreen.tsx). 둘이 함께 돌면 같은 계정의
 * 배치 · 그림 파일을 두 화면이 번갈아 덮어쓰고, 실시간 통로에는 내가 둘로 걷는다.
 *
 *  - 실시간 통로(officeLiveChannel.ts)와 사진(officePhoto.ts)은 '사무실 화면'의 맨 위 프레임에서 온 요청만 받고(isScreen), 실시간 소식은
 *    그 창으로만 간다(screen). 새 창이 없으면 예전처럼 본 창이다.
 *  - 새 창이 열리면 본 창이 보던 사무실은 그만 본 것으로 친다(handOver — 통로는 20초 동안 남아 새 창이 이어받는다). 본 창의 화면이 그만
 *    보겠다고 해도 이제는 사무실 화면이 아니라 듣지 않으므로, 여기서 대신 알린다.
 *  - 새 창이 닫히거나, 새로 읽히거나, 화면 프로세스가 죽으면 통로를 뗀다(gone). 본 창이 사무실로 돌아오면 다시 붙는다.
 *  - 본 창의 화면이 사라질 때(새로 읽음 · 죽음) 통로를 떼는 것은 본 창이 사무실 화면일 때만이다(mainIsScreen) — 새 창의 사무실을 끊지 않게.
 *  - 닫기 전에 창이 미뤄 둔 저장(같이 있기로 보낼 것)을 끝내게 한다(closeAfterFlush — 앱을 끌 때와 같은 길, 최대 3초). 앱을 끄는 중이면
 *    그쪽이 모든 창을 한꺼번에 맡으므로 막지 않는다.
 *
 * electron 을 가져오지 않는다(node --test 가 바로 부른다). 창은 쓰는 만큼만 본다.
 */

export interface OfficeWindowHandle {
  isDestroyed(): boolean;
  readonly webContents: { readonly mainFrame: unknown };
}

export interface OfficeWindowsDependencies<W extends OfficeWindowHandle> {
  /** 본 창(없거나 닫혔으면 null). */
  main(): W | null;
  /** 사무실 새 창이 열렸다(true) · 닫혔다(false) — 본 창에 알린다. */
  tell(open: boolean): void;
  /** 사무실을 보던 화면이 사라졌다 — 실시간 통로를 뗀다(officeLive.gone). */
  gone(): void;
  /** 본 창이 보던 사무실은 이제 안 본다 — 새 창이 곧 이어 본다(officeLive.watch(null)). */
  handOver(): void;
}

export function createOfficeWindows<W extends OfficeWindowHandle>(deps: OfficeWindowsDependencies<W>) {
  let popup: W | null = null;
  const alive = (win: W | null): win is W => !!win && !win.isDestroyed();
  /** 지금 사무실을 띄우는 창: 새 창이 있으면 그것, 없으면 본 창. */
  const screen = (): W | null => {
    if (alive(popup)) return popup;
    const main = deps.main();
    return alive(main) ? main : null;
  };
  return {
    screen,
    /** 사무실 새 창이 열려 있는가. */
    open: (): boolean => alive(popup),
    /** 이 요청이 사무실 화면의 맨 위 프레임에서 왔는가(안에 낀 화면 · 다른 창은 아니다). */
    isScreen(event: unknown): boolean {
      const { sender, senderFrame } = (event ?? {}) as { sender?: { mainFrame?: unknown } | null; senderFrame?: unknown };
      const win = screen();
      return !!win && !!sender && sender === win.webContents && senderFrame === sender.mainFrame;
    },
    /** 본 창이 지금 사무실 화면인가. 본 창의 화면이 사라질 때 통로를 뗄지를 여기서 본다. */
    mainIsScreen(win: W): boolean {
      return screen() === win;
    },
    /** 사무실 새 창이 생겼다. 본 창이 보던 사무실을 넘겨받는다. */
    adopt(win: W): void {
      if (popup === win) return;
      popup = win;
      deps.handOver();
      deps.tell(true);
    },
    /** 새 창의 화면이 사라졌다(새로 읽음 · 화면 프로세스가 죽음). 그 창이 사무실 화면이면 통로를 뗀다 — 다시 그린 화면이 다시 붙는다. */
    left(win: W): void {
      if (popup === win) deps.gone();
    },
    /** 새 창이 닫혔다. 통로를 떼고(본 창이 사무실로 돌아오면 다시 붙는다) 본 창에 알린다. */
    closed(win: W): void {
      if (popup !== win) return;
      deps.gone();
      popup = null;
      deps.tell(false);
    },
  };
}
/**
 * 창의 'close' 를 한 번 막고, 그 창이 미뤄 둔 저장을 끝낸 뒤(또는 기다리는 시간이 다 된 뒤) 다시 닫는다. 앱을 끄는 중이면 막지 않는다
 * (그때는 앱 종료가 모든 창을 한꺼번에 기다린다). 저장 마무리가 실패해도 닫는다 — 창이 닫히지 않는 것이 더 나쁘다.
 */
export function closeAfterFlush(
  win: { isDestroyed(): boolean; close(): void },
  deps: { quitting(): boolean; flush(): Promise<unknown> },
): (event: { preventDefault(): void }) => void {
  let flushed = false, flushing = false;
  return (event) => {
    if (flushed || deps.quitting()) return;
    event.preventDefault();
    if (flushing) return;
    flushing = true;
    let flushingNow: Promise<unknown>;
    try { flushingNow = Promise.resolve(deps.flush()); } catch { flushingNow = Promise.resolve(); }
    void flushingNow.catch(() => undefined).then(() => {
      flushed = true;
      if (!win.isDestroyed()) win.close();
    });
  };
}
