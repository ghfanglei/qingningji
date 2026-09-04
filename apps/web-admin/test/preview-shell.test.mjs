import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const preview = await readFile(new URL('../preview-v2.html', import.meta.url), 'utf8');
const adminStyles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const loginPreview = await readFile(new URL('../login-preview.html', import.meta.url), 'utf8');
const attendanceBoardPreview = await readFile(new URL('../attendance-board-preview.html', import.meta.url), 'utf8').catch(() => '');
const interactionBoardPreview = await readFile(new URL('../interaction-board-preview.html', import.meta.url), 'utf8').catch(() => '');
const memberCheckinPreview = await readFile(new URL('../../miniprogram/checkin-preview.html', import.meta.url), 'utf8').catch(() => '');
const miniprogramTaskSubmit = await readFile(new URL('../../miniprogram/pages/task-submit/index.wxml', import.meta.url), 'utf8').catch(() => '');
const miniprogramTaskSubmitScript = await readFile(new URL('../../miniprogram/pages/task-submit/index.ts', import.meta.url), 'utf8').catch(() => '');
const servedMemberCheckinPreview = await readFile(new URL('../checkin-preview.html', import.meta.url), 'utf8').catch(() => '');
const memberTaskPreview = await readFile(new URL('../member-task-preview.html', import.meta.url), 'utf8').catch(() => '');

test('unified management preview includes an account menu and a logout path', () => {
  assert.match(preview, /profileButton/);
  assert.match(preview, /profileModal/);
  assert.match(preview, /退出登录/);
  assert.match(preview, /login-preview\.html/);
});

