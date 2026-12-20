import {
  buildRosterTemplateXlsx,
  parseRosterRows,
  readRosterXlsx,
} from '../../core/xlsxRosterParser';
import { writeXlsx } from '../../core/xlsxWriter';
import type { HandlerContext } from './adminHandlers';

function triggerDownload(data: Blob | Uint8Array, filename: string) {
  const blob =
    data instanceof Blob
      ? data
      : new Blob(
          [data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer],
          { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
        );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function handleOrgRosterClick(
  ctx: HandlerContext,
  action: string,
  target: HTMLElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;

  if (action === 'toggle-create-org') {
    store.setState((prev) => ({ showCreateOrgForm: !prev.showCreateOrgForm }));
    return true;
  }

  if (action === 'toggle-create-course') {
    store.setState((prev) => ({ showCreateCourseForm: !prev.showCreateCourseForm }));
    return true;
  }

  if (action === 'archive-org') {
    const orgId = target.dataset.orgId ?? '';
    if (!orgId) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.updateOrganization({ orgId, status: 'archived' });
      await refreshAll();
      notify('班级已归档');
    } catch (err) {
      setError(err, '归档失败');
    }
    return true;
  }

  if (action === 'review-org-request') {
    const requestId = target.dataset.requestId ?? '';
    const decision = target.dataset.decision === 'rejected' ? 'rejected' : 'approved';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.reviewOrgRequest({ requestId, decision });
      await refreshAll();
      notify(decision === 'approved' ? '已批准建班申请' : '已驳回建班申请');
    } catch (err) {
      setError(err, '审核失败');
    }
    return true;
  }

  if (action === 'archive-course') {
    const courseId = target.dataset.courseId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.archiveCourse({ courseId });
      await refreshAll();
      notify('课程已归档');
    } catch (err) {
      setError(err, '归档课程失败');
    }
    return true;
  }

  if (action === 'unbind-course-org') {
    const courseId = target.dataset.courseId ?? '';
    const orgId = target.dataset.orgId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.unbindCourseOrg({ courseId, orgId });
      await refreshAll();
      notify('已解除班级关联');
    } catch (err) {
      setError(err, '解除关联失败');
    }
    return true;
  }

  if (action === 'download-roster-template') {
    triggerDownload(buildRosterTemplateXlsx(), '青柠集_名单导入模板.xlsx');
    return true;
  }

  if (action === 'clear-roster-preview') {
    store.setState({ rosterRows: [], rosterPreview: null });
    return true;
  }

  if (action === 'commit-roster-import') {
    const rows = store.getState().rosterRows;
    if (rows.length === 0) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.commitRosterImport(rows);
      store.setState({ rosterRows: [], rosterPreview: null });
      await refreshAll();
      notify('名单导入完成');
    } catch (err) {
      setError(err, '导入名单失败');
    }
    return true;
  }

  if (action === 'open-unbind-student') {
    store.setState({ unbindTargetUserId: target.dataset.userId ?? null });
    return true;
  }

  if (action === 'cancel-unbind-student') {
    store.setState({ unbindTargetUserId: null });
    return true;
  }

  return false;
}

export async function handleOrgRosterSubmit(
  ctx: HandlerContext,
  formName: string,
  form: HTMLFormElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;
  const fd = new FormData(form);

  if (formName === 'create-org') {
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.createOrganization({
        name: String(fd.get('name') ?? '').trim(),
        category: String(fd.get('category') ?? '班级').trim(),
        qqGroupId: String(fd.get('qqGroupId') ?? '').trim() || undefined,
      });
      store.setState({ showCreateOrgForm: false });
      await refreshAll();
      notify('班级已创建');
    } catch (err) {
      setError(err, '创建班级失败');
    }
    return true;
  }

  if (formName === 'create-course') {
    try {
      store.setState({ loading: true, errorMessage: null });
      const orgId = String(fd.get('orgId') ?? '').trim();
      await api.createCourse({
        name: String(fd.get('name') ?? '').trim(),
        semester: String(fd.get('semester') ?? '').trim(),
        orgIds: orgId ? [orgId] : undefined,
      });
      store.setState({ showCreateCourseForm: false });
      await refreshAll();
      notify('课程已创建');
    } catch (err) {
      setError(err, '创建课程失败');
    }
    return true;
  }

  if (formName === 'bind-course-org') {
    const courseId = form.dataset.courseId ?? '';
    const orgId = String(fd.get('orgId') ?? '').trim();
    if (!courseId || !orgId) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.bindCourseOrg({ courseId, orgId });
      await refreshAll();
      notify('已关联班级');
    } catch (err) {
      setError(err, '关联班级失败');
    }
    return true;
  }

  if (formName === 'confirm-unbind-student') {
    const userId = form.dataset.userId ?? '';
    const reason = String(fd.get('reason') ?? '').trim();
    if (!userId || !reason) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.unbindStudentIdentity({ userId, reason });
      store.setState({ unbindTargetUserId: null });
      await refreshAll();
      notify('已解绑微信');
    } catch (err) {
      setError(err, '解绑微信失败');
    }
    return true;
  }

  if (formName === 'export-five-in-one') {
    try {
      store.setState({ loading: true, errorMessage: null });
      const report = await api.exportFiveInOneReport({
        courseId: String(fd.get('courseId') ?? '').trim() || undefined,
        orgId: String(fd.get('orgId') ?? '').trim() || undefined,
        checkinSessionIds: fd.getAll('checkinSessionIds').map(String),
        trainingTaskIds: fd.getAll('trainingTaskIds').map(String),
        homeworkTaskIds: fd.getAll('homeworkTaskIds').map(String),
      });
      const bytes = writeXlsx(report.sheets);
      triggerDownload(bytes, `青柠集_综合报表_${new Date().toISOString().slice(0, 10)}.xlsx`);
      store.setState({ loading: false });
      notify('报表已导出');
    } catch (err) {
      setError(err, '导出报表失败');
    }
    return true;
  }

  return false;
}

export async function handleRosterFileUpload(
  ctx: HandlerContext,
  input: HTMLInputElement
): Promise<void> {
  const file = input.files?.[0];
  if (!file) return;
  const { api, store, setError } = ctx;
  try {
    store.setState({ loading: true, errorMessage: null });
    const matrix = file.name.toLowerCase().endsWith('.xlsx')
      ? await readRosterXlsx(file)
      : (await file.text())
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => line.split(','));
    const rows = parseRosterRows(matrix);
    const preview = await api.previewRosterImport(rows);
    store.setState({ rosterRows: rows, rosterPreview: preview, loading: false });
  } catch (err) {
    setError(err, '解析名单文件失败');
  } finally {
    input.value = '';
  }
}
