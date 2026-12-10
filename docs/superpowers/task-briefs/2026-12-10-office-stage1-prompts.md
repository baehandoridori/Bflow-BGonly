# Claude Code에 붙여 넣을 프롬프트 — 사무실 대시보드 1단계 (2026-12-10)

이 파일은 한솔이 보는 사용 설명서다. Claude Code 세션은 이 파일을 읽지 않는다(세션이 읽는 것은 `2026-12-10-office-common.md`와 PR별 브리프 `2026-12-10-office-pr-1-N.md`).

## 쓰는 법

1. `C:\Bflow-BGonly`에서 Claude Code 세션을 새로 연다(워크트리 자동 생성 OK). **프롬프트 하나에 세션 하나, PR 하나.**
2. 표의 모델을 고른다. `/model`을 치고 목록에서 고르면 된다. 고른 모델은 다음 세션에도 남으니, 세션을 열 때마다 `/status`로 한 번 본다.
3. 아래에서 해당 칸을 그대로 복사해 붙여 넣는다.
4. Claude Code가 10줄 계획을 보고하고 바로 작업한다. 중간에 물어 오는 것만 답하면 된다.
5. 머지 보고가 오면 "끝나면 볼 것"을 앱(미리보기)에서 확인하고 다음 칸으로 간다. 앞 PR이 머지된 뒤에 다음 PR을 시작한다.

| 순서 | 무엇 | 모델 | 끝나면 한솔이 볼 것 |
|---|---|---|---|
| 0 | 문서 넣기 (한 번만) | Opus 5.5 | `main`의 `docs/superpowers/task-briefs/`에 `2026-12-10-office-common.md`가 있다 |
| 0-1 | 스킬 설치 (선택) | Opus 5.5 | 설치 전에 보여 주는 파일 목록 |
| 1-1 | 무대 뼈대 | Fable 5.2 | 사이드바의 "사무실"을 눌러 빈 방을 걸어 다닌다 |
| 1-2 | 꾸미기: 가구 | Opus 5.5 | 가구를 놓고 옮기고 돌린다. 껐다 켜도 남아 있다 |
| 1-3 | 꾸미기: 공간 | Fable 5.2 | 중간에 벽 처리 캡처를 보고 답한다. 방을 하나 더 만들어 문으로 잇는다 |
| 1-4 | 도트 편집기 | Opus 5.5 | 캐릭터를 그려서 걸어 본다. 그림을 그려 사무실에 놓는다 |
| 1-5 | 보드와 내 자리 | Opus 5.5 | 처음에 두 가지를 묻는다(Liveblocks 요금제, 일정표 모양). 내 자리에서 대시보드가 열린다 |
| 1-6 | 공지 게시판 | Opus 5.5 | 미리보기에서 메모지를 붙인다. 서버 반영은 "적용"이라고 말할 때 |
| 1-7 | 방구와 환기 | Opus 5.5 | G로 뀌고, 창문을 열어 뺀다 |

배포와 서버 반영은 한솔이 "배포", "적용"이라고 말할 때만 하도록 common 문서에 적어 두었다.

---

## 0. 문서 넣기 (한 번만)

문서가 아직 `main`에 없을 때만 한다. 이미 머지돼 있으면 건너뛴다.

```
원격 브랜치 `사무실/00-설계문서`를 문서 전용 PR로 만들어 main에 머지한다(merge commit).
먼저 `git diff --stat origin/main...origin/사무실/00-설계문서`로 바뀐 파일이 docs/superpowers/ 아래뿐인지 확인하고, 아니면 멈추고 알린다.
문서만 바뀌므로 빌드, 리뷰 절차, 업데이트 노트, 버전 올리기는 하지 않는다. PR 본문은 세 줄이면 된다.
문서 내용은 읽지 않는다. 다른 작업은 하지 않는다.
```

## 0-1. 스킬 설치 (선택)

없어도 진행된다. 브리프에 필요한 수치와 자리가 다 들어 있다. three와 서버 표 작업의 실수를 줄이고 싶을 때만 한다.

```
아래 스킬을 내 사용자 폴더에(전역으로) 설치한다. 레포 폴더에는 넣지 않고 커밋하지 않는다.
설치하기 전에 스킬마다 받을 파일 목록과 크기를 보여 주고 내 답을 기다린다. 실행 파일이나 스크립트가 든 스킬은 설치하지 않는다.
- npx skills add cloudai-x/threejs-skills 에서 네 개: threejs-fundamentals, threejs-textures, threejs-shaders, threejs-performance
- npx skills add supabase/agent-skills 에서 한 개: supabase-postgres-best-practices
다른 작업은 하지 않는다.
```

---

## PR 1-1 무대 뼈대

```
bflow-사무실대시보드 PR 1-1을 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-1.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-2 꾸미기: 가구

```
bflow-사무실대시보드 PR 1-2를 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-2.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-3 꾸미기: 공간

```
bflow-사무실대시보드 PR 1-3을 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-3.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-4 도트 편집기

```
bflow-사무실대시보드 PR 1-4를 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-4.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-5 보드와 내 자리

```
bflow-사무실대시보드 PR 1-5를 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-5.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-6 공지 게시판

```
bflow-사무실대시보드 PR 1-6을 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-6.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

## PR 1-7 방구와 환기

