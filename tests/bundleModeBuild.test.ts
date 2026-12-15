/**
 * 화면 묶음이 개발 모드로 만들어졌으면 배포 신호(manifest.json)를 쓰지 않는지 지키는 테스트 (v1.155.0)
 *
 * 문제: 같이 그리는 화이트보드가 붙는 방의 이름이 묶을 때의 `import.meta.env.DEV` 로 갈린다(개발 실행은 방 이름 뒤에 '-dev').
 * 빌드하는 셸의 NODE_ENV 가 development 로 잡힌 채 `npm run build` 를 돌리면 개발 모드 묶음이 아무 경고 없이 만들어지고,
 * 그것이 팀 PC 로 나가면 그 PC 들은 시험용 방에 붙어 옛 버전을 쓰는 팀원과 서로의 그림을 보지 못한다.
 *
 * 해결: scripts/bundle-mode.cjs 가 결과물에서 '개발 모드에서만 남는 글자'를 찾고, generate-manifest.js 는 그 글자가 있으면
 * manifest.json 을 쓰지 않는다(개발용 manifest 도 마찬가지 — build:vite 도 배포와 같은 모드로 묶어야 한다).
 *
 * 그 글자가 정말 모드를 가르는지는 2026-12-11 에 같은 소스를 두 모드로 묶어 확인했다(Vite 5.4.21):
 *   - `vite build`(기본 = 배포 모드)의 assets: 'bflow:dev:office-live' 없음, 방 이름 'bflow-whiteboard-shared' 있음
 *   - `NODE_ENV=development vite build` 의 assets: 'bflow:dev:office-live' 있음
 * 여기서는 진짜 빌드를 돌리지 않고 가짜 폴더로 판정과 연결만 본다.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const bundleMode = require(path.join(repoRoot, 'scripts', 'bundle-mode.cjs')) as {
  DEV_BUNDLE_MARKER: string;
  checkBundleMode: (options: { distDir: string; marker?: string }) => { ok: boolean; message: string };
};
const { DEV_BUNDLE_MARKER, checkBundleMode } = bundleMode;

const TOKEN = 'tok-bundle-mode-test';
/** 배포 모드로 묶은 화면 묶음의 한 조각(방 이름은 있고 개발 표지는 없다). */
const RELEASED_CHUNK = `const a="${TOKEN}",room="bflow-whiteboard-shared",key="bflow:dev:whiteboard-keepalive-ms";`;
/** 개발 모드로 묶은 조각(개발 표지가 남는다). */
const DEV_CHUNK = `${RELEASED_CHUNK}const live="${DEV_BUNDLE_MARKER}";`;

// ── 임시 폴더 ─────────────────────────────────────────────────────────
const tempDirs: string[] = [];
test.after(() => {
  for (const dir of tempDirs) {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('bflow-bundle-mode-'));
    rmSync(dir, { recursive: true, force: true });
  }
});

function write(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/**
 * 빌드 결과 폴더를 흉내 낸다. built = vite 가 만든 묶음(dist/assets)의 조각, packaged = 설치 파일에 담기는 사본의 조각(없으면 사본 없음).
 * release 면 `npm run build` 가 끝난 모양(설치 파일 포함), 아니면 `build:vite` 가 끝난 모양이다.
 */
function makeBuild(options: { built?: string | null; packaged?: string | null; release?: boolean } = {}): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'bflow-bundle-mode-'));
  tempDirs.push(root);
  for (const name of ['generate-manifest.js', 'vacation-token.cjs', 'installer-size.cjs', 'bundle-mode.cjs']) {
    mkdirSync(path.join(root, 'scripts'), { recursive: true });
    copyFileSync(path.join(repoRoot, 'scripts', name), path.join(root, 'scripts', name));
  }
  write(path.join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  const dist = path.join(root, 'dist');
  mkdirSync(dist, { recursive: true });
  const built = options.built === undefined ? RELEASED_CHUNK : options.built;
  if (built !== null) {
    write(path.join(dist, 'index.html'), '<html></html>');
    write(path.join(dist, 'assets', 'index-abc.js'), `const start="${TOKEN}";`);
    write(path.join(dist, 'assets', 'OfficeView-def.js'), built);
    write(path.join(dist, 'assets', 'style-abc.css'), '.a{color:red}');
  }
  const packaged = options.packaged === undefined ? (options.release ? RELEASED_CHUNK : null) : options.packaged;
  if (packaged !== null) {
    const screen = path.join(dist, 'win-unpacked', 'resources', 'app', 'dist');
    write(path.join(screen, 'index.html'), '<html></html>');
    write(path.join(screen, 'assets', 'index-abc.js'), `const start="${TOKEN}";`);
    write(path.join(screen, 'assets', 'chunks', 'OfficeView-def.js'), packaged);
  }
  if (options.release) {
    write(path.join(dist, 'win-unpacked', 'BFLOW.exe'), 'runtime');
    write(path.join(dist, 'BFLOW-Setup.exe'), 'installer');
  }
  return root;
}

