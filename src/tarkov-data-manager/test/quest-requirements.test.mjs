import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import {
    addMissingQuests,
    collectKappaTasks,
    collectLightkeeperTasks,
    collectRequiredTasks,
    LIGHTKEEPER_ACCESS_QUESTS,
    LIGHTKEEPER_UNLOCK_QUEST_ID,
} from '../modules/quest-requirements.mjs';

const readData = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url)));

const COLLECTOR = '5c51aac186f77432ea65c552';
const KNOCK_KNOCK = '625d7005a4eb80027c4f2e09';
const BUYOUT = '626148251ed3bb5bcc5bd9ed';
const DANGEROUS_AMBITIONS = '6a8819620d25ca7b2908e14d';
const BITE_THE_DUST = '6a881bcf20dba6e9d70597a3';

const accessIds = [
    '6a880acc9216d0f5aa078305',
    '6a880f5d9438980c42076efe',
    '6a88270efbd24b6243010e6d',
    '6a8814d20d25ca7b2908e13e',
    '6a884d69d35a46046d0e808a',
    DANGEROUS_AMBITIONS,
    BITE_THE_DUST,
    '6a8820cb1f2b560baf0408a1',
    '6a8852bc184783d23e047902',
    '6a88255e8636c03a2d09ba37',
    '625d700cc48e6c62a440fab5',
];

const task = (id, requires = [], { objectives = [], failConditions = [] } = {}) => ({
    id,
    taskRequirements: requires.map(req => typeof req === 'string' ? { task: req, status: ['complete'] } : req),
    objectives,
    failConditions,
});
const taskStatus = (id, status = ['complete']) => ({ type: 'taskStatus', task: id, status });

// the access quests as the game links them: Bite the Dust starts from, and is needed to finish, Dangerous Ambitions
const accessTasks = () => accessIds.map((id, index) => {
    if (id === DANGEROUS_AMBITIONS) {
        return task(id, [accessIds[index - 1]], { objectives: [taskStatus(BITE_THE_DUST)] });
    }
    if (id === BITE_THE_DUST) {
        return task(id, [{ task: DANGEROUS_AMBITIONS, status: ['active'] }]);
    }
    const previous = accessIds[index - 1] === BITE_THE_DUST ? DANGEROUS_AMBITIONS : accessIds[index - 1];
    return task(id, previous ? [previous] : []);
});

const lightkeeper = tasks => collectLightkeeperTasks(tasks);

test('Lightkeeper access needs exactly the eleven To the Light quests', () => {
    assert.deepEqual(Object.keys(LIGHTKEEPER_ACCESS_QUESTS).sort(), accessIds.toSorted());
    const tasks = [
        ...accessTasks(),
        task(BUYOUT, [{ task: LIGHTKEEPER_UNLOCK_QUEST_ID, status: ['complete', 'failed'] }]),
        task(KNOCK_KNOCK),
        task('unrelated', [accessIds[0]]),
    ];
    assert.deepEqual([...lightkeeper(tasks)].sort(), accessIds.toSorted());
});

test('Bite the Dust is only reachable through the objective that asks for it', () => {
    const required = collectRequiredTasks(accessTasks(), LIGHTKEEPER_UNLOCK_QUEST_ID);
    assert.equal(required.has(BITE_THE_DUST), false);
    assert.equal(required.size, 10);
});

test('objectives that do not ask for completion are not followed', () => {
    const tasks = [
        task('root', [], { objectives: [taskStatus('started', ['active']), { type: 'visit' }] }),
        task('started'),
    ];
    assert.deepEqual([...collectRequiredTasks(tasks, 'root', { includeObjectives: true })], ['root']);
});

test('Kappa requirements follow prerequisites and list alternatives, but not objectives', () => {
    const tasks = [
        task(COLLECTOR, ['shared', 'branch A'], { objectives: [taskStatus('objective only')] }),
        task('shared', ['first']),
        task('branch A', ['shared'], { failConditions: [taskStatus('branch B'), taskStatus('other', ['failed'])] }),
        task('branch B', ['before branch B']),
        task('before branch B'),
        task('objective only'),
        task('other'),
        task('first'),
        ...accessTasks(),
    ];
    assert.deepEqual(
        [...collectKappaTasks(tasks)].sort(),
        [COLLECTOR, 'branch A', 'branch B', 'first', 'shared'],
    );
});

test('an alternative that is also a prerequisite still has its own prerequisites followed', () => {
    const tasks = [
        task('root', ['a', 'b']),
        task('a', [], { failConditions: [taskStatus('b')] }),
        task('b', ['c']),
        task('c'),
    ];
    assert.deepEqual([...collectRequiredTasks(tasks, 'root')].sort(), ['a', 'b', 'c', 'root']);
});

test('a missing prerequisite is reported once', () => {
    const missing = [];
    collectRequiredTasks([task('root', ['a', 'gone']), task('a', ['gone'])], 'root', {
        onMissing: id => missing.push(id),
    });
    assert.deepEqual(missing, ['gone']);
});

test('only the listed quests are filled in, and existing ones are kept', async () => {
    const kept = { source: 'main' };
    const quests = { [accessIds[0]]: kept, existing: kept };
    const fallback = Object.fromEntries([...accessIds, KNOCK_KNOCK, 'existing'].map(id => [id, { source: 'spt' }]));
    const result = await addMissingQuests(quests, accessIds, async () => fallback);
    assert.deepEqual(Object.keys(result).sort(), [...accessIds, 'existing'].sort());
    assert.equal(result[accessIds[0]], kept);
    assert.equal(result.existing, kept);
    assert.equal(result[LIGHTKEEPER_UNLOCK_QUEST_ID].source, 'spt');
});

test('the second source is not loaded when nothing is missing', async () => {
    const quests = Object.fromEntries(accessIds.map(id => [id, {}]));
    const result = await addMissingQuests(quests, accessIds, () => assert.fail('should not load'));
    assert.equal(result, quests);
});

test('quests from the main source survive a failure of the second source', async () => {
    const errors = [];
    const quests = { existing: {} };
    const result = await addMissingQuests(quests, accessIds, async () => {
        throw new Error('unavailable');
    }, error => errors.push(error.message));
    assert.deepEqual(result, { existing: {} });
    assert.deepEqual(errors, ['unavailable']);
    // a source that answers with nothing is tolerated too
    assert.deepEqual(await addMissingQuests(quests, accessIds, async () => undefined), { existing: {} });
});

test('no access quest is also handled by the manual quest files', () => {
    for (const file of ['missing_quests', 'removed_quests']) {
        const data = readData(file);
        assert.deepEqual(accessIds.filter(id => data[id]), [], file);
    }
});

test('Make Amends starts from the quest that unlocks Lightkeeper, not from a retired one', () => {
    const [requirement, ...others] = readData('changed_quests')[BUYOUT].taskRequirementsAdded;
    assert.deepEqual(others, []);
    assert.equal(requirement.task, LIGHTKEEPER_UNLOCK_QUEST_ID);
    // access can be lost after finishing the quest or by failing it
    assert.deepEqual(requirement.status, ['complete', 'failed']);
});

test('Seasonal keeps the previous Buyout requirement, because the access quests are not filled in there', () => {
    const overrides = readData('changed_quests_game_mode')[BUYOUT];
    assert.deepEqual(overrides['pvp-season'].taskRequirementsAdded, [
        { task: KNOCK_KNOCK, name: 'Knock-Knock', status: ['complete'] },
    ]);
    assert.equal(overrides.regular, undefined);
    assert.equal(overrides.pve, undefined);
});
