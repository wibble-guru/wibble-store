import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Vite가 만든 진입 모듈은 서버 함수에만 포함한다. 빌드 형식이 달라지면 공개 배포를 중단한다.
const html = await readFile('dist/index.html', 'utf8');
const modules = [...html.matchAll(/<script type="module" crossorigin src="\.?\/(assets\/[\w-]+\.js)"><\/script>/g)];
if (modules.length !== 1) throw new Error('Expected one Vite entry module');
const [tag, entry] = modules[0];
await mkdir('private', { recursive: true });
await rename(join('dist', entry), 'private/game-entry.txt');
const bootstrap = await readFile('scripts/launch.js', 'utf8');
await writeFile('dist/launch.js', bootstrap);
await writeFile('dist/index.html', html.replace(tag, `<script defer src="/launch.js" data-entry="/${entry}"></script>`));
