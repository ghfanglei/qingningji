"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("../../services/cloud");
const identity_access_1 = require("../../services/identity-access");
const date_time_1 = require("../../services/date-time");
const stateLabel = { not_submitted: '待提交', submitted: '待评分', late: '已迟交，待评分', returned: '需修改', reviewed: '已评分' };
const displayTime = (value) => (0, date_time_1.formatLocalDateTime)(value, { year: true });
Page({
    data: { tasks: [], workspaces: [], workspaceIndex: 0, loading: true, error: '', claimRequired: false, claimVisible: false, contentTop: 68 },
    onLoad() { const menu = wx.getMenuButtonBoundingClientRect(); this.setData({ contentTop: Math.max(68, menu.bottom + 16) }); },
    onShow() { this.loadTasks(); },
    async loadTasks() {
        this.setData({ loading: true, error: '' });
        try {
            const sessionResponse = await (0, cloud_1.callCommand)('identity', { command: 'identity.session' });
            const session = (sessionResponse.result ?? sessionResponse);
            const claimRequired = (0, identity_access_1.needsRosterClaim)(session.organizations);
            const workspaces = (session.organizations ?? []).flatMap((organization) => (organization.memberWorkspaces ?? [])
                .filter((profile) => profile.managerId)
                .map((profile) => ({ organizationId: organization.id, managerId: profile.managerId, label: `${organization.name || organization.id} · ${profile.groups?.join('、') || '未分组'} · ${profile.memberNo}` })));
            if (!workspaces.length)
                return this.setData({ tasks: [], workspaces, claimRequired, loading: false });
            const workspaceIndex = Math.min(this.data.workspaceIndex, workspaces.length - 1);
            const selected = workspaces[workspaceIndex];
            const response = await (0, cloud_1.callCommand)('task', { command: 'task.mine', organizationId: selected.organizationId, managerId: selected.managerId });
            const result = response.result ?? [];
            this.setData({ workspaces, workspaceIndex, claimRequired: false, tasks: result.map(item => {
                    const cutoff = String(item.allowLate && item.lateDueAt ? item.lateDueAt : item.dueAt || '');
                    const closed = cutoff && Date.now() > new Date(cutoff).getTime();
                    return { ...item, statusText: closed && item.status === 'not_submitted' ? '已截止' : stateLabel[String(item.status)] ?? '已提交', statusTone: closed && item.status === 'not_submitted' ? 'closed' : item.status === 'returned' ? 'returned' : item.status === 'reviewed' ? 'complete' : item.status === 'not_submitted' ? 'ready' : 'pending', displayDueAt: displayTime(item.dueAt), displayLateDueAt: item.lateDueAt ? displayTime(item.lateDueAt) : '', canOpenSubmission: !closed && (item.status === 'not_submitted' || item.status === 'returned'), attachments: (item.attachmentFileIds || []).map((fileId, index) => ({ fileId, name: (item.attachmentFileNames || [])[index] || `附件 ${index + 1}` })) };
                }), loading: false });
        }
        catch {
            this.setData({ loading: false, error: '暂时无法加载任务，请稍后再试。' });
        }
    },
    openClaim() { this.setData({ claimVisible: true }); },
    closeClaim() { this.setData({ claimVisible: false }); },
    onClaimed() { this.setData({ claimVisible: false }); void this.loadTasks(); },
    selectWorkspace(event) { this.setData({ workspaceIndex: Number(event.detail.value) }); void this.loadTasks(); },
    openSubmission(event) {
        const workspace = this.data.workspaces[this.data.workspaceIndex];
        wx.navigateTo({ url: `/pages/task-submit/index?taskId=${encodeURIComponent(String(event.currentTarget.dataset.taskId))}&organizationId=${encodeURIComponent(workspace.organizationId)}&managerId=${encodeURIComponent(workspace.managerId)}` });
    },
    async openAttachment(event) {
        const fileID = String(event.currentTarget.dataset.fileId || '');
        if (!fileID)
            return;
        try {
            wx.showLoading({ title: '正在打开附件' });
            const workspace = this.data.workspaces[this.data.workspaceIndex];
            const response = await (0, cloud_1.callCommand)('task', { command: 'task.attachment-url', fileId: fileID, organizationId: workspace.organizationId, managerId: workspace.managerId });
            const url = String(response?.result?.url || '');
            if (!url)
                throw new Error('No attachment URL.');
            const downloaded = await wx.downloadFile({ url });
            await wx.openDocument({ filePath: downloaded.tempFilePath, showMenu: true });
        }
        catch {
            wx.showToast({ title: '附件暂时无法打开', icon: 'none' });
        }
        finally {
            wx.hideLoading();
        }
    },
});
