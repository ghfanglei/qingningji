"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTaskCloudFunction = void 0;
exports.createTaskService = createTaskService;
var cloud_function_entry_ts_1 = require("./cloud-function-entry.js");
Object.defineProperty(exports, "createTaskCloudFunction", { enumerable: true, get: function () { return cloud_function_entry_ts_1.createTaskCloudFunction; } });
function createTaskService(options) {
    const tasks = new Map();
    const submissionCounts = new Map();
    const submissions = new Map();
    function managedSubmission(input) {
        const submission = submissions.get(input.submissionId);
        if (!submission)
            throw new Error('Submission not found.');
        const task = tasks.get(submission.taskId);
        if (!task || task.organizationId !== input.organizationId || task.managerId !== input.managerId)
            throw new Error('Submission is not in a managed task.');
        return submission;
    }
    return {
        publish(task) { tasks.set(task.id, { ...task, participantIds: [...task.participantIds] }); return task; },
        submit(input) {
            const task = tasks.get(input.taskId);
            if (!task)
                throw new Error('Task not found.');
            if (!task.participantIds.includes(input.memberProfileId))
                throw new Error('Member is not in the task participant snapshot.');
            const late = options.now() > task.dueAt;
            if (late && !task.allowLate)
                throw new Error('Late submissions are not allowed.');
            const key = `${task.id}:${input.memberProfileId}`;
            const version = (submissionCounts.get(key) ?? 0) + 1;
            submissionCounts.set(key, version);
            const submission = { id: `submission-${task.id}-${input.memberProfileId}-${version}`, ...input, fileIds: [...(input.fileIds ?? [])], version, late, submittedAt: options.now(), status: late ? 'late' : 'submitted' };
            submissions.set(submission.id, submission);
            return submission;
        },
        returnForRework(input) {
            const submission = submissions.get(input.submissionId);
            if (!submission)
                throw new Error('Submission not found.');
            submission.status = 'returned';
            submission.memberVisibleFeedback = input.memberVisibleFeedback;
            return { ...submission, reviewerUserId: input.reviewerUserId };
        },
        review(input) {
            const submission = submissions.get(input.submissionId);
            if (!submission)
                throw new Error('Submission not found.');
            if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100)
                throw new Error('Review score must be between 0 and 100.');
            submission.status = 'reviewed';
            submission.score = input.score;
            submission.memberVisibleFeedback = input.memberVisibleFeedback;
            return { ...submission, reviewerUserId: input.reviewerUserId };
        },
        listForManager(input) {
            return [...submissions.values()]
                .filter(submission => {
                const task = tasks.get(submission.taskId);
                return task?.organizationId === input.organizationId && task.managerId === input.managerId;
            })
                .map(submission => ({ ...submission, fileIds: [...submission.fileIds] }));
        },
        reviewForManager(input) {
            const submission = managedSubmission(input);
            if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100)
                throw new Error('Review score must be between 0 and 100.');
            submission.status = 'reviewed';
            submission.score = input.score;
            submission.memberVisibleFeedback = input.memberVisibleFeedback;
            return { ...submission, reviewerUserId: input.reviewerUserId };
        },
        returnForReworkForManager(input) {
            const submission = managedSubmission(input);
            submission.status = 'returned';
            submission.memberVisibleFeedback = input.memberVisibleFeedback;
            return { ...submission, reviewerUserId: input.reviewerUserId };
        },
        listForMember(input) {
            const latestByTask = new Map();
            submissions.forEach(submission => {
                if (submission.memberProfileId !== input.memberProfileId)
                    return;
                const current = latestByTask.get(submission.taskId);
                if (!current || submission.version > current.version)
                    latestByTask.set(submission.taskId, submission);
            });
            return [...latestByTask.values()].map(submission => {
                const task = tasks.get(submission.taskId);
                return {
                    taskId: submission.taskId,
                    ...(task?.name ? { name: task.name } : {}),
                    ...(task?.description ? { description: task.description } : {}),
                    ...(task ? { dueAt: task.dueAt } : {}),
                    ...(task?.fileTypes ? { fileTypes: task.fileTypes } : {}),
                    ...(task?.maxFileSizeMb ? { maxFileSizeMb: task.maxFileSizeMb } : {}),
                    submissionId: submission.id,
                    content: submission.content,
                    ...(submission.link ? { link: submission.link } : {}),
                    fileIds: [...submission.fileIds],
                    version: submission.version,
                    status: submission.status,
                    score: submission.score,
                    memberVisibleFeedback: submission.memberVisibleFeedback,
                    late: submission.late,
                };
            });
        },
    };
}