```
bflow-사무실대시보드 PR 1-7을 진행한다.
먼저 이 두 파일만 읽는다.
- docs/superpowers/task-briefs/2026-12-10-office-common.md
- docs/superpowers/task-briefs/2026-12-10-office-pr-1-7.md
거기 적힌 줄 범위만 더 읽고, 계획을 10줄 안으로 보고한 뒤 바로 시작한다.
```

---

## 밤새 한 번에 돌리기

퇴근하면서 걸어 두고 아침에 써 보는 방식이다. 규칙은 `2026-12-10-office-night-run.md`에 있다. 요약하면:

- 밤새 만든 것은 통합 브랜치 `사무실/1단계-통합`에만 쌓인다. **main, 배포, 서버는 건드리지 않는다.**
- 순서는 1-1 → 1-2 → 1-3 → 1-4 → 1-5 → 1-7. 서버 표를 만드는 1-6은 빼 두었다(한솔이 있을 때 한다).
- 브리프가 "한솔에게 묻는다"고 한 곳은 묻지 않고 기본값으로 가고, 아침 보고에 적는다.
- 어디서든 검증이 안 풀리면 거기서 멈춘다. 그때까지 머지된 것은 써 볼 수 있다.

걸어 두기 전에: PC가 절전으로 들어가지 않게 하고, Claude Code 창을 닫지 않는다. 평소 혼자 돌릴 때 쓰는 승인 방식 그대로 시작한다(중간에 승인을 묻는 창이 뜨면 거기서 멈춘다). 모델은 Opus 5.5로 시작한다. 사용 한도에 걸리면 그 자리에서 멈추고 아침까지 기다린다.

```
bflow-사무실대시보드 1단계를 밤새 이어서 진행한다. 나는 자리에 없고, 아침에 써 볼 것이다.
먼저 docs/superpowers/task-briefs/2026-12-10-office-night-run.md 를 읽고 그대로 따른다. main에 그 파일이 없으면 `git show origin/사무실/00-설계문서:docs/superpowers/task-briefs/2026-12-10-office-night-run.md` 로 읽는다.
너는 진행만 맡는다. 통합 브랜치를 준비하고, PR 하나에 서브에이전트 하나씩 차례로 맡기고, 머지를 확인하고, 아침 보고를 덧붙인다. 설계 문서와 브리프는 네가 읽지 않는다(서브에이전트가 읽는다).
나에게 묻지 않는다. 멈추는 조건에 걸리면 보고서에 적고 끝낸다.
```

**아침에**

1. 보고서를 본다: GitHub의 브랜치 `사무실/1단계-통합` → `docs/superpowers/plans/2026-12-11-office-night-report.md`. 끝난 것, 멈춘 곳, 써 볼 것, 써 보는 법(폴더 경로 포함)이 적혀 있다.
2. 써 본다. 미리보기(가짜 데이터)가 가장 쉽고, 실제 앱으로 보려면 설치된 B flow를 트레이까지 끈 뒤 보고서의 폴더에서 `npm run dev`.
3. 중간에 끊겨 있으면 이어서 돌린다:

```
bflow-사무실대시보드 밤샘 실행을 이어서 한다.
docs/superpowers/task-briefs/2026-12-10-office-night-run.md 와, 통합 브랜치의 docs/superpowers/plans/2026-12-11-office-night-report.md 를 읽고, 끝난 PR 다음부터 한다. 이번에는 내가 자리에 있으니 정할 것은 물어도 된다.
```

4. 마음에 들면 main으로 올린다(배포는 따로 "배포"라고 말할 때):

```
통합 브랜치 `사무실/1단계-통합`을 main에 올린다. PR 하나로 만들고 `pr-creator` 스킬로 쓴다. 버전과 DEVLOG/update-notes.json(비개발자 톤, 아직 팀에는 안 보이는 준비 작업)을 넣는다.
올리기 전에 `npm run build:vite`를 한 번 돌리고 `codex-review-loop`로 리뷰한다. 배포는 하지 않는다.
```

---

## 세션이 끊겼을 때 이어서 하기

같은 PR을 새 세션에서 이어 갈 때 쓴다. 숫자와 브랜치 이름만 바꾼다.

```
bflow-사무실대시보드 PR 1-1을 이어서 한다. 브랜치는 `사무실/11-무대`다.
common 문서와 pr-1-1 브리프를 읽고, `git log --oneline -15 사무실/11-무대`를 브리프의 "하는 순서"와 맞춰 본 뒤 남은 것부터 한다.
```

## 왜 프롬프트가 짧은가

찾는 일을 미리 해 두었기 때문이다. common 문서에 설계 문서·맛보기·레포의 줄 지도가 있고, 브리프에 그 PR이 읽을 줄과 하는 순서, 완료 기준이 있다. 세션은 큰 문서(설계 609줄, 맛보기 2,240줄, `AGENTS.md` 83KB, `tasks/lessons.md` 101KB)를 통째로 읽지 않고 적힌 줄만 읽는다. PR이 끝날 때마다 세션이 common 문서 7절에 "지금까지 만든 것"을 적어서, 다음 세션은 그것만 읽고 이어 간다.

## 2단계

1단계가 끝난 뒤, 그때의 코드에 맞춰 브리프를 새로 쓴다. 시작 전에 한솔이 확인할 것: Supabase의 이번 달 Realtime 메시지 수, 시험에 쓸 두 번째 계정.
