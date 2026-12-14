import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { test } from 'node:test';
import launch from '../api/launch.mjs';

const ticket = 'a'.repeat(64);

async function serve(value, method = 'GET') {
  const response = {
    headers: {},
    setHeader(key, header) { this.headers[key] = header; },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body; return this; },
  };
  return launch({ query: { ticket: value }, method }, response);
}

test('배포 폴더에 실행 모듈을 남기지 않는다', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  const entry = html.match(/data-entry="(\/assets\/[\w-]+\.js)"/)?.[1];
  assert.ok(entry);
  assert.doesNotMatch(html, /<script type="module"/);
  await assert.rejects(access('dist' + entry), { code: 'ENOENT' });
  assert.ok((await readFile('private/game-entry.txt')).length > 0);
});

test('유효한 실행권이 없으면 실행 코드를 전송하지 않는다', async (t) => {
  const redeem = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }));
  for (const bad of [undefined, 'short', [ticket, ticket]]) {
    assert.equal((await serve(bad)).code, 403);
  }
  assert.equal((await serve(ticket, 'HEAD')).code, 403);
  assert.equal(redeem.mock.callCount(), 0);
  const rejected = await serve(ticket);
  assert.equal(rejected.code, 403);
  assert.equal(rejected.body, undefined);
  redeem.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal((await serve(ticket)).code, 503);
});

test('해당 게임의 실행권을 소비한 응답만 캐시 없이 전달한다', async (t) => {
  const redeem = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const result = await serve(ticket);
  const [url, options] = redeem.mock.calls[0].arguments;
  assert.equal(url, 'https://api.wibble.guru/api/preview/redeem');
  assert.equal(options.method, 'POST');
  assert.deepEqual(JSON.parse(options.body), { slug: 'midnight-store', ticket });
  assert.equal(result.code, 200);
  assert.equal(result.headers['Cache-Control'], 'private, no-store');
  assert.equal(result.headers['Vercel-CDN-Cache-Control'], 'no-store');
  assert.deepEqual(result.body, await readFile('private/game-entry.txt'));
});
