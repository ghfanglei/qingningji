function trimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function parseQuery(query) {
  if (!query) return {};
  return query.split('&').reduce(function (result, pair) {
    var separator = pair.indexOf('=');
    var key = separator >= 0 ? pair.slice(0, separator) : pair;
    var value = separator >= 0 ? pair.slice(separator + 1) : '';
    try {
      result[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
    } catch (_) {}
    return result;
  }, {});
}

function sceneOptions(scene) {
  var value = trimmedString(scene);
  if (!value) return {};
  try { return parseQuery(decodeURIComponent(value)); } catch (_) { return {}; }
}

function pathOptions(path) {
  var value = trimmedString(path);
  var query = value.indexOf('?') >= 0 ? value.slice(value.indexOf('?') + 1) : '';
  return parseQuery(query);
}

function resolveActivityLocator(options) {
  var scene = sceneOptions(options.scene);
  var path = pathOptions(options.path);
  var organizationId = trimmedString(options.organizationId) || trimmedString(scene.organizationId) || trimmedString(path.organizationId);
  var activityId = trimmedString(options.activityId) || trimmedString(scene.activityId) || trimmedString(path.activityId);
  return organizationId && activityId ? { organizationId: organizationId, activityId: activityId } : undefined;
}

function isActivityScanCancelled(error) {
  var message = error instanceof Error
    ? error.message
    : trimmedString(error && error.errMsg) || trimmedString(error);
  return /cancel/i.test(message);
}

var nameField = { name: 'name', label: '姓名', placeholder: '请输入真实姓名' };
var unitField = { name: 'unit', label: '单位', placeholder: '例如学校、公司或社团' };
var memberNoField = { name: 'memberNo', label: '工号 / 学号', placeholder: '请输入工号或学号' };
var presentations = {
  roster: { title: '验证成员身份', description: '请填写与成员名册一致的信息，验证后完成本次签到。', buttonText: '验证并签到', fields: [nameField, memberNoField] },
  self_registration: { title: '登记身份并签到', description: '首次参加请登记身份；下次可直接使用已绑定的成员信息。', buttonText: '登记并签到', fields: [nameField, unitField, memberNoField] },
  guest: { title: '填写信息并签到', description: '信息只用于本次签到记录，不会加入组织成员名册。', buttonText: '确认签到', fields: [nameField, unitField] }
};

function entryPresentationFor(mode) { return presentations[mode]; }

function validateEntryFields(mode, fields) {
  if (!fields.name.trim()) return '请填写姓名。';
  if ((mode === 'self_registration' || mode === 'guest') && !fields.unit.trim()) return '请填写单位。';
  if ((mode === 'roster' || mode === 'self_registration') && !fields.memberNo.trim()) return '请填写工号或学号。';
  return undefined;
}

module.exports = { entryPresentationFor: entryPresentationFor, isActivityScanCancelled: isActivityScanCancelled, resolveActivityLocator: resolveActivityLocator, validateEntryFields: validateEntryFields };
