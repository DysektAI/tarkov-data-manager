import assert from 'node:assert/strict';
import test from 'node:test';

import { LIGHTKEEPER_ACCESS_QUESTS, LIGHTKEEPER_UNLOCK_QUEST_ID } from '../modules/quest-requirements.mjs';
import tarkovData from '../modules/tarkov-data.mjs';
import spt from '../modules/tarkov-data-spt.mjs';
import tarkovDevData from '../modules/tarkov-data-tarkov-dev.mjs';

const accessIds = Object.keys(LIGHTKEEPER_ACCESS_QUESTS);
const quest = (id, source) => ({ _id: id, source, conditions: { AvailableForStart: [], AvailableForFinish: [] } });
const questList = (ids, source) => Object.fromEntries(ids.map(id => [id, quest(id, source)]));

// what the general sources give for quests that have nothing to do with Lightkeeper
const mainQuests = () => questList(['in both', 'main only'], 'main');
const sptQuests = () => questList(['in both', 'spt only', ...accessIds], 'spt');

const mockSources = (t, { main = mainQuests(), overlay, byId } = {}) => {
    const all = sptQuests();
    return {
        main: t.mock.method(tarkovDevData, 'quests', async () => main),
        overlay: t.mock.method(spt, 'quests', async () => overlay),
        byId: t.mock.method(spt, 'questsById', byId ?? (async ids => Object.fromEntries(ids.map(id => [id, all[id]])))),
    };
};
const withoutAccess = quests => Object.fromEntries(Object.entries(quests).filter(([id]) => !accessIds.includes(id)));

for (const gameMode of ['regular', 'pve', 'pvp-season']) {
    test(`${gameMode}: unrelated quests keep their ids, fields and source`, async t => {
        // spt.quests() resolves to undefined at the moment, so the general PvE merge adds nothing
        mockSources(t);
        const quests = await tarkovData.quests({ gameMode });
        assert.deepEqual(withoutAccess(quests), mainQuests());
    });
}

test('pve: the general SPT merge still decides unrelated quests when it returns data', async t => {
    const overlay = questList(['in both', 'spt only'], 'spt');
    const mocks = mockSources(t, { overlay });
    const quests = await tarkovData.quests({ gameMode: 'pve', download: true });
    assert.deepEqual(withoutAccess(quests), Object.assign(mainQuests(), overlay));
    assert.deepEqual(mocks.overlay.mock.calls.map(call => call.arguments[0]), [{ gameMode: 'pve', download: true }]);
});

test('pve: a failure of the general SPT source still rejects', async t => {
    const mocks = mockSources(t);
    mocks.overlay.mock.mockImplementation(async () => {
        throw new Error('unavailable');
    });
    await assert.rejects(tarkovData.quests({ gameMode: 'pve' }), /unavailable/);
});

for (const gameMode of ['regular', 'pvp-season']) {
    test(`${gameMode}: the general SPT quests are not used`, async t => {
        const mocks = mockSources(t, { overlay: sptQuests() });
        const quests = await tarkovData.quests({ gameMode });
        assert.equal(mocks.overlay.mock.callCount(), 0);
        assert.deepEqual(withoutAccess(quests), mainQuests());
    });
}

for (const gameMode of ['regular', 'pve']) {
    test(`${gameMode}: only absent access quests are requested and added`, async t => {
        const main = { ...mainQuests(), ...questList([LIGHTKEEPER_UNLOCK_QUEST_ID], 'main') };
        const mocks = mockSources(t, { main });
        const quests = await tarkovData.quests({ gameMode });
        assert.deepEqual(mocks.byId.mock.calls[0].arguments[0], accessIds.filter(id => id !== LIGHTKEEPER_UNLOCK_QUEST_ID));
        assert.deepEqual(Object.keys(quests).sort(), ['in both', 'main only', ...accessIds].sort());
        assert.equal(quests[LIGHTKEEPER_UNLOCK_QUEST_ID].source, 'main');
    });

    test(`${gameMode}: failing to get the access quests changes nothing else`, async t => {
        t.mock.method(console, 'error', () => {});
        mockSources(t, {
            byId: async () => {
                throw new Error('unavailable');
            },
        });
        assert.deepEqual(await tarkovData.quests({ gameMode }), mainQuests());
    });
}

test('pvp-season: access quests come only from its own source', async t => {
    const mocks = mockSources(t);
    assert.deepEqual(await tarkovData.quests({ gameMode: 'pvp-season' }), mainQuests());
    assert.equal(mocks.byId.mock.callCount(), 0);
});