function generateManifest(root: string, args: string[] = []) {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'generate-manifest.js'), ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    env: { ...process.env, BFLOW_VACATION_TOKEN: TOKEN },
  });
  return {
    status: result.status,
    output: `${result.stdout}\n${result.stderr}`,
    manifestWritten: existsSync(path.join(root, 'dist', 'manifest.json')),
  };
}

// ── 1) 판정 ───────────────────────────────────────────────────────────
test('checkBundleMode — 개발 표지가 없으면 통과하고, 본 곳의 수를 말한다', () => {
  const viteOnly = checkBundleMode({ distDir: path.join(makeBuild(), 'dist') });
  assert.equal(viteOnly.ok, true, viteOnly.message);
  assert.equal(viteOnly.message, '묶음 모드 확인 — 배포 모드 (화면 묶음 1곳에 개발 표지 없음)');

  const release = checkBundleMode({ distDir: path.join(makeBuild({ release: true }), 'dist') });
  assert.equal(release.ok, true, release.message);
  assert.equal(release.message, '묶음 모드 확인 — 배포 모드 (화면 묶음 2곳에 개발 표지 없음)');

  // 배포 모드 묶음에도 남는 글자(방 이름, 숨은 창 시험값의 열쇠)는 개발 표지가 아니다
  assert.ok(RELEASED_CHUNK.includes('bflow-whiteboard-shared') && RELEASED_CHUNK.includes('bflow:dev:whiteboard-keepalive-ms'));
});

test('checkBundleMode — 개발 표지가 있으면 막고, 어디에 있는지 알려 준다', () => {
  // vite 가 만든 묶음에 있다 (build:vite 를 개발 모드로 돌린 모양)
  const builtRoot = makeBuild({ built: DEV_CHUNK });
  const built = checkBundleMode({ distDir: path.join(builtRoot, 'dist') });
  assert.equal(built.ok, false);
  assert.match(built.message, /개발 모드로 만들어졌습니다/);
  assert.match(built.message, /시험용 방\(-dev\)/);
  assert.ok(built.message.includes(`개발 표지 있음: ${path.join(builtRoot, 'dist', 'assets')} (OfficeView-def.js)`), built.message);
  assert.match(built.message, /NODE_ENV/);

  // 설치 파일에 담기는 사본에만 있다 (예전 개발 모드 사본 위에 새 vite 결과만 얹힌 모양) — 하위 폴더의 조각도 본다
  const packagedRoot = makeBuild({ release: true, packaged: DEV_CHUNK });
  const packaged = checkBundleMode({ distDir: path.join(packagedRoot, 'dist') });
  assert.equal(packaged.ok, false);
  assert.ok(packaged.message.includes(path.join('chunks', 'OfficeView-def.js')), packaged.message);
  assert.ok(!packaged.message.includes(`개발 표지 있음: ${path.join(packagedRoot, 'dist', 'assets')} (`), '깨끗한 쪽은 적지 않는다');

  // 둘 다
  const both = checkBundleMode({ distDir: path.join(makeBuild({ release: true, built: DEV_CHUNK, packaged: DEV_CHUNK }), 'dist') });
  assert.equal(both.ok, false);
  assert.equal(both.message.match(/개발 표지 있음:/g)?.length, 2);
});

test('checkBundleMode — 묶음(.js)만 본다. 볼 묶음이 없으면 확인했다고 말하지 않는다', () => {
  // 스타일·소스맵에 같은 글자가 있어도 실행되는 묶음이 아니다
  const root = makeBuild();
  write(path.join(root, 'dist', 'assets', 'style-abc.css'), `/* ${DEV_BUNDLE_MARKER} */`);
  write(path.join(root, 'dist', 'assets', 'OfficeView-def.js.map'), JSON.stringify({ sourcesContent: [`'${DEV_BUNDLE_MARKER}'`] }));
  assert.equal(checkBundleMode({ distDir: path.join(root, 'dist') }).ok, true);

  const none = makeBuild({ built: null });
  const absent = checkBundleMode({ distDir: path.join(none, 'dist') });
  assert.equal(absent.ok, false);
  assert.match(absent.message, /묶음 모드를 확인할 화면 묶음이 없습니다/);
  assert.ok(absent.message.includes(path.join(none, 'dist', 'assets')));
  assert.doesNotMatch(absent.message, /묶음 모드 확인 —/);
});