test('login preview routes an account to its authorized workspace', () => {
  assert.match(loginPreview, /微信扫码登录/);
  assert.match(loginPreview, /function destinationForRole\(/);
  assert.match(loginPreview, /role === 'member'/);
  assert.doesNotMatch(loginPreview, /管理者进入管理中心/);
  assert.doesNotMatch(loginPreview, /成员登录并进入任务中心/);
  assert.match(loginPreview, /member-task-preview\.html/);
  assert.match(loginPreview, /preview-v2\.html/);
});

test('member task center requires a member login session before showing personal work', () => {
  assert.match(loginPreview, /id="signIn"/);
  assert.match(loginPreview, /sessionStorage\.setItem\('qingning-member-session'/);
  assert.match(memberTaskPreview, /sessionStorage\.getItem\('qingning-member-session'\)/);
  assert.match(memberTaskPreview, /login-preview\.html\?next=member-task-preview\.html/);
});

test('member workspace uses the shared brand logo and can sign out to login', () => {
  assert.match(memberTaskPreview, /src="public\/assets\/logo-qingningji-v1\.png"/);
  assert.match(memberTaskPreview, /id="memberSignOut"/);
  assert.match(memberTaskPreview, /sessionStorage\.removeItem\('qingning-member-session'\)/);
  assert.match(memberTaskPreview, /location\.href='login-preview\.html'/);
});

test('preview gives every page a consistent content gap and keeps navigation usable on phones', () => {
  assert.match(preview, /\.top\{[^}]*margin-bottom:32px/);
  assert.match(preview, /qingning-design-system/);
  assert.match(preview, /--space-4:16px/);
  assert.match(preview, /@media\(max-width:720px\)[\s\S]*\.side\{display:block/);
  assert.match(preview, /\.nav\{display:flex/);
});

test('admin and login shells share the same spacing scale', () => {
  assert.match(adminStyles, /--space-4:16px/);
  assert.match(loginPreview, /--space-4:16px/);
});

test('preview renders navigation from an extensible module registry', () => {
  assert.match(preview, /const moduleRegistry = \[/);
  assert.match(preview, /function renderNavigation\(/);
  assert.match(preview, /function addPreviewModule\(/);
  assert.match(preview, /permission:/);
  assert.match(preview, /label:'工作台'/);
  assert.match(preview, /label:'活动管理'/);
  assert.match(preview, /label:'任务管理'/);
  assert.match(preview, /label:'成员名册'/);
  assert.doesNotMatch(preview, /label:'场地与设备'/);
  assert.match(preview, /label:'数据导出'/);
  assert.match(preview, /label:'设备'/);
  assert.match(preview, /label:'功能中心'/);
});

test('member module uses Excel file selection instead of pasted roster rows', () => {
  assert.match(preview, /rosterImportModal/);
  assert.match(preview, /id="rosterFile"/);
  assert.match(preview, /accept="\.xlsx"/);
  assert.match(preview, /选择 Excel 文件/);
  assert.match(preview, /预检 Excel/);
  assert.match(preview, /确认导入/);
  assert.match(preview, /青柠集成员名册导入模板\.xlsx/);
  assert.match(preview, /下载 Excel 模板/);
  assert.doesNotMatch(preview, /rosterRows/);
  assert.doesNotMatch(preview, /临时粘贴两列内容/);
});

test('member module keeps group management in the current administrator import flow', () => {
  assert.match(preview, /label:'成员名册'/);
  assert.match(preview, /成员名册/);
  assert.match(preview, /Excel 中填写群组列/);
  assert.match(preview, /群组汇总/);
  assert.doesNotMatch(preview, /添加成员到群组/);
});

test('member preview renders from member and group workspace data instead of a fixed module body', () => {
  assert.match(preview, /const memberWorkspaceDemo =/);
  assert.match(preview, /function renderMemberWorkspace\(/);
  assert.match(preview, /renderMemberWorkspace\(memberWorkspaceDemo\)/);
});

test('member workspace supports search, group filtering, and paged member rows', () => {
  assert.match(preview, /id="memberSearch"/);
  assert.match(preview, /memberPagination/);
  assert.match(preview, /每页 10 人/);
  assert.match(preview, /data-group-filter/);
});

test('member workspace provides a review queue and a traceable member detail view', () => {
  assert.match(preview, /memberReviewButton/);
  assert.match(preview, /memberReviewModal/);
  assert.match(preview, /data-review-decision/);
  assert.match(preview, /memberDetailModal/);
  assert.match(preview, /data-member-detail/);
  assert.match(preview, /变更记录/);
  assert.match(preview, /解除绑定/);
});

test('member import preview can preflight and confirm a clearly labelled local demo roster', () => {
  assert.match(preview, /const rosterImportDemoRows = \[/);
  assert.match(preview, /function previewDemoRosterImport\(/);
  assert.match(preview, /function confirmDemoRosterImport\(/);
  assert.match(preview, /本地演示名册/);
  assert.match(preview, /renderMemberWorkspace\(memberWorkspaceDemo\)/);
  assert.doesNotMatch(preview, /因此不会执行真实导入/);
});

test('activity and task modules create local demo records and render their own lists', () => {
  assert.match(preview, /const activityDemo = \[/);
  assert.match(preview, /const taskDemo = \[/);
  assert.match(preview, /function renderActivityWorkspace\(/);
  assert.match(preview, /function renderTaskWorkspace\(/);
  assert.match(preview, /function showWorkItemModal\(/);
  assert.match(preview, /活动计划已保存到本地演示/);
  assert.match(preview, /任务已保存到本地演示/);
  assert.match(preview, /name="activityId"/);
  assert.match(preview, /关联活动（可不选）/);
  assert.match(preview, /任务对象会继承活动的参与范围/);
  assert.match(preview, /仅独立任务需要选择目标群组/);
  assert.match(preview, /taskAudienceSummary/);
  assert.match(preview, /name="content"/);
  assert.match(preview, /允许提交的文件类型/);
  assert.match(preview, /单个文件最大大小（MB）/);
  assert.match(preview, /文件要求：/);
  assert.match(preview, /任务与规则/);
  assert.match(preview, /状态与进度/);
  assert.match(preview, /name="startAt"/);
  assert.match(preview, /name="deadlineAt"/);
  assert.match(preview, /关联活动后，任务时间以活动结束为准/);
  assert.match(preview, /活动结束时完成评分/);
  assert.match(preview, /活动结束后宽限期/);
  assert.match(preview, /taskScheduleMode/);
  assert.match(preview, /\.task-time-grid\[hidden\]\{display:none/);
  assert.match(preview, /按时完成评分/);
  assert.match(preview, /宽限期（天）/);
  assert.match(preview, /宽限期完成评分/);
  assert.match(preview, /未完成评分/);
  assert.match(preview, /scoreSummary/);
  assert.match(preview, /data-task-action="edit"/);
  assert.match(preview, /data-task-action="delete"/);
  assert.match(preview, /function deleteTask\(/);
  assert.match(preview, /确认删除任务/);
  assert.match(preview, /taskSubmissionDemo/);
  assert.match(preview, /data-task-action="submissions"/);
  assert.match(preview, /function showTaskSubmissionModal\(/);
  assert.match(preview, /提交记录/);
  assert.match(preview, /录入评分/);
  assert.match(preview, /退回修改/);
  assert.match(preview, /请填写退回原因/);
  assert.match(preview, /已上传附件/);
  assert.match(preview, /查看附件/);
  assert.match(preview, /taskSourceFilter/);
  assert.match(preview, /关联活动任务/);
  assert.match(preview, /独立任务/);
  assert.match(preview, /data-activity-action="task"/);
  assert.match(preview, /活动地点/);
  assert.match(preview, /name="location"/);
  assert.match(preview, /function deviceNameForActivity\(/);
  assert.match(preview, /设备：/);
  assert.match(preview, /本演示不连接设备/);
  assert.match(miniprogramTaskSubmit, /支持 \{\{fileRule\.fileTypes\}\} 文件；单个文件不超过 \{\{fileRule\.maxFileSizeMb\}\}MB。/);
  assert.match(miniprogramTaskSubmit, /添加文件/);
  assert.match(miniprogramTaskSubmitScript, /wx\.chooseMessageFile/);
  assert.match(miniprogramTaskSubmitScript, /wx\.cloud\.uploadFile/);
  assert.match(preview, /参与范围/);
  assert.match(preview, /自由参与/);
  assert.match(preview, /name="audienceType"/);
  assert.match(preview, /周期计划/);
  assert.match(preview, /name="startWeek"/);
  assert.match(preview, /name="termStartDate"/);
  assert.match(preview, /name="attendanceFrequency"/);
  assert.match(preview, /name="attendanceOpenBefore"/);
  assert.match(preview, /正常签到（课前分钟）/);
  assert.match(preview, /上课开始即转补签/);
  assert.match(preview, /自动开始，无需手动开启/);
  assert.match(preview, /每天首次课前签到/);
  assert.match(preview, /name="startTime"/);
  assert.match(preview, /name="endTime"/);
  assert.match(preview, /class="schedule-time-pair"/);
  assert.match(preview, /width:min\(760px,100%\)/);
  assert.match(preview, /compact-plan-form/);
  assert.match(preview, /activity-editor-page/);
  assert.match(preview, /返回活动管理/);
  assert.match(preview, /添加上课时段/);
  assert.match(preview, /function buildRecurringActivitySummary\(/);
  assert.match(preview, /function getAttendanceCount\(/);
  assert.match(preview, /data-activity-action/);
  assert.match(preview, /function deleteActivity\(/);
});

test('recurring activity form separates schedule actions from attendance settings', () => {
  assert.match(preview, /class="schedule-actions"/);
  assert.match(preview, /\.schedule-actions\{[^}]*margin-bottom:var\(--space-4\)/);
});

test('activity workspace offers an automatic attendance board without a manual start action', () => {
  assert.match(preview, /function showAttendanceBoard\(/);
  assert.match(preview, /data-activity-action="board"/);
  assert.match(preview, /window\.open\(/);
});

test('activity attendance board opens as a dedicated projection page', () => {
  assert.match(preview, /attendance-board-preview\.html\?activity=/);
  assert.match(preview, /window\.open\(/);
  assert.match(attendanceBoardPreview, /活动现场/);
  assert.match(attendanceBoardPreview, /自动签到将按活动排期开放/);
  assert.doesNotMatch(attendanceBoardPreview, /开始签到/);
});

test('member check-in preview keeps iBeacon primary and QR auxiliary', () => {
  assert.match(memberCheckinPreview, /iBeacon 是主要验证方式/);
  assert.match(servedMemberCheckinPreview, /iBeacon 是主要验证方式/);
  assert.match(memberCheckinPreview, /二维码仅作辅助入口/);
  assert.match(memberCheckinPreview, /等待自动开放/);
  assert.doesNotMatch(memberCheckinPreview, /开始签到/);
});

test('member check-in preview shows personal attendance statistics, history, and submitted task status', () => {
  assert.match(servedMemberCheckinPreview, /本学期签到/);
  assert.match(servedMemberCheckinPreview, /签到率/);
  assert.match(servedMemberCheckinPreview, /我的签到记录/);
  assert.match(servedMemberCheckinPreview, /我的任务/);
  assert.match(servedMemberCheckinPreview, /本周阅读反馈/);
  assert.match(servedMemberCheckinPreview, /需要补充具体案例后重新提交/);
  assert.match(servedMemberCheckinPreview, /修改后重新提交/);
  assert.match(servedMemberCheckinPreview, /已评分 92 分/);
});

test('member web task center supports personal submission, feedback, and resubmission', () => {
  assert.match(memberTaskPreview, /我的任务/);
  assert.match(memberTaskPreview, /只显示你的任务和提交记录/);
  assert.match(memberTaskPreview, /提交任务/);
  assert.match(memberTaskPreview, /上传附件/);
  assert.match(memberTaskPreview, /管理员反馈/);
  assert.match(memberTaskPreview, /修改后重新提交/);
  assert.match(memberTaskPreview, /已评分 92 分/);
  assert.match(memberTaskPreview, /dueAt:'2026-09-05 23:00'/);
  assert.match(memberTaskPreview, /截止：\$\{escape\(task\.dueAt\)\}/);
  assert.match(memberTaskPreview, /PDF、Word · 单个 20MB 以内/);
  assert.match(memberTaskPreview, /第 1 次提交/);
});

test('member web submissions are available in the administrator task review list', () => {
  assert.match(memberTaskPreview, /localStorage\.setItem\('qingning-task-submissions'/);
  assert.match(preview, /localStorage\.getItem\('qingning-task-submissions'/);
  assert.match(preview, /taskSubmissionDemo\.push/);
});

test('member task center reflects administrator review results from local submissions', () => {
  assert.match(preview, /function persistLocalTaskSubmission\(/);
  assert.match(memberTaskPreview, /function syncMemberTaskReviewState\(/);
  assert.match(memberTaskPreview, /已评分 \$\{latest\.score\} 分/);
  assert.match(memberTaskPreview, /window\.addEventListener\('focus'/);
});

test('member task notice follows the latest task status', () => {
  assert.match(memberTaskPreview, /id="taskNoticeText"/);
  assert.match(memberTaskPreview, /function renderTaskNotice\(/);
  assert.match(memberTaskPreview, /tasks\.filter\(item=>item\.status==='returned'\)/);
  assert.match(memberTaskPreview, /openReturned\.hidden=!returned\.length/);
});

test('member task center uses an extensible sidebar navigation', () => {
  assert.match(memberTaskPreview, /const memberModuleRegistry = \[/);
  assert.match(memberTaskPreview, /function renderMemberNavigation\(/);
  assert.match(memberTaskPreview, /data-member-module/);
  assert.match(memberTaskPreview, /签到记录/);
  assert.match(memberTaskPreview, /我的资料/);
});

test('member navigation switches to attendance history and profile content', () => {
  assert.match(memberTaskPreview, /function switchMemberModule\(/);
  assert.match(memberTaskPreview, /data-member-panel="attendance"/);
  assert.match(memberTaskPreview, /我的签到记录/);
  assert.match(memberTaskPreview, /data-member-panel="profile"/);
  assert.match(memberTaskPreview, /绑定成员编号/);
});

test('member attendance record status stays compact with centered text', () => {
  assert.match(memberTaskPreview, /\.record-row\{[^}]*align-items:center/);
  assert.match(memberTaskPreview, /\.status\{[^}]*display:inline-flex[^}]*align-items:center[^}]*justify-content:center/);
});

test('member profile change request records a reason for administrator review', () => {
  assert.match(memberTaskPreview, /id="requestProfileChange"/);
  assert.match(memberTaskPreview, /profileChangeForm/);
  assert.match(memberTaskPreview, /修改说明/);
  assert.match(memberTaskPreview, /待管理员审核/);
});

test('member profile changes are available to the administrator review queue in local preview', () => {
  assert.match(memberTaskPreview, /localStorage\.setItem\('qingning-member-change-requests'/);
  assert.match(preview, /localStorage\.getItem\('qingning-member-change-requests'/);
  assert.match(preview, /memberReviewDemo\.push/);
});

test('member profile view shows the latest local review decision', () => {
  assert.match(preview, /memberReviewDemo/);
  assert.match(memberTaskPreview, /localStorage\.getItem\('qingning-member-change-requests'/);
  assert.match(memberTaskPreview, /renderProfileReviewState/);
});

test('member can request a WeChat account rebind with a reason and optional proof', () => {
  assert.match(memberTaskPreview, /id="requestAccountRebind"/);
  assert.match(memberTaskPreview, /id="rebindForm"/);
  assert.match(memberTaskPreview, /type:'更换微信绑定'/);
  assert.match(memberTaskPreview, /accept="image\/\*"/);
});

test('member profile identifies the latest request type and next step', () => {
  assert.match(memberTaskPreview, /profile-review-type/);
  assert.match(memberTaskPreview, /更换微信绑定申请通过后，请使用新微信重新登录完成认领/);
});

test('member profile uses the shared typography scale for labels and values', () => {
  assert.match(memberTaskPreview, /id="member-typography"/);
  assert.match(memberTaskPreview, /\.profile-card h2\{font-size:var\(--font-section\)/);
  assert.match(memberTaskPreview, /\.profile-grid dd\{font-size:var\(--font-control\)/);
});

test('member profile retains a concise history of profile and rebind requests', () => {
  assert.match(memberTaskPreview, /id="profileRequestHistory"/);
  assert.match(memberTaskPreview, /renderProfileRequestHistory/);
  assert.match(memberTaskPreview, /最近申请记录/);
});

test('member check-in preview distinguishes leave proof from iBeacon-required makeup', () => {
  assert.match(servedMemberCheckinPreview, /id="leaveRequest"/);
  assert.match(servedMemberCheckinPreview, /accept="image\/\*"/);
  assert.match(servedMemberCheckinPreview, /等待管理员审核/);
  assert.match(servedMemberCheckinPreview, /id="makeupRequest"/);
  assert.match(servedMemberCheckinPreview, /补签须在活动范围内完成 iBeacon 校验/);
});

test('attendance board QR points to the served member check-in preview', () => {
  assert.match(attendanceBoardPreview, /id="checkinLink"/);
  assert.match(attendanceBoardPreview, /checkin-preview\.html\?activity=/);
  assert.match(attendanceBoardPreview, /width:240px;height:240px/);
});

test('dashboard summarizes local activities and tasks instead of a fixed empty state', () => {
  assert.match(preview, /function renderDashboardWorkspace\(/);
  assert.match(preview, /id="dashboardWorkspace"/);
  assert.match(preview, /const plannedOccurrences = activityDemo\.reduce/);
  assert.match(preview, /待准备活动/);
  assert.match(preview, /已发布任务/);
});

test('dashboard includes member profile requests in the pending review count', () => {
  assert.match(preview, /attendanceRequestDemo\.filter\(request => request\.status === 'pending'\)\.length \+ memberReviewDemo\.filter\(request => request\.status === 'pending'\)\.length/);
});

test('workbench lets administrators review leave requests with proof and a decision', () => {
  assert.match(preview, /const attendanceRequestDemo = \[/);
  assert.match(preview, /id="attendanceReviewButton"/);
  assert.match(preview, /请假申请/);
  assert.match(preview, /证明材料截图/);
  assert.match(preview, /data-attendance-decision="approved"/);
  assert.match(preview, /data-attendance-decision="rejected"/);
});

test('new module renderer waits for review handlers before the initial workbench render', () => {
  assert.match(preview, /document\.addEventListener\('DOMContentLoaded', \(\) => renderModule\(activeModuleId\)\);/);
  assert.doesNotMatch(preview, /\n\s*renderModule\(activeModuleId\);\n/);
});

test('important management actions expose concise hover guidance', () => {
  assert.match(preview, /function applyOperationHints\(/);
  assert.match(preview, /查看并处理请假、补签等申请/);
  assert.match(preview, /打开课堂互动独立页面/);
  assert.match(preview, /删除活动计划，此操作不可恢复/);
  assert.match(preview, /查看、修改个人资料或退出登录/);
});

test('activity offers a lightweight roll-call interaction with answer scores', () => {
  assert.match(preview, /interaction-board-preview\.html\?activity=/);
  assert.match(preview, /window\.open\(/);
  assert.match(interactionBoardPreview, /课堂互动/);
  assert.match(interactionBoardPreview, /\+2/);
  assert.match(interactionBoardPreview, /−1/);
  assert.match(interactionBoardPreview, /保存互动记录/);
});

test('super administrator can authorize a device and activities use only assigned devices', () => {
  assert.match(preview, /const deviceAssignmentDemo = \[/);
  assert.match(preview, /role:'super-admin'/);
  assert.match(preview, /function assignedDevicesForCurrentAdmin\(/);
  assert.match(preview, /function showDeviceAuthorizationModal\(/);
  assert.match(preview, /label:'设备'/);
  assert.match(preview, /签到设备（iBeacon）/);
  assert.match(preview, /name="deviceId"/);
  assert.match(preview, /授权管理员/);
  assert.match(preview, /先录入设备，再选择管理员授权/);
  assert.doesNotMatch(preview, /label:'场地与设备'/);
});

test('data export workspace downloads members, tasks, and submission scores as CSV', () => {
  assert.match(preview, /renderDataExportWorkspace/);
  assert.match(preview, /data-export-kind="members"/);
  assert.match(preview, /data-export-kind="tasks"/);
  assert.match(preview, /data-export-kind="submissions"/);
  assert.match(preview, /text\/csv;charset=utf-8/);
  assert.match(preview, /当前导出本地演示数据/);
});

test('data export workspace includes an attendance roster with status and verification details', () => {
  assert.match(preview, /attendanceRecordDemo/);
  assert.match(preview, /data-export-kind="attendance"/);
  assert.match(preview, /签到清单/);
  assert.match(preview, /签到状态/);
  assert.match(preview, /签到时间/);
  assert.match(preview, /签到方式/);
});

test('attendance details are exported for the selected activity only', () => {
  assert.match(preview, /id="attendanceExportActivity"/);
  assert.match(preview, /选择活动/);
  assert.match(preview, /record\.activityId === activityId/);
  assert.match(preview, /签到明细-\$\{date\}\.csv/);
  assert.match(preview, /请先选择活动/);
});

test('activity editor configures the member entry mode used by the mini program', () => {
  assert.match(preview, /name="entryMode"/);
  assert.match(preview, /名册验证/);
  assert.match(preview, /自主登记/);
  assert.match(preview, /访客签到/);
  assert.match(preview, /无需管理员审核/);
  assert.match(preview, /entryMode:String\(data\.get\('entryMode'\)/);
});

test('feature center separates available capabilities from planned independent modules', () => {
  assert.match(preview, /renderFeatureCenterWorkspace/);
  assert.match(preview, /当前可用/);
  assert.match(preview, /后续规划/);
  assert.match(preview, /target:'activities'/);
  assert.match(preview, /target:'tasks'/);
  assert.match(preview, /data-feature-target="\$\{feature\.target\}"/);
  assert.match(preview, /毕设项目资源/);
  assert.match(preview, /心理减压/);
  assert.match(preview, /面积迷宫/);
  assert.match(preview, /已开放/);
  assert.match(preview, /规划中/);
});
