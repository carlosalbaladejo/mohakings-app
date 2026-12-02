import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';

const poster = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR4kAAAAASUVORK5CYII=';
const workerUrl = process.env.MOHAKINGS_TEST_WORKER_URL;
const passwordForWorker = 'fictional-test-password';

async function localPreview(t) {
  const state = await mkdtemp(join(tmpdir(), 'mohakings-test-'));
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(process.execPath, ['preview/server.mjs'], {
    env: { ...process.env, MOHAKINGS_BIND: '127.0.0.1', MOHAKINGS_PORT: port, MOHAKINGS_STATE_DIR: state },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'close');
  t.after(async () => {
    child.kill();
    await exited;
    await rm(state, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + port;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await fetch(base).then(r => r.ok, () => false)) {
      return { base, password: (await readFile(join(state, 'admin-password'), 'utf8')).trim() };
    }
    await delay(50);
  }
  throw new Error('Local test server did not start');
}

test('migration preserves legacy publications, media references and ordering', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(await readFile('cloudflare/migrations/0001_league.sql', 'utf8'));
    db.exec("INSERT INTO publications VALUES ('puntos','2099-01-01',NULL,'fixture',3)");
    db.exec("INSERT INTO media VALUES ('fixture',0,'image/png',1,'AA==')");
    db.exec(await readFile('cloudflare/migrations/0006_publications_and_rankings.sql', 'utf8'));
    const row = db.prepare('SELECT * FROM publications').get();
    assert.deepEqual([row.kind, row.date, row.revision, row.publication_order], ['puntos', '2099-01-01', 'fixture', 3]);
    assert.equal(db.prepare("SELECT size FROM media WHERE revision='fixture'").get().size, 1);
    assert.equal(db.prepare('SELECT count(*) AS total FROM stat_totals').get().total, 0);
  } finally {
    db.close();
  }
});

for (const environment of ['local', ...(workerUrl ? ['worker'] : [])]) {
  test(environment + ': admin publishes, ranks, corrects and serves images', { timeout: 15000 }, async t => {
    if (workerUrl && environment === 'worker') assert.equal(new URL(workerUrl).hostname, '127.0.0.1');
    const { base, password } = environment === 'local' ? await localPreview(t) : { base: workerUrl, password: passwordForWorker };
    const call = (path, body, cookie, origin = base) => fetch(base + path, body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });
    const data = async (path, body, cookie, status = 200) => {
      const result = await call(path, body, cookie);
      assert.equal(result.status, status, path);
      return result.json();
    };
    const publish = '/api/admin/publicacion';
    const payload = { kind: 'generica', title: ' Aviso <prueba> ', text: 'Primera línea\nSegunda', poster };
    assert.equal((await call(publish, payload)).status, 401);
    const auth = await call('/api/admin/login', { password });
    assert.equal(auth.status, 200);
    const cookie = auth.headers.get('set-cookie').split(';')[0];
    assert.equal((await call(publish, payload, cookie, 'https://other.invalid')).status, 403);
    for (const invalid of [{ text: ' ' }, { poster: 'YQ==' }, { title: 'x'.repeat(121) }]) {
      assert.equal((await call(publish, { ...payload, ...invalid }, cookie)).status, 400);
    }
    const originalFeed = await data('/api/carteles');
    const generic = await data(publish, payload, cookie, 201);
    const second = await data(publish, { ...payload, title: 'Otro aviso' }, cookie, 201);
    assert.notEqual(generic.revision, second.revision);
    const feed = await data('/api/carteles');
    assert.deepEqual(feed.slice(2), originalFeed);
    assert.deepEqual(feed[0], { kind: 'generica', revision: second.revision, title: 'Otro aviso', text: payload.text });
    assert.deepEqual(feed[1], { kind: 'generica', revision: generic.revision, title: 'Aviso <prueba>', text: payload.text });
    const media = await call('/carteles/' + generic.revision);
    assert.equal(media.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await media.arrayBuffer()), Buffer.from(poster, 'base64'));

    const roster = (await data('/api/liga')).players.slice(0, 16).map(p => p.id);
    const sides = [roster.slice(0, 8), roster.slice(8)];
    const date = '2099-07-14';
    await data(publish, { kind: 'alineacion', date, roster: sides, poster }, cookie, 201);
    const stats = sides.map(side => side.map(id => ({ id, goals: 1, assists: 0, yellow: 0, red: 0, late: false, points: 4 })));
    assert.equal((await call(publish, { kind: 'puntos', date, stats, poster }, cookie)).status, 400);
    stats[0][0].mvp = true;
    stats[0][0].award = 'the-wall';
    stats[1][0].award = 'god-like';
    assert.equal((await call(publish, { kind: 'puntos', date, stats, poster }, cookie)).status, 400);
    delete stats[1][0].award;
    const points = await data(publish, { kind: 'puntos', date, stats, poster }, cookie, 201);
    stats[0][0].goals = 3;
    stats[0][0].points = 9;
    await data('/api/admin/resultado', { date, stats }, cookie);
    const saved = (await data('/api/liga')).history.find(item => item.date === date);
    assert.deepEqual(saved.score, [10, 8]);
    assert.equal(saved.sides[0][0].points, 9);
    assert.equal((await data('/api/carteles'))[0].revision, points.revision);
    assert.equal(saved.sides[0][0].mvp, true);
    assert.equal(saved.sides[0][0].award, 'the-wall');
    const changed = await data(publish, { kind: 'generica', editRevision: generic.revision, title: 'Editado', text: 'Nuevo texto' }, cookie, 201);
    assert.equal(changed.revision, generic.revision);
    const editedFeed = await data('/api/carteles');
    assert.equal(editedFeed.find(post => post.revision === generic.revision).title, 'Editado');
    assert.equal(editedFeed[0].revision, points.revision);
    for (const revision of [generic.revision, points.revision]) {
      await data('/api/admin/borrar-publicacion', { revision }, cookie);
      assert.equal((await call('/carteles/' + revision)).status, 404);
    }
    assert((await data('/api/liga')).history.some(match => match.date === date));
    await data('/api/admin/logout', {}, cookie);
    assert.equal((await call(publish, payload, cookie)).status, 401);
  });
}