// ── 2) 배포 신호 파일 (generate-manifest.js) ──────────────────────────
test('generate-manifest — 개발용(build:vite)도 배포 모드 묶음일 때만 manifest.json 을 쓴다', () => {
  const ok = generateManifest(makeBuild(), ['--allow-missing-installer']);
  assert.equal(ok.status, 0, ok.output);
  assert.equal(ok.manifestWritten, true);
  assert.match(ok.output, /\[generate-manifest\] 묶음 모드 확인 — 배포 모드/);

  const blocked = generateManifest(makeBuild({ built: DEV_CHUNK }), ['--allow-missing-installer']);
  assert.notEqual(blocked.status, 0, blocked.output);
  assert.equal(blocked.manifestWritten, false, '개발 모드 묶음에는 배포 신호를 쓰지 않는다');
  assert.match(blocked.output, /\[generate-manifest\] 화면 묶음이 개발 모드로 만들어졌습니다/);
  assert.match(blocked.output, /manifest를 만들지 않았습니다/);
  assert.doesNotMatch(blocked.output, /묶음 모드 확인 —/);
});

test('generate-manifest — 배포용: 두 묶음 모두 배포 모드일 때만 쓴다', () => {
  const ok = generateManifest(makeBuild({ release: true }));
  assert.equal(ok.status, 0, ok.output);
  assert.equal(ok.manifestWritten, true);
  assert.match(ok.output, /묶음 모드 확인 — 배포 모드 \(화면 묶음 2곳에 개발 표지 없음\)/);
  // 기존 확인들도 그대로 돈다
  assert.match(ok.output, /설치 파일 크기 확인/);
  assert.match(ok.output, /휴가 연동 토큰 확인/);
  assert.match(ok.output, /앱 묶음 확인 —/);

  for (const [label, options] of [
    ['vite 결과가 개발 모드', { release: true, built: DEV_CHUNK }],
    ['설치 파일용 사본이 개발 모드', { release: true, packaged: DEV_CHUNK }],
    ['둘 다 개발 모드', { release: true, built: DEV_CHUNK, packaged: DEV_CHUNK }],
  ] as const) {
    const blocked = generateManifest(makeBuild(options));
    assert.notEqual(blocked.status, 0, `${label}: ${blocked.output}`);
    assert.equal(blocked.manifestWritten, false, `${label}: manifest 를 쓰면 안 된다`);
    assert.match(blocked.output, /화면 묶음이 개발 모드로 만들어졌습니다/, label);
    assert.ok(!blocked.output.includes(TOKEN), label);
  }
});

// ── 3) 연결 ───────────────────────────────────────────────────────────
test('generate-manifest — 묶음 모드는 기존 확인들 뒤, manifest 를 쓰기 전에 본다(기존 확인의 순서는 그대로)', () => {
  const generator = readFileSync(path.join(repoRoot, 'scripts', 'generate-manifest.js'), 'utf8');
  const order = [
    'checkInstallerSize(manifest.installer.sizeBytes)',
    'checkReleaseVacationToken({ root, distDir })',
    "path.join(winUnpacked, 'resources', 'app', 'dist')",
    'checkBundleMode({ distDir })',
    'fs.writeFileSync(out,',
  ].map((piece) => {
    assert.equal(generator.split(piece).length, 2, `${piece} 는 한 번만 나온다`);
    return generator.indexOf(piece);
  });
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(generator.includes("const { checkBundleMode } = require('./bundle-mode.cjs');"));
  // 묶음 모드 확인은 개발용 manifest 에서도 돈다 — allowMissingInstaller 안에 넣지 않는다
  const before = generator.slice(0, generator.indexOf('const bundleModeCheck = checkBundleMode({ distDir });'));
  assert.ok(before.trimEnd().endsWith('*/'), '바로 앞은 설명 주석이다(조건문 안이 아니다)');
  assert.equal(before.split('{').length, before.split('}').length, '앞의 블록이 모두 닫힌 자리');
});

