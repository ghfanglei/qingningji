"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentTaskService = createPersistentTaskService;
function taskSummary(task) {
    return {
        taskId: task.id,
        ...(task.name ? { name: task.name } : {}),
        ...(task.description ? { description: task.description } : {}),
        ...(task.guidance ? { guidance: task.guidance } : {}),
        dueAt: task.dueAt,
        ...(task.createdAt ? { createdAt: task.createdAt } : {}),
        ...(task.lateDueAt ? { lateDueAt: task.lateDueAt } : {}),
        allowLate: task.allowLate,
        ...(task.onTimeCoefficient !== undefined ? { onTimeCoefficient: task.onTimeCoefficient } : {}),
        ...(task.lateCoefficient !== undefined ? { lateCoefficient: task.lateCoefficient } : {}),
        ...(task.attachmentFileIds ? { attachmentFileIds: [...task.attachmentFileIds] } : {}),
        ...(task.attachmentFileNames ? { attachmentFileNames: [...task.attachmentFileNames] } : {}),
        ...(task.fileTypes ? { fileTypes: task.fileTypes } : {}),
        ...(task.maxFileSizeMb !== undefined ? { maxFileSizeMb: task.maxFileSizeMb } : {}),
    };
}
function submissionSummary(submission) {
    return {
        submissionId: submission.id,
        content: submission.content,
        ...(submission.link ? { link: submission.link } : {}),
        fileIds: [...submission.fileIds],
        version: submission.version,
        status: submission.status,
        ...(submission.score !== undefined ? { score: submission.score } : {}),
        ...(submission.rawScore !== undefined ? { rawScore: submission.rawScore } : {}),
        ...(submission.scoreCoefficient !== undefined ? { scoreCoefficient: submission.scoreCoefficient } : {}),
        ...(submission.memberVisibleFeedback ? { memberVisibleFeedback: submission.memberVisibleFeedback } : {}),
        late: submission.late,
    };
}
function feedbackFrom(value) {
    const feedback = value.trim();
    if (!feedback)
        throw new Error('Member-visible feedback is required.');
    return feedback;
}
function validateTask(task) {
    const due = new Date(task.dueAt).getTime();
    if (!Number.isFinite(due))
        throw new Error('Task due time is invalid.');
    if (task.lateDueAt && (!Number.isFinite(new Date(task.lateDueAt).getTime()) || new Date(task.lateDueAt).getTime() <= due))
        throw new Error('Late due time must be after the normal due time.');
    for (const coefficient of [task.onTimeCoefficient, task.lateCoefficient]) {
        if (coefficient !== undefined && (!Number.isFinite(coefficient) || coefficient < 0 || coefficient > 1))
            throw new Error('Score coefficient must be between 0 and 1.');
    }
    if (task.groupParticipantIds) {
        const participants = new Set(task.participantIds);
        if (Object.entries(task.groupParticipantIds).some(([group, ids]) => !task.targetGroups?.includes(group) || ids.some((id) => !participants.has(id))))
            throw new Error('Group participants must match the task participant list.');
    }
}
function createPersistentTaskService({ repository, now = () => new Date() }) {
    return {
        async publish(task) {
            validateTask(task);
            return repository.saveTask(task);
        },
        async createForManager(task) {
            validateTask(task);
            return repository.saveTask(task);
        },
        async listTasksForManager(scope) {
            return repository.listTasksForManager(scope);
        },
        async updateForManager(input) {
            const task = await repository.updateTask(input);
            if (!task)
                throw new Error('Task is not in a managed task workspace.');
            validateTask(task);
            return task;
        },
        async deleteForManager(input) {
            const submissions = await repository.listSubmissionsForManager(input);
            if (submissions.some((submission) => submission.taskId === input.taskId))
                throw new Error('已有人员提交，不能删除该任务；请保留任务和评分记录。');
            const deleted = await repository.deleteTask(input);
            if (!deleted)
                throw new Error('Task is not in a managed task workspace.');
            return true;
        },
        async submit(input) {
            const task = await repository.getTask(input.taskId);
            if (!task)
                throw new Error('Task not found.');
            if (!task.participantIds.includes(input.memberProfileId))
                throw new Error('Member is not in the task participant snapshot.');
            const submittedAt = now();
            const late = submittedAt.getTime() > new Date(task.dueAt).getTime();
            if (late && (!task.allowLate || !task.lateDueAt))
                throw new Error('Late submissions are not allowed.');
            if (late && task.lateDueAt && submittedAt.getTime() > new Date(task.lateDueAt).getTime())
                throw new Error('The late window has closed.');
            return repository.createSubmissionVersion({
                taskId: task.id,
                memberProfileId: input.memberProfileId,
                content: input.content,
                ...(input.link ? { link: input.link } : {}),
                fileIds: [...(input.fileIds ?? [])],
                late,
                submittedAt: submittedAt.toISOString(),
                status: late ? 'late' : 'submitted',
            });
        },
        async listForMember({ memberProfileId }) {
            const [tasks, submissions] = await Promise.all([
                repository.listTasksForMember(memberProfileId),
                repository.listSubmissionsForMember(memberProfileId),
            ]);
            const latestByTask = new Map();
            submissions.forEach((submission) => {
                const current = latestByTask.get(submission.taskId);
                if (!current || submission.version > current.version)
                    latestByTask.set(submission.taskId, submission);
            });
            return tasks.map((task) => {
                const submission = latestByTask.get(task.id);
                return submission
                    ? { ...taskSummary(task), ...submissionSummary(submission) }
                    : { ...taskSummary(task), status: 'not_submitted' };
            });
        },
        async listForManager(scope) {
            return repository.listSubmissionsForManager(scope);
        },
        async reviewForManager(input) {
            if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100)
                throw new Error('Review score must be between 0 and 100.');
            const original = await repository.getSubmission(input.submissionId);
            if (!original || original.organizationId !== input.organizationId || original.managerId !== input.managerId)
                throw new Error('Submission is not in a managed task.');
            const task = await repository.getTask(original.taskId);
            if (!task)
                throw new Error('Task not found.');
            const coefficient = original.late ? task.lateCoefficient ?? 1 : task.onTimeCoefficient ?? 1;
            const submission = await repository.updateSubmission({
                organizationId: input.organizationId,
                managerId: input.managerId,
                submissionId: input.submissionId,
                status: 'reviewed',
                score: Math.round(input.score * coefficient * 100) / 100,
                rawScore: input.score,
                scoreCoefficient: coefficient,
                memberVisibleFeedback: feedbackFrom(input.memberVisibleFeedback),
                reviewerUserId: input.reviewerUserId,
                reviewedAt: now().toISOString(),
            });
            if (!submission)
                throw new Error('Submission is not in a managed task.');
            return submission;
        },
        async returnForReworkForManager(input) {
            const submission = await repository.updateSubmission({
                organizationId: input.organizationId,
                managerId: input.managerId,
                submissionId: input.submissionId,
                status: 'returned',
                memberVisibleFeedback: feedbackFrom(input.memberVisibleFeedback),
                reviewerUserId: input.reviewerUserId,
                reviewedAt: now().toISOString(),
            });
            if (!submission)
                throw new Error('Submission is not in a managed task.');
            return submission;
        },
    };
}
