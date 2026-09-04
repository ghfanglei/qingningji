"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createManagerExportQueryService = createManagerExportQueryService;
const columns = {
    members: [
        { key: 'name', label: '姓名' },
        { key: 'memberNo', label: '成员编号' },
        { key: 'groups', label: '所属群组' },
    ],
    tasks: [
        { key: 'name', label: '任务名称' },
        { key: 'dueAt', label: '截止时间' },
        { key: 'allowLate', label: '允许迟交' },
        { key: 'fileTypes', label: '文件格式' },
        { key: 'maxFileSizeMb', label: '单个文件上限（MB）' },
    ],
    submissions: [
        { key: 'taskId', label: '任务编号' },
        { key: 'memberProfileId', label: '成员编号' },
        { key: 'version', label: '提交版本' },
        { key: 'status', label: '提交状态' },
        { key: 'submittedAt', label: '提交时间' },
        { key: 'score', label: '评分' },
        { key: 'feedback', label: '评语' },
        { key: 'fileIds', label: '附件编号' },
    ],
    attendance: [
        { key: 'activityName', label: '活动名称' },
        { key: 'activityDate', label: '活动日期' },
        { key: 'location', label: '活动地点' },
        { key: 'groupName', label: '目标群组' },
        { key: 'memberName', label: '成员姓名' },
        { key: 'memberNo', label: '成员编号' },
        { key: 'unit', label: '单位' },
        { key: 'participantType', label: '参与类型' },
        { key: 'status', label: '签到状态' },
        { key: 'checkedAt', label: '签到时间' },
        { key: 'method', label: '签到方式' },
    ],
};
function createManagerExportQueryService({ sources, now }) {
    return {
        async query(input) {
            const generatedAt = now().toISOString();
            if (input.kind === 'members') {
                const members = await sources.listMembers(input.scope);
                return {
                    kind: input.kind,
                    generatedAt,
                    columns: columns.members,
                    rows: members.map((member) => ({ name: member.name, memberNo: member.memberNo, groups: member.groups.join('；') })),
                };
            }
            if (input.kind === 'tasks') {
                const tasks = await sources.listTasks(input.scope);
                return {
                    kind: input.kind,
                    generatedAt,
                    columns: columns.tasks,
                    rows: tasks.map((task) => ({
                        name: task.name ?? '',
                        dueAt: task.dueAt,
                        allowLate: task.allowLate ? '允许' : '不允许',
                        fileTypes: task.fileTypes ?? '',
                        maxFileSizeMb: task.maxFileSizeMb ?? '',
                    })),
                };
            }
            if (input.kind === 'submissions') {
                const submissions = await sources.listSubmissions(input.scope);
                return {
                    kind: input.kind,
                    generatedAt,
                    columns: columns.submissions,
                    rows: submissions.map((submission) => ({
                        taskId: submission.taskId,
                        memberProfileId: submission.memberProfileId,
                        version: submission.version,
                        status: submission.status,
                        submittedAt: submission.submittedAt,
                        score: submission.score ?? '',
                        feedback: submission.memberVisibleFeedback ?? '',
                        fileIds: submission.fileIds.join('；'),
                    })),
                };
            }
            if (input.kind === 'attendance') {
                if (!input.activityId)
                    throw new Error('activityId is required.');
                const attendance = await sources.listAttendance(input.scope, input.activityId);
                return {
                    kind: input.kind,
                    generatedAt,
                    columns: columns.attendance,
                    rows: attendance.map((record) => ({
                        activityName: record.activityName,
                        activityDate: record.activityDate,
                        location: record.location,
                        groupName: record.groupName,
                        memberName: record.memberName,
                        memberNo: record.memberNo,
                        unit: record.unit,
                        participantType: record.participantType,
                        status: record.status,
                        checkedAt: record.checkedAt ?? '',
                        method: record.method ?? '',
                    })),
                };
            }
            throw new Error('Export kind is not supported.');
        },
    };
}
