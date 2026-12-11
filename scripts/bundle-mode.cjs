/**
 * 화면 묶음이 배포 모드로 만들어졌는지 확인한다 (v1.155.0).
 *
 * 왜: 같이 그리는 화이트보드가 붙는 방의 이름이 묶을 때의 `import.meta.env.DEV` 로 갈린다
 * (src/shared/whiteboardLive.ts 의 whiteboardLiveRoomId — 개발 실행은 방 이름 뒤에 '-dev' 를 붙인다).
 * 묶음이 개발 모드로 만들어진 채(빌드하는 셸의 NODE_ENV 가 development 인 경우 등) 팀 PC 로 나가면,
 * 그 PC 들은 시험용 방('-dev')에 붙어 옛 버전을 쓰는 팀원과 서로의 그림을 보지 못하고, 닫을 때 남기는 공유 사본도 쓰지 않는다.
 * 빌드는 아무 경고 없이 통과하므로 결과물에서 직접 본다.
 *
 * 어떻게: 개발 모드에서만 묶음에 남는 글자(개발 표지)를 찾는다. 'bflow:dev:office-live' 는
 * src/components/widgets/whiteboard/liveRun.ts 의 OFFICE_LIVE_IN_PREVIEW_TEST_KEY 이고 `import.meta.env.DEV === true && …` 뒤에서만
 * 읽힌다. 배포 모드에서는 묶는 도구가 그 가지를 통째로 지워 글자가 남지 않고, 개발 모드에서는 남는다
 * (2026-12-11 에 두 모드로 묶어 확인 — tests/bundleModeBuild.test.ts 머리말).
 * 그 글자를 배포 모드에서도 쓰게 고치면 이 확인이 배포를 막는다 — 그때는 개발 모드에서만 남는 다른 글자로 바꾼다.
 *
 * 보는 곳: vite 가 만든 dist/assets(반드시 있어야 한다)와, 있으면 설치 파일에 담기는 사본
 * dist/win-unpacked/resources/app/dist/assets. 설치 파일(BFLOW-Setup.exe)은 압축돼 있어 속을 볼 수 없으므로
 * 같은 빌드에서 함께 만들어지는 이 사본으로 확인한다(배포용은 휴가 토큰 확인이 사본이 있는지를 먼저 본다).
 */
const fs = require('fs');
const path = require('path');

/** 개발 모드로 묶었을 때만 화면 묶음에 남는 글자. */
const DEV_BUNDLE_MARKER = 'bflow:dev:office-live';

function isDirectory(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/** dir 아래 .js 파일 가운데 marker 를 담은 파일들(dir 기준 경로). */
function filesContaining(dir, marker, base = dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...filesContaining(full, marker, base));
    } else if (entry.isFile() && entry.name.endsWith('.js') && fs.readFileSync(full).includes(marker)) {
      found.push(path.relative(base, full));
    }
  }
  return found;
}

/**
 * 화면 묶음이 배포 모드인지 본다. 개발용 manifest(build:vite)에서도 본다 — build:vite 도 배포와 같은 모드로 묶는다.
 * @param {{ distDir: string, marker?: string }} options
 * @returns {{ ok: boolean, message: string }}
 */
function checkBundleMode({ distDir, marker = DEV_BUNDLE_MARKER }) {
  const builtDir = path.join(distDir, 'assets');
  const packagedDir = path.join(distDir, 'win-unpacked', 'resources', 'app', 'dist', 'assets');
  if (!isDirectory(builtDir)) {
    return {
      ok: false,
      message: [
        '묶음 모드를 확인할 화면 묶음이 없습니다.',
        `  없음: ${builtDir}`,
        '  vite build 가 끝난 뒤에 다시 실행하세요.',
      ].join('\n'),
    };
  }
  const bundleDirs = [builtDir, ...(isDirectory(packagedDir) ? [packagedDir] : [])];
  const inDevMode = bundleDirs
    .map((dir) => ({ dir, files: filesContaining(dir, marker) }))
    .filter((hit) => hit.files.length > 0);
  if (inDevMode.length > 0) {
    return {
      ok: false,
      message: [
        '화면 묶음이 개발 모드로 만들어졌습니다 — 이대로 나가면 팀 PC 가 같이 그리는 화이트보드의 시험용 방(-dev)에 붙습니다.',
        ...inDevMode.map((hit) => `  개발 표지 있음: ${hit.dir} (${hit.files.slice(0, 3).join(', ')}${hit.files.length > 3 ? ` 외 ${hit.files.length - 3}개` : ''})`),
        '  빌드하는 셸의 NODE_ENV 가 development 로 잡혀 있지 않은지 확인하고(비우거나 production), 빌드를 처음부터 다시 돌리세요.',
      ].join('\n'),
    };
  }
  return { ok: true, message: `묶음 모드 확인 — 배포 모드 (화면 묶음 ${bundleDirs.length}곳에 개발 표지 없음)` };
}

module.exports = { DEV_BUNDLE_MARKER, checkBundleMode };
