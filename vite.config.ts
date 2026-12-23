import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import fs from 'fs';
import path from 'path';
import pkg from './package.json';
import { describeVacationTokenSource, findMainCheckoutRoot, resolveVacationToken } from './scripts/vacation-token.cjs';

const rendererOnly = process.env.BFLOW_RENDERER_ONLY === '1';
const workspaceNodeModules = path.resolve(__dirname, 'node_modules');
const realWorkspaceNodeModules = fs.existsSync(workspaceNodeModules)
  ? fs.realpathSync(workspaceNodeModules)
  : workspaceNodeModules;

/**
 * 휴가 API 토큰(x-bflow-token) — 번들에 넣을 값.
 * 셸 환경변수 → 이 폴더의 `.env.local` → (워크트리라면) 메인 체크아웃의 `.env.local` 순서로 찾는다.
 * 워크트리에는 `.env.local` 이 없어서 예전엔 토큰이 빈 채로 빌드됐다(scripts/vacation-token.cjs 머리말).
 * 비어 있어도 개발 빌드는 통과한다 — 배포 빌드(npm run build)는 토큰이 없으면 멈춘다.
 */
function vacationTokenFor(mode: string): string {
  const resolved = resolveVacationToken({ root: __dirname, mode });
  if (!resolved.token) {
    const why = resolved.problem ? `적힌 값을 읽을 수 없음(${resolved.file})` : '찾지 못함';
    console.warn(`[vacation-token] 휴가 연동 토큰 ${why} — 이 빌드는 휴가 연동이 되지 않습니다(개발 확인용으로만 쓰세요).`);
  } else if (resolved.source === 'main-checkout') {
    console.info(`[vacation-token] 휴가 연동 토큰 출처: ${describeVacationTokenSource(resolved)}`);
  }
  return resolved.token;
}

// 팀용 카드 이름은 빌드 PC에만 둔다. 수순을 재현할 때 추첨 대상의 수가 달라지지 않도록 확인한다.
function officeCardCast() {
  const file = path.join(findMainCheckoutRoot(__dirname) ?? __dirname, 'baeside-cards.local');
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  function labels(key: string, count: number): string[] {
    const list = data?.[key];
    if (!Array.isArray(list) || list.length !== count || !list.every(s => typeof s === 'string' && s.trim())) {
      throw new Error('baeside-cards.local에서 ' + key + ' 항목 ' + count + '개를 확인하세요.');
    }
    return list;
  }
  return { targets: labels('targets', 3), crew: labels('crew', 6), jokers: labels('jokers', 2) };
}

/**
 * '미친놈들 아케이드'의 명훈카와 그림 — GitHub 에 올리지 않기로 해서(한솔 2026-12-22) git 이 무시하는 파일에서 묶을 때만 읽는다.
 * 이 폴더 → 메인 체크아웃 순서로 찾고, 없으면 코드로 그린 분홍 인형이 대신한다(render/crazyCast.ts). 내 캐릭터는 개발 실행에만 넣는다.
 */
function officeCrazyCast(mode: string) {
  const file = [__dirname, findMainCheckoutRoot(__dirname)].filter(root => root !== null && root !== undefined)
    .map(root => path.join(root, 'crazy-arcade.local')).find(candidate => fs.existsSync(candidate));
  if (mode === 'production') console.info(`[crazy-arcade] 명훈카와 그림: ${file ?? '파일이 없어 분홍 인형으로 대신합니다(배포 전에 crazy-arcade.local 을 확인하세요)'}`);
  if (!file) return null;
  try {
    const { mh = null, me = null } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { mh, me: mode === 'production' ? null : me };
  } catch (error) {
    console.warn(`[crazy-arcade] ${file} 을 읽지 못해 분홍 인형으로 대신합니다: ${error}`);
    return null;
  }
}

export default defineConfig(({ mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BFLOW_CARD_CAST__: JSON.stringify(officeCardCast()),
    __BFLOW_CRAZY_CAST__: JSON.stringify(officeCrazyCast(mode)),
    __BFLOW_VACATION_TOKEN__: JSON.stringify(vacationTokenFor(mode)),
  },
  plugins: [
    react(),
    ...(!rendererOnly
      ? [
          electron([
            {
              entry: 'electron/main.ts',
              vite: {
                // 메인 묶음은 위 define 을 물려받지 않는다(configFile: false) — 서버 요청 머리글의 앱 버전용.
                define: {
                  __APP_VERSION__: JSON.stringify(pkg.version),
                },
                build: {
                  outDir: 'dist-electron',
                  rollupOptions: {
                    external: ['ws', 'bufferutil', 'utf-8-validate', 'googleapis', 'google-auth-library'],
                  },
                },
              },
            },
            {
              entry: 'electron/preload.ts',
              onstart(args) {
                args.reload();
              },
              vite: {
                build: {
                  outDir: 'dist-electron',
                },
              },
            },
            {
              // BAE경 모델 일꾼 (utilityProcess) → dist-electron/modelWorker.js. 계산 엔진(onnxruntime-node, 네이티브)은 묶지 않고
              // 앱의 node_modules 에서 읽는다. onstart 를 두지 않는다 — 이 묶음이 마지막에 끝나면 main 과 같이 앱을 띄워야 한다.
              entry: 'electron/bae/model/modelWorker.ts',
              vite: {
                build: {
                  outDir: 'dist-electron',
                  rollupOptions: {
                    external: ['onnxruntime-node'],
                  },
                },
              },
            },
          ]),
        ]
      : []),
    renderer(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    fs: {
      allow: [
        __dirname,
        workspaceNodeModules,
        realWorkspaceNodeModules,
      ],
    },
  },
  build: {
    rollupOptions: {
      output: {
        // vendor-react: vite-plugin-electron-renderer가 externalize 처리 → 별도 청크 무의미
        // vendor-supabase: 렌더러에서 직접 import 없음 (메인 프로세스 IPC 경유) → 빈 청크라 제거
        // clsx: 40+ 라우트에서 cn() 경유로 사용되므로 별도 청크로 묶지 않음 (Rollup 자동 청킹에 위임)
        manualChunks: {
          'vendor-grid': ['react-grid-layout'],
          'vendor-motion': ['framer-motion'],
          'vendor-ui': ['lucide-react', 'sonner'],
        },
      },
    },
  },
}));
