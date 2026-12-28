// Lightkeeper is unlocked by finishing this quest.
export const LIGHTKEEPER_UNLOCK_QUEST_ID = '625d700cc48e6c62a440fab5';

// Finishing this quest awards the Kappa container.
export const KAPPA_QUEST_ID = '5c51aac186f77432ea65c552';

// BSG quest chain 6a69f22bc55d98f3dc0984b0, in order. The Make Amends quests are a separate chain for
// players who lost access to Lightkeeper, so they don't belong here.
export const LIGHTKEEPER_ACCESS_QUESTS = Object.freeze({
    '6a880acc9216d0f5aa078305': 'To the Light - Trust but Verify',
    '6a880f5d9438980c42076efe': 'To the Light - False Call',
    '6a88270efbd24b6243010e6d': 'To the Light - Someone Called?',
    '6a8814d20d25ca7b2908e13e': 'To the Light - Clip Their Wings',
    '6a884d69d35a46046d0e808a': 'To the Light - Fallen Bird',
    '6a8819620d25ca7b2908e14d': 'To the Light - Dangerous Ambitions',
    '6a881bcf20dba6e9d70597a3': 'To the Light - Bite the Dust',
    '6a8820cb1f2b560baf0408a1': 'To the Light - A Time to Throw Stones',
    '6a8852bc184783d23e047902': 'To the Light - A Time to Gather Stones',
    '6a88255e8636c03a2d09ba37': 'To the Light - The Other Side',
    [LIGHTKEEPER_UNLOCK_QUEST_ID]: 'To the Light - Getting Acquainted',
});

// The modes in which these quests were reported missing (#886). Other modes only get what their own source lists.
export const LIGHTKEEPER_ACCESS_GAME_MODES = Object.freeze(['regular', 'pve']);

/**
 * Adds the listed quests that `quests` lacks, using a second source. Quests already present are never changed,
 * and the second source is only asked for the missing ids. If it can't be loaded, `quests` is returned as is.
 */
export async function addMissingQuests(quests, questIds, loadFallback, onError = () => {}) {
    const missingIds = questIds.filter(id => !quests[id]);
    if (missingIds.length === 0) {
        return quests;
    }
    let fallback;
    try {
        fallback = await loadFallback(missingIds);
    } catch (error) {
        onError(error);
        return quests;
    }
    for (const id of missingIds) {
        if (fallback?.[id]) {
            quests[id] = fallback[id];
        }
    }
    return quests;
}

/**
 * Collects the ids of every task needed to finish `rootTaskId`, itself included.
 *
 * `includeObjectives` also follows objectives that ask for another task to be completed. Such a task can require
 * the one asking for it (Dangerous Ambitions and Bite the Dust do this), so each task is only visited once.
 */
export function collectRequiredTasks(tasks, rootTaskId, { includeObjectives = false, onMissing = () => {} } = {}) {
    const tasksById = new Map(tasks.map(task => [task.id, task]));
    const required = new Set();
    const visited = new Set();
    const pending = [rootTaskId];
    while (pending.length > 0) {
        const taskId = pending.pop();
        if (visited.has(taskId)) {
            continue;
        }
        visited.add(taskId);
        required.add(taskId);
        const task = tasksById.get(taskId);
        if (!task) {
            onMissing(taskId);
            continue;
        }
        // completing one of these fails the task, so they are listed but their own requirements aren't followed
        for (const failOn of task.failConditions) {
            if (failOn.type === 'taskStatus' && failOn.status[0] === 'complete') {
                required.add(failOn.task);
            }
        }
        pending.push(...task.taskRequirements.map(req => req.task));
        if (includeObjectives) {
            pending.push(...task.objectives
                .filter(obj => obj.type === 'taskStatus' && obj.status.includes('complete'))
                .map(obj => obj.task));
        }
    }
    return required;
}

export function collectKappaTasks(tasks, onMissing) {
    return collectRequiredTasks(tasks, KAPPA_QUEST_ID, { onMissing });
}

export function collectLightkeeperTasks(tasks, onMissing) {
    return collectRequiredTasks(tasks, LIGHTKEEPER_UNLOCK_QUEST_ID, { includeObjectives: true, onMissing });
}
