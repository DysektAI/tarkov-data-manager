import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import spt from '../modules/tarkov-data-spt.mjs';

const rawQuests = () => JSON.stringify({
    wanted: {
        _id: 'wanted',
        conditions: { AvailableForStart: [], AvailableForFinish: [{ id: 'a', zoneId: 'zone' }, { id: 'b', zoneIds: ['x', 'y'] }] },
        localization: { en: { name: 'Wanted' }, ge: { name: 'Gesucht' } },
    },
    other: { _id: 'other', conditions: {}, localization: {} },
});
const prepared = {
    wanted: {
        _id: 'wanted',
        conditions: { AvailableForStart: [], AvailableForFinish: [{ id: 'a', zoneIds: ['zone'] }, { id: 'b', zoneIds: ['x', 'y'] }] },
        localization: { en: { name: 'Wanted' }, de: { name: 'Gesucht' } },
    },
};

// keeps the test away from the network and from the developer's cache folder
const mockSpt = (t, { online, cached }) => {
    const realRead = fs.readFileSync;
    t.mock.method(console, 'log', () => {});
    t.mock.method(console, 'error', () => {});
    t.mock.method(fs, 'writeFileSync', () => {});
    t.mock.method(fs, 'mkdirSync', () => {});
    t.mock.method(fs, 'readFileSync', (path, ...args) => {
        if (!String(path).endsWith('quests.json')) {
            return realRead(path, ...args);
        }
        if (cached) {
            return rawQuests();
        }
        throw Object.assign(new Error('no cache'), { code: 'ENOENT' });
    });
    return t.mock.method(globalThis, 'fetch', async url => {
        if (String(url).endsWith('/branches')) {
            return { ok: true, status: 200, json: async () => [{ name: '5.0x-dev' }] };
        }
        return { ok: online, status: online ? 200 : 500, statusText: 'test', text: async () => rawQuests() };
    });
};

test('questsById returns only the requested quests, ready for the quests job', async t => {
    mockSpt(t, { online: true });
    assert.deepEqual(await spt.questsById(['wanted', 'unknown'], { download: true }), prepared);
});

test('questsById uses the cached copy when the download fails', async t => {
    mockSpt(t, { online: false, cached: true });
    assert.deepEqual(await spt.questsById(['wanted'], { download: true }), prepared);
});

test('questsById rejects when neither the download nor the cache works', async t => {
    mockSpt(t, { online: false, cached: false });
    await assert.rejects(spt.questsById(['wanted'], { download: true }), /500/);
});
