"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.needsRosterClaim = exports.isSuperAdministrator = void 0;
var isSuperAdministrator = function (organizations) {
    if (organizations === void 0) { organizations = []; }
    return organizations.some(function (organization) { var _a; return (_a = organization.grants) === null || _a === void 0 ? void 0 : _a.some(function (grant) { return grant.role === 'super_admin'; }); });
};
exports.isSuperAdministrator = isSuperAdministrator;
var needsRosterClaim = function (organizations) {
    if (organizations === void 0) { organizations = []; }
    return !(0, exports.isSuperAdministrator)(organizations) && !organizations.some(function (organization) { var _a; return Boolean(organization.memberProfileId || ((_a = organization.memberWorkspaces) === null || _a === void 0 ? void 0 : _a.length)); });
};
exports.needsRosterClaim = needsRosterClaim;
