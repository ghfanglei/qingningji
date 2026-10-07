"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.needsRosterClaim = exports.isSuperAdministrator = void 0;
const isSuperAdministrator = (organizations = []) => organizations.some((organization) => organization.grants?.some((grant) => grant.role === 'super_admin'));
exports.isSuperAdministrator = isSuperAdministrator;
const needsRosterClaim = (organizations = []) => !(0, exports.isSuperAdministrator)(organizations) && !organizations.some((organization) => Boolean(organization.memberProfileId || organization.memberWorkspaces?.length));
exports.needsRosterClaim = needsRosterClaim;
