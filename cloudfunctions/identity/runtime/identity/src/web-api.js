"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWebApi = createWebApi;
const cloudbase_repository_ts_1 = require("./cloudbase-repository.js");
const persistent_member_service_ts_1 = require("./persistent-member-service.js");
const persistent_command_handler_ts_1 = require("./persistent-command-handler.js");
const web_login_ts_1 = require("./web-login.js");
const cloudbase_repository_ts_2 = require("../../task/src/cloudbase-repository.js");
const persistent_task_service_ts_1 = require("../../task/src/persistent-task-service.js");
const persistent_manager_command_handler_ts_1 = require("../../task/src/persistent-manager-command-handler.js");
const participant_validator_ts_1 = require("../../task/src/participant-validator.js");
const task_ai_review_ts_1 = require("./task-ai-review.js");
const submission_preview_ts_1 = require("./submission-preview.js");
const manager_applications_ts_1 = require("./manager-applications.js");
const claim_member_identity_ts_1 = require("./claim-member-identity.js");
const checkin_ts_1 = require("./checkin.js");
const node_crypto_1 = require("node:crypto");
const json = (statusCode, value, headers = {}) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    body: JSON.stringify(value),
});
const cookie = (event) => (event.headers?.cookie ?? event.headers?.Cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith('qingning_session='))?.slice('qingning_session='.length) ?? '';
const sessionCookie = (token) => `qingning_session=${token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`;
const expiredCookie = 'qingning_session=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
const bodyFrom = (event) => {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : event.body ?? '{}';
    const parsed = JSON.parse(raw);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
        throw new Error('A JSON object is required.');
    return parsed;
};
const effective = (grant, on) => {
    const from = grant.effectiveFrom ?? grant.startAt;
    const to = grant.effectiveTo ?? grant.endAt;
    return grant.status === 'active' && typeof from === 'string' && from <= on && (!to || to >= on);
};
function createWebApi({ database, now = () => new Date(), qrDataUrl, uploadFile, downloadFile, getTempFileURL, aiReviewer = (0, task_ai_review_ts_1.createTaskAiReviewer)() }) {
    const login = (0, web_login_ts_1.createWebLoginService)({ database, now });
    const repository = (0, cloudbase_repository_ts_1.createCloudBaseIdentityRepository)({ database });
    const memberService = (0, persistent_member_service_ts_1.createPersistentMemberService)({ repository, idGenerator: () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, now });
    const identity = (0, persistent_command_handler_ts_1.createPersistentIdentityCommandHandler)({ service: memberService, now });
    const managerApplications = (0, manager_applications_ts_1.createManagerApplications)({ database, now });
    const checkin = (0, checkin_ts_1.createCheckinService)({ database, now });
    const taskService = (0, persistent_task_service_ts_1.createPersistentTaskService)({ repository: (0, cloudbase_repository_ts_2.createCloudBaseTaskRepository)({ database }), now });
    const task = (0, persistent_manager_command_handler_ts_1.createPersistentTaskManagerCommandHandler)({
        service: taskService, now,
        validateParticipants: (0, participant_validator_ts_1.createParticipantValidator)(database),
    });
    return async (event) => {
        if (event.httpMethod !== 'POST')
            return json(405, { error: 'Only POST is supported.' });
        let body;
        try {
            body = bodyFrom(event);
        }
        catch {
            return json(400, { error: 'Invalid JSON request.' });
        }
        const route = event.path?.replace(/\/+$/, '').split('/').pop() ?? '';
        try {
            if (route === 'start') {
                const challenge = await login.start();
                const code = await qrDataUrl(challenge.challengeId);
                return json(200, { ...challenge, ...(typeof code === 'string' ? { qrImage: code, qrMode: 'wechat' } : code) });
            }
            if (route === 'poll') {
                const result = await login.poll({ challengeId: String(body.challengeId ?? ''), verifier: String(body.verifier ?? '') });
                if (result.status === 'pending')
                    return json(202, result);
                return json(200, { status: 'confirmed' }, { 'Set-Cookie': sessionCookie(result.sessionToken) });
            }
            const token = cookie(event);
            const session = await login.authenticate(token);
            if (route === 'logout') {
                await login.logout(token);
                return json(200, { status: 'signed_out' }, { 'Set-Cookie': expiredCookie });
            }
            const on = now().toISOString().slice(0, 10);
            const grants = ((await database.collection('roleGrants').where({ userId: session.userId, status: 'active' }).limit(100).get()).data ?? [])
                .filter((grant) => effective(grant, on));
            const managerGrants = grants.filter((grant) => grant.role === 'admin' || grant.role === 'super_admin');
            if (route === 'account.claim-options') {
                const name = typeof body.name === 'string' ? body.name.trim() : '';
                const memberNo = typeof body.memberNo === 'string' ? body.memberNo.trim() : '';
                if (!name || !memberNo)
                    return json(400, { error: '请填写姓名和学号或工号。' });
                const candidates = (await database.collection('memberProfiles').where({ memberNo }).limit(1000).get()).data ?? [];
                const organizationIds = [...new Set(candidates.filter((profile) => profile.status !== 'archived' && profile.name === name).map((profile) => String(profile.organizationId)))];
                const options = await Promise.all(organizationIds.map(async (organizationId) => {
                    const organization = (await database.collection('organizations').doc(encodeURIComponent(organizationId)).get()).data;
                    return { id: organizationId, name: String(organization?.name ?? '未命名组织') };
                }));
                return json(200, options);
            }
            if (route === 'account.claim') {
                if (typeof body.organizationId !== 'string' || typeof body.name !== 'string' || typeof body.memberNo !== 'string')
                    return json(400, { error: '请填写组织编号、姓名和学号或工号。' });
                return json(200, await (0, claim_member_identity_ts_1.claimMemberIdentity)({ database, repository, userId: session.userId, organizationId: body.organizationId, name: body.name, memberNo: body.memberNo, now }));
            }
            if (route === 'manager-applications.submit') {
                if (typeof body.organizationId !== 'string' || typeof body.purpose !== 'string')
                    return json(400, { error: '请选择组织并填写管理用途。' });
                if (body.feeAcknowledged !== true)
                    return json(400, { error: '请先确认已阅读可能需要付费开通的提示。' });
                return json(200, await managerApplications.submit({ userId: session.userId, organizationId: body.organizationId, purpose: body.purpose, applicantName: typeof body.applicantName === 'string' ? body.applicantName : '', memberNo: typeof body.memberNo === 'string' ? body.memberNo : '' }));
            }
            if (route === 'manager-applications.mine') {
                if (typeof body.organizationId !== 'string')
                    return json(400, { error: '请选择组织。' });
                return json(200, await managerApplications.mine({ userId: session.userId, organizationId: body.organizationId }));
            }
            if (route === 'checkin.mine')
                return json(200, await checkin.memberSessions({ userId: session.userId }));
            if (route === 'me') {
                const [account, profiles, applications, supervisorGrants] = await Promise.all([
                    database.collection('users').doc(encodeURIComponent(session.userId)).get().then((result) => result.data),
                    database.collection('memberProfiles').where({ userId: session.userId }).limit(100).get().then((result) => result.data ?? []),
                    database.collection('managerApplications').where({ userId: session.userId }).limit(100).get().then((result) => result.data ?? []),
                    database.collection('roleGrants').where({ role: 'super_admin', status: 'active' }).limit(1000).get().then((result) => result.data ?? []),
                ]);
                const activeProfiles = profiles.filter((profile) => profile.status !== 'archived');
                const memberOrganizations = await Promise.all([...new Set(activeProfiles.map((profile) => String(profile.organizationId)))].map(async (organizationId) => {
                    const profile = activeProfiles.find((item) => item.organizationId === organizationId);
                    const organization = (await database.collection('organizations').doc(encodeURIComponent(organizationId)).get()).data;
                    const organizationApplications = applications
                        .filter((item) => String(item.organizationId) === organizationId)
                        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
                    return { id: organizationId, name: String(organization?.name ?? ''), memberName: String(profile?.name ?? ''), memberNo: String(profile?.memberNo ?? ''), applicationStatus: organizationApplications[0]?.status ?? '', memberWorkspaces: activeProfiles.filter((item) => item.organizationId === organizationId).map((item) => ({ id: String(item.id ?? item._id ?? ''), managerId: String(item.managerId ?? ''), memberNo: String(item.memberNo ?? ''), groups: Array.isArray(item.groups) ? item.groups : [] })) };
                }));
                const organizations = await Promise.all(managerGrants.map(async (grant) => {
                    const organization = (await database.collection('organizations').doc(encodeURIComponent(grant.organizationId)).get()).data;
                    const profile = activeProfiles.find((item) => item.organizationId === grant.organizationId);
                    return {
                        id: grant.organizationId,
                        name: typeof organization?.name === 'string' ? organization.name : '',
                        role: grant.role,
                        permissions: Array.isArray(grant.permissionCodes) ? grant.permissionCodes : [],
                        displayName: typeof account?.displayName === 'string' && account.displayName.trim() ? account.displayName.trim() : typeof profile?.name === 'string' ? profile.name : String(grant.applicantName ?? ''),
                    };
                }));
                const accountApplications = await Promise.all(applications.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(async (item) => {
                    const organization = (await database.collection('organizations').doc(encodeURIComponent(item.organizationId)).get()).data;
                    return {
                        organizationId: String(item.organizationId), organizationName: String(organization?.name ?? item.organizationId),
                        status: String(item.status), rosterClaimed: item.rosterClaimed !== false,
                        createdAt: String(item.createdAt ?? ''), reviewedAt: String(item.reviewedAt ?? ''), revokedAt: String(item.revokedAt ?? ''),
                    };
                }));
                const availableOrganizations = await Promise.all([...new Set(supervisorGrants.filter((grant) => effective(grant, on)).map((grant) => String(grant.organizationId)))].map(async (organizationId) => {
                    const organization = (await database.collection('organizations').doc(encodeURIComponent(organizationId)).get()).data;
                    return organization ? { id: organizationId, name: String(organization.name ?? organizationId) } : undefined;
                }));
                return json(200, { userId: session.userId, displayName: typeof account?.displayName === 'string' ? account.displayName : '', organizations, memberOrganizations, accountApplications, availableOrganizations: availableOrganizations.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')) });
            }
            if (route === 'task.mine' || route.startsWith('task.member-')) {
                const memberProfileId = typeof body.memberProfileId === 'string' ? body.memberProfileId : '';
                if (!memberProfileId)
                    return json(400, { error: '请选择已认领的人员身份。' });
                const profiles = (await database.collection('memberProfiles').where({ userId: session.userId }).limit(100).get()).data ?? [];
                const profile = profiles.find((item) => String(item.id ?? item._id ?? '') === memberProfileId && item.status !== 'archived');
                if (!profile)
                    return json(403, { error: '当前账号没有该人员身份。' });
                const mine = await taskService.listForMember({ memberProfileId });
                if (route === 'task.mine')
                    return json(200, mine);
                const taskId = typeof body.taskId === 'string' ? body.taskId : '';
                const assigned = mine.find((item) => item.taskId === taskId);
                if (!assigned)
                    return json(404, { error: '任务不存在或未分配给当前身份。' });
                if (route === 'task.member-file-url') {
                    const fileId = typeof body.fileId === 'string' ? body.fileId : '';
                    if (!fileId || !assigned.attachmentFileIds?.includes(fileId))
                        return json(404, { error: '任务附件不存在或无权下载。' });
                    if (!getTempFileURL)
                        return json(503, { error: '文件服务暂不可用。' });
                    const result = await getTempFileURL({ fileList: [fileId] });
                    return json(200, { url: result.fileList[0]?.tempFileURL ?? '' });
                }
                const due = Date.parse(assigned.dueAt);
                const lateDue = Date.parse(assigned.lateDueAt ?? '');
                const openUntil = assigned.allowLate && Number.isFinite(lateDue) ? lateDue : due;
                if (!Number.isFinite(openUntil) || now().getTime() > openUntil)
                    return json(400, { error: '任务提交时间已结束。' });
                if (assigned.status !== 'not_submitted' && assigned.status !== 'returned')
                    return json(400, { error: '当前任务无需再次提交。' });
                if (route === 'task.member-upload') {
                    if (!uploadFile)
                        return json(503, { error: '文件服务暂不可用。' });
                    const name = typeof body.name === 'string' ? body.name.trim() : '';
                    const base64 = typeof body.base64 === 'string' ? body.base64 : '';
                    const extension = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? '';
                    if (!name || name.length > 160 || !['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'png', 'jpg', 'jpeg', 'zip', 'txt'].includes(extension) || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
                        return json(400, { error: '请选择 PDF、Office、图片、TXT 或 ZIP 文件。' });
                    const fileContent = Buffer.from(base64, 'base64');
                    const maxMb = Math.min(Number(assigned.maxFileSizeMb) || 5, 5);
                    if (!fileContent.length || fileContent.length > maxMb * 1024 * 1024)
                        return json(400, { error: `单个文件不能超过 ${maxMb} MB。` });
                    const allowedTypes = assigned.fileTypes ?? '不限制';
                    const typeGroups = { PDF: ['pdf'], Word: ['doc', 'docx'], 图片: ['png', 'jpg', 'jpeg'] };
                    const allowedExtensions = Object.entries(typeGroups).filter(([label]) => allowedTypes.includes(label)).flatMap(([, values]) => values);
                    if (allowedTypes !== '不限制' && !allowedExtensions.includes(extension))
                        return json(400, { error: `此任务仅支持 ${allowedTypes} 文件。` });
                    const uploadId = (0, node_crypto_1.randomUUID)();
                    const cloudPath = `task-submissions/web/${encodeURIComponent(session.userId)}/${encodeURIComponent(memberProfileId)}/${encodeURIComponent(taskId)}/${uploadId}-${encodeURIComponent(name)}`;
                    const uploaded = await uploadFile({ cloudPath, fileContent });
                    if (!uploaded.fileID)
                        throw new Error('File upload did not return an ID.');
                    await database.collection('files').doc(uploadId).set({ data: { id: uploadId, kind: 'web-task-submission', userId: session.userId, memberProfileId, taskId, fileId: uploaded.fileID, name, size: fileContent.length, status: 'uploaded', createdAt: now().toISOString() } });
                    return json(200, { uploadId, name });
                }
                if (route === 'task.member-submit') {
                    const content = typeof body.content === 'string' ? body.content.trim() : '';
                    const link = typeof body.link === 'string' ? body.link.trim() : '';
                    const uploadId = typeof body.uploadId === 'string' ? body.uploadId : '';
                    if (content.length > 10000 || link.length > 1000 || (link && !/^https?:\/\//i.test(link)))
                        return json(400, { error: '请检查提交内容或链接。' });
                    if (!content && !link && !uploadId)
                        return json(400, { error: '请填写内容、链接或上传文件。' });
                    const upload = uploadId ? (await database.collection('files').doc(uploadId).get()).data : undefined;
                    if (uploadId && (!upload || upload.kind !== 'web-task-submission' || upload.userId !== session.userId || upload.memberProfileId !== memberProfileId || upload.taskId !== taskId || upload.status !== 'uploaded'))
                        return json(403, { error: '上传文件与当前账号或任务不匹配。' });
                    const submitted = await taskService.submit({ taskId, memberProfileId, content, ...(link ? { link } : {}), fileIds: upload ? [String(upload.fileId)] : [] });
                    if (upload)
                        await database.collection('files').doc(uploadId).update({ data: { status: 'submitted', submissionId: submitted.id, updatedAt: now().toISOString() } });
                    return json(200, submitted);
                }
                return json(404, { error: 'API command was not found.' });
            }
            if (managerGrants.length === 0)
                return json(403, { error: '当前操作需要管理员权限。' });
            if (route.startsWith('checkin.')) {
                const organizationId = typeof body.organizationId === 'string' ? body.organizationId : '';
                const actorId = session.userId;
                if (!organizationId || !managerGrants.some((grant) => grant.organizationId === organizationId))
                    return json(403, { error: '当前账号没有该组织的管理员权限。' });
                if (route === 'checkin.devices')
                    return json(200, await checkin.listDevices({ organizationId, actorId }));
                if (route === 'checkin.device-register')
                    return json(200, await checkin.registerDevice({ organizationId, actorId, name: String(body.name ?? ''), uuid: String(body.uuid ?? ''), major: Number(body.major), minor: Number(body.minor) }));
                if (route === 'checkin.device-update')
                    return json(200, await checkin.updateDevice({ organizationId, actorId, deviceId: String(body.deviceId ?? ''), changes: body.changes && typeof body.changes === 'object' && !Array.isArray(body.changes) ? body.changes : {} }));
                if (route === 'checkin.device-review')
                    return json(200, await checkin.reviewDevice({ organizationId, actorId, deviceId: String(body.deviceId ?? ''), decision: body.decision, note: String(body.note ?? '') }));
                if (route === 'checkin.device-disable')
                    return json(200, await checkin.disableDevice({ organizationId, actorId, deviceId: String(body.deviceId ?? '') }));
                if (route === 'checkin.sessions')
                    return json(200, await checkin.listSessions({ organizationId, actorId }));
                if (route === 'checkin.session-create')
                    return json(200, await checkin.createSession({ organizationId, actorId, name: String(body.name ?? ''), location: String(body.location ?? ''), instructions: String(body.instructions ?? ''), groupNames: Array.isArray(body.groupNames) ? body.groupNames.filter((item) => typeof item === 'string') : [], deviceId: String(body.deviceId ?? ''), startsAt: String(body.startsAt ?? ''), onTimeUntil: String(body.onTimeUntil ?? ''), closesAt: String(body.closesAt ?? '') }));
                if (route === 'checkin.session-roster')
                    return json(200, await checkin.sessionRoster({ organizationId, actorId, sessionId: String(body.sessionId ?? '') }));
                if (route === 'checkin.leave-review')
                    return json(200, await checkin.reviewLeave({ organizationId, actorId, sessionId: String(body.sessionId ?? ''), memberProfileId: String(body.memberProfileId ?? ''), decision: body.decision, note: String(body.note ?? '') }));
                if (route === 'checkin.leave-proof-url') {
                    const roster = await checkin.sessionRoster({ organizationId, actorId, sessionId: String(body.sessionId ?? '') });
                    const person = roster.people.find((item) => item.id === body.memberProfileId);
                    if (!person?.leave?.proofFileId)
                        return json(404, { error: '证明图片不存在。' });
                    if (!getTempFileURL)
                        return json(503, { error: '图片预览暂不可用。' });
                    const result = await getTempFileURL({ fileList: [person.leave.proofFileId] });
                    return json(200, { url: result.fileList[0]?.tempFileURL ?? '' });
                }
                return json(404, { error: 'API command was not found.' });
            }
            if (route === 'account.update') {
                const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
                if (!displayName || displayName.length > 30)
                    return json(400, { error: '显示名称须为 1 到 30 个字符。' });
                await database.collection('users').doc(encodeURIComponent(session.userId)).update({ data: { displayName, updatedAt: now().toISOString() } });
                return json(200, { displayName });
            }
            if (route.startsWith('manager-applications.')) {
                const organizationId = typeof body.organizationId === 'string' ? body.organizationId : '';
                if (!managerGrants.some((grant) => grant.organizationId === organizationId && grant.role === 'super_admin'))
                    return json(403, { error: '只有当前组织的超级管理员可以管理申请。' });
                if (route === 'manager-applications.list')
                    return json(200, await managerApplications.list({ reviewerId: session.userId, organizationId }));
                if (route === 'manager-applications.admins')
                    return json(200, await managerApplications.listAdmins({ reviewerId: session.userId, organizationId }));
                if (route === 'manager-applications.revoke') {
                    if (typeof body.grantId !== 'string')
                        return json(400, { error: '请选择管理员授权。' });
                    return json(200, await managerApplications.revokeAdmin({ reviewerId: session.userId, organizationId, grantId: body.grantId }));
                }
                if (route !== 'manager-applications.review')
                    return json(404, { error: 'API command was not found.' });
                if (typeof body.applicationId !== 'string' || (body.decision !== 'approved' && body.decision !== 'rejected'))
                    return json(400, { error: '申请和审核结果不能为空。' });
                const permissionCodes = Array.isArray(body.permissionCodes) ? body.permissionCodes.filter((code) => typeof code === 'string') : [];
                return json(200, await managerApplications.review({ reviewerId: session.userId, organizationId, applicationId: body.applicationId, decision: body.decision, permissionCodes }));
            }
            if (route.startsWith('identity.')) {
                const result = await identity.handle({
                    context: { userId: session.userId, grants },
                    command: route,
                    input: body,
                });
                return json(200, result);
            }
            if (route.startsWith('task.')) {
                if (typeof body.organizationId !== 'string' || !managerGrants.some((grant) => grant.organizationId === body.organizationId))
                    return json(403, { error: '当前账号没有操作权限。' });
                if (route === 'task.upload' || route === 'task.file-url' || route === 'task.file-preview' || route === 'task.ai-review') {
                    const context = { userId: session.userId, organizationId: body.organizationId, grants };
                    const taskList = await task.handle({ context, command: 'task.list', input: body });
                    if (route === 'task.upload') {
                        if (!uploadFile)
                            return json(503, { error: '文件服务暂不可用。' });
                        const name = typeof body.name === 'string' ? body.name.trim() : '';
                        const base64 = typeof body.base64 === 'string' ? body.base64 : '';
                        if (!name || name.length > 160 || !/\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|zip)$/i.test(name) || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
                            return json(400, { error: '请上传 PDF、Office、图片或 ZIP 文件。' });
                        const fileContent = Buffer.from(base64, 'base64');
                        if (!fileContent.length || fileContent.length > 5 * 1024 * 1024)
                            return json(400, { error: '单个附件不能超过 5 MB。' });
                        const suffix = name.match(/\.[^.]+$/)?.[0].toLowerCase() ?? '';
                        const cloudPath = `task-attachments/${encodeURIComponent(body.organizationId)}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}${suffix}`;
                        const uploaded = await uploadFile({ cloudPath, fileContent });
                        if (!uploaded.fileID)
                            throw new Error('File upload did not return an ID.');
                        return json(200, { fileId: uploaded.fileID, name });
                    }
                    const submissions = await task.handle({ context, command: 'task.submissions', input: body });
                    if (route === 'task.ai-review') {
                        const submission = submissions.find((item) => item.id === body.submissionId);
                        if (!submission)
                            return json(404, { error: '提交记录不存在或无权查看。' });
                        const assignedTask = taskList.find((item) => item.id === submission.taskId);
                        if (!assignedTask)
                            return json(404, { error: '任务不存在或无权查看。' });
                        if (!aiReviewer.configured)
                            return json(503, { error: 'AI 评价服务尚未配置，请设置兼容接口地址、密钥和模型名称。' });
                        let attachmentText = '';
                        if ((submission.fileIds ?? []).some((id) => (0, submission_preview_ts_1.previewKind)((0, submission_preview_ts_1.fileExtension)(id)) !== 'document'))
                            return json(422, { error: '这份作业含暂不支持解析的附件，请人工预览后评分。' });
                        if ((submission.fileIds ?? []).length && !downloadFile)
                            return json(503, { error: '附件读取暂不可用，请人工评分。' });
                        for (const id of (submission.fileIds ?? []).slice(0, 3)) {
                            const extension = (0, submission_preview_ts_1.fileExtension)(id);
                            if ((0, submission_preview_ts_1.previewKind)(extension) === 'document' && downloadFile)
                                attachmentText += `\n附件：${id.split('/').pop()}\n${await (0, submission_preview_ts_1.extractFileText)(id, extension, downloadFile)}`;
                        }
                        if (!String(submission.content ?? '').trim() && !attachmentText.trim())
                            return json(422, { error: '这份作业暂无可供 AI 评价的文字，请人工预览附件后评分。' });
                        let taskDescription = String(assignedTask.description ?? '');
                        for (const id of (assignedTask.attachmentFileIds ?? []).slice(0, 2)) {
                            const index = (assignedTask.attachmentFileIds ?? []).indexOf(id);
                            const extension = (0, submission_preview_ts_1.fileExtension)(id, String(assignedTask.attachmentFileNames?.[index] ?? ''));
                            if ((0, submission_preview_ts_1.previewKind)(extension) === 'document' && downloadFile)
                                taskDescription += `\n任务附件要求：\n${await (0, submission_preview_ts_1.extractFileText)(id, extension, downloadFile)}`;
                        }
                        const suggestion = await aiReviewer.suggest({ taskName: String(assignedTask.name ?? ''), taskDescription, submissionContent: String(submission.content ?? ''), submissionLink: String(submission.link ?? ''), attachmentText });
                        return json(200, suggestion);
                    }
                    const fileId = typeof body.fileId === 'string' ? body.fileId : '';
                    const belongs = taskList.some((item) => (item.attachmentFileIds ?? []).includes(fileId)) || submissions.some((item) => (item.fileIds ?? []).includes(fileId));
                    if (!fileId || !belongs)
                        return json(404, { error: '附件不存在或无权查看。' });
                    if (route === 'task.file-preview') {
                        const owningTask = taskList.find((item) => (item.attachmentFileIds ?? []).includes(fileId));
                        const originalName = owningTask ? String(owningTask.attachmentFileNames?.[(owningTask.attachmentFileIds ?? []).indexOf(fileId)] ?? '') : '';
                        const extension = (0, submission_preview_ts_1.fileExtension)(fileId, originalName);
                        const kind = (0, submission_preview_ts_1.previewKind)(extension);
                        if (kind === 'document' && !downloadFile)
                            return json(503, { error: '文档预览暂不可用。' });
                        const text = kind === 'document' ? await (0, submission_preview_ts_1.extractFileText)(fileId, extension, downloadFile) : '';
                        if (extension === 'docx' || extension === 'txt')
                            return json(200, { kind: 'text', text });
                        if (kind === 'unsupported')
                            return json(200, { kind: 'unsupported' });
                        if (!getTempFileURL)
                            return json(503, { error: '文件服务暂不可用。' });
                        const result = await getTempFileURL({ fileList: [fileId] });
                        return json(200, { kind: extension === 'pdf' ? 'pdf' : 'image', url: result.fileList[0]?.tempFileURL ?? '', ...(text ? { text } : {}) });
                    }
                    if (!getTempFileURL)
                        return json(503, { error: '文件服务暂不可用。' });
                    const result = await getTempFileURL({ fileList: [fileId] });
                    return json(200, { url: result.fileList[0]?.tempFileURL ?? '' });
                }
                const result = await task.handle({
                    context: { userId: session.userId, organizationId: body.organizationId, grants },
                    command: route,
                    input: body,
                });
                return json(200, result);
            }
            return json(404, { error: 'API command was not found.' });
        }
        catch (error) {
            console.error('Web API request failed', { route, error });
            const message = error instanceof Error ? error.message : '';
            if (/session/i.test(message))
                return json(401, { error: '登录已失效，请重新扫码。' });
            if (/authorization|permission/i.test(message))
                return json(403, { error: '当前账号没有操作权限。' });
            if (route === 'account.claim')
                return json(400, { error: message || '身份认领失败，请核对信息。' });
            if (route.startsWith('task.member-'))
                return json(400, { error: message || '任务提交失败，请重试。' });
            if (route.startsWith('manager-applications.'))
                return json(400, { error: message || '管理员申请处理失败。' });
            if (route.startsWith('checkin.'))
                return json(/权限|超级管理员|无权|不属于/.test(message) ? 403 : 400, { error: message || '签到操作未完成，请重试。' });
            if (/challenge|expired|used|roster|member|导入|编号|名册/i.test(message))
                return json(400, { error: message });
            return json(500, { error: '服务暂时不可用，请稍后重试。' });
        }
    };
}