test('개발 표지는 개발 실행에서만 읽는 열쇠이고, 방 이름은 같은 깃발로 갈린다', () => {
  assert.equal(DEV_BUNDLE_MARKER, 'bflow:dev:office-live');
  const liveRun = readFileSync(path.join(repoRoot, 'src', 'components', 'widgets', 'whiteboard', 'liveRun.ts'), 'utf8');
  assert.ok(liveRun.includes(`export const OFFICE_LIVE_IN_PREVIEW_TEST_KEY = '${DEV_BUNDLE_MARKER}';`));
  // 그 열쇠는 `import.meta.env.DEV === true &&` 뒤의 한 곳에서만 읽는다 — 배포 모드에서는 묶는 도구가 그 가지를 지운다
  assert.match(liveRun, /return import\.meta\.env\.DEV === true && readTestValue\(OFFICE_LIVE_IN_PREVIEW_TEST_KEY\) === '1';/);
  assert.equal(liveRun.match(/OFFICE_LIVE_IN_PREVIEW_TEST_KEY/g)?.length, 2, '정한 곳과 읽는 곳');
  // 방 이름을 가르는 것도 같은 깃발이다
  assert.match(liveRun, /return \{ dev: import\.meta\.env\.DEV === true, preview: isExplicitPlaygroundPreviewMode\(\) \};/);

  // 소스의 다른 곳에는 그 글자도, 그 열쇠의 이름도 없다(배포 모드 묶음에 남을 길이 없다)
  const holders: string[] = [], callers: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx|css|html)$/.test(entry.name)) {
        const text = readFileSync(full, 'utf8'), name = path.relative(repoRoot, full).replace(/\\/g, '/');
        if (text.includes(DEV_BUNDLE_MARKER) || text.includes('OFFICE_LIVE_IN_PREVIEW_TEST_KEY')) holders.push(name);
        if (/\bofficeLiveInPreview\(\)/.test(text) && name !== 'src/components/widgets/whiteboard/liveRun.ts') callers.push(name);
      }
    }
  };
  walk(path.join(repoRoot, 'src'));
  walk(path.join(repoRoot, 'electron'));
  assert.deepEqual(holders, ['src/components/widgets/whiteboard/liveRun.ts']);

  // 그 열쇠를 읽는 함수를 화면이 실제로 불러야 한다. 부르는 곳이 없으면 묶는 도구가 개발 모드에서도 함수와 글자를 통째로 지워
  // 개발 모드 묶음에 표지가 남지 않고, 그 묶음이 '배포 모드'로 읽힌다(이 확인이 조용히 꺼진다).
  // 부르는 곳을 옮기면 여기를 따라 고치고, 없애려면 표지를 개발 모드에서만 남는 다른 글자로 바꾼다.
  assert.ok(callers.includes('src/features/office/OfficeView.tsx'), `officeLiveInPreview() 를 부르는 곳: ${callers.join(', ') || '없음'}`);
  const officeView = readFileSync(path.join(repoRoot, 'src', 'features', 'office', 'OfficeView.tsx'), 'utf8');
  assert.ok(officeView.includes("import { officeLiveInPreview } from '@/components/widgets/whiteboard/liveRun';"));
  assert.match(officeView, /mode=\{officeWhiteboardMode\(board\.number, \{ preview: isExplicitPlaygroundPreviewMode\(\) && !officeLiveInPreview\(\), key: !!LIVEBLOCKS_PUBLIC_KEY \}\)\}/);
});

test('package.json — 두 빌드 모두 기본(배포) 모드로 묶고, 이 테스트가 배포 빌드의 테스트 묶음에 들어 있다', () => {
  const scripts = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts as Record<string, string>;
  for (const name of ['build', 'build:vite']) {
    assert.match(scripts[name], /&& vite build && /, name);
    assert.doesNotMatch(scripts[name], /--mode|NODE_ENV/, `${name}: 모드를 바꾸지 않는다`);
    assert.ok(scripts[name].includes('npm run test:auto-update'), name);
  }
  assert.ok(scripts['build:vite'].endsWith('node scripts/generate-manifest.js --allow-missing-installer'));
  assert.ok(scripts.build.endsWith(' && node scripts/generate-manifest.js'));
  assert.ok(scripts['test:auto-update'].includes('./tests/bundleModeBuild.test.ts'));
});
