import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate as nextTurn } from 'node:timers/promises';

// Importar el archivo real sin cambiar package.json ni instalar dependencias.
const source = await readFile(new URL('../../assets/playback-sync.js', import.meta.url), 'utf8');
const { PlaybackSync } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const videoId = '11111111-1111-4111-8111-111111111111';
const sourceId = '22222222-2222-4222-8222-222222222222';
const snapshot = { positionSeconds: 120, completed: false, audioTrackId: 4, subtitleTrackId: 5, subtitlesEnabled: true };
const state = (revision, position = 120) => ({
    videoPublicId: videoId, sourcePublicId: sourceId, revision,
    positionSeconds: position, completed: false,
    preferences: { audioTrackId: 4, subtitleTrackId: 5, subtitlesEnabled: true },
});

function setup(t, callbacks = {}) {
    const sync = new PlaybackSync({
        token: 'synthetic-test-token', videoId,
        onState() {}, onSaveStatus() {}, onLiveStatus() {},
        onFatal(message) { assert.fail(message); }, ...callbacks,
    });
    sync.sessionId = '33333333-3333-4333-8333-333333333333';
    sync.sourceId = sourceId;
    t.after(() => sync.close({ flush: false }));
    return sync;
}

function globalValue(t, name, value) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => {
        if (original) Object.defineProperty(globalThis, name, original);
        else delete globalThis[name];
    });
}

test('revision BIGINT descarta duplicados, eventos antiguos y otro video', (t) => {
    const accepted = [];
    const sync = setup(t, { onState: (value) => accepted.push(value) });
    sync.acceptState(state('9007199254740993', 500));
    sync.acceptState(state('9007199254740992', 10));
    sync.acceptState(state('9007199254740993', 20));
    sync.acceptState({ ...state('1'), sourcePublicId: 'obsolete-source' });
    sync.acceptState({ ...state('9007199254740994'), videoPublicId: 'another-video' });
    sync.acceptState(state('9007199254740994', 30));
    assert.deepEqual(accepted.map((value) => value.positionSeconds), [500, 30]);
    assert.equal(sync.state.revision, '9007199254740994');
});

test('un fallo de guardado reenvía el mismo payload y la misma secuencia', async (t) => {
    const bodies = [];
    t.mock.method(globalThis, 'fetch', async (_url, options) => {
        bodies.push(JSON.parse(options.body));
        if (bodies.length === 1) throw new TypeError('offline');
        return new Response(JSON.stringify({ data: {
            applied: true, lastSequence: 1, sessionEnded: false, state: state('1'),
        } }), { status: 200 });
    });
    const sync = setup(t);
    sync.pending = { ...snapshot };
    await sync.flush();
    assert.notEqual(sync.saveTimer, null);
    clearTimeout(sync.saveTimer);
    sync.saveTimer = null;
    await sync.flush();
    assert.equal(bodies.length, 2);
    assert.deepEqual(bodies[0], bodies[1]);
    assert.equal(bodies[0].sequence, 1);
    assert.equal(sync.state.revision, '1');
    assert.equal(sync.flight, null);
});

test('cerrar una sesión sin cambios pendientes no sobrescribe progreso remoto', (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected write on close'));
    const sync = setup(t);
    sync.acceptState(state('1', 120));
    sync.acceptState(state('2', 300));
    sync.close();
    sync.close();
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(sync.token, '');
});

test('el cierre con cambios pendientes usa keepalive y una secuencia superior', (t) => {
    const sent = [];
    t.mock.method(globalThis, 'fetch', async (_url, options) => {
        sent.push(options);
        return new Response('{}');
    });
    const sync = setup(t);
    sync.sequence = 4;
    sync.pending = { ...snapshot };
    sync.close();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].keepalive, true);
    const body = JSON.parse(sent[0].body);
    assert.equal(body.sequence, 5);
    assert.equal(body.endSession, true);
    assert.equal(body.subtitleTrackId, 5);
});

test('Mercure renueva autorización y consulta API al reconectar sin generar PUT', async (t) => {
    const connections = [];
    class FakeEventSource {
        constructor(url, options) { this.url = url; this.options = options; this.closed = false; connections.push(this); }
        close() { this.closed = true; }
    }
    globalValue(t, 'window', { location: { origin: 'http://localhost' } });
    globalValue(t, 'EventSource', FakeEventSource);
    const requests = [];
    let revision = '1';
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        requests.push({ url, method: options.method });
        assert.notEqual(options.method, 'PUT', 'Remote refresh must not save local progress');
        const data = url.endsWith('playback-subscription') ? {
            hubUrl: '/.well-known/mercure', topic: 'urn:user:123:playback',
            expiresAt: new Date(Date.now() + 300_000).toISOString(), renewAfterSeconds: 240,
        } : state(revision);
        return new Response(JSON.stringify({ data }), { status: 200 });
    });
    const sync = setup(t);
    await sync.connectMercure();
    assert.equal(connections[0].options.withCredentials, true);
    assert.notEqual(sync.liveTimer, null, 'Renewal must be scheduled');
    connections[0].onopen();
    await nextTurn();
    assert.equal(sync.state.revision, '1');
    connections[0].onmessage({ data: JSON.stringify({ eventType: 'playback.progress_updated', data: { state: state('2', 20) } }) });
    assert.equal(sync.state.positionSeconds, 20);
    connections[0].onmessage({ data: JSON.stringify({ eventType: 'playback.progress_updated', data: { state: state('1', 500) } }) });
    assert.equal(sync.state.positionSeconds, 20);
    connections[0].onerror();
    assert.equal(connections[0].closed, true);
    revision = '3';
    await sync.connectMercure();
    connections[1].onopen();
    await nextTurn();
    assert.equal(sync.state.revision, '3');
    assert.equal(requests.filter((request) => request.url.endsWith('playback-subscription')).length, 2);
    assert.equal(requests.filter((request) => request.method === 'GET').length, 2);
    sync.close({ flush: false });
    assert.equal(connections[1].closed, true);
});
