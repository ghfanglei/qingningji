"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthorizationError = void 0;
exports.authorize = authorize;
class AuthorizationError extends Error {
}
exports.AuthorizationError = AuthorizationError;
function isEffective(grant, on) {
    return grant.status === 'active' && grant.effectiveFrom <= on && (!grant.effectiveTo || on <= grant.effectiveTo);
}
function authorize(request) {
    const organizationGrants = request.grants.filter((grant) => grant.userId === request.userId && grant.organizationId === request.organizationId);
    if (organizationGrants.length === 0) {
        throw new AuthorizationError('Authorization rejected: organization does not match.');
    }
    const grant = organizationGrants.find((candidate) => isEffective(candidate, request.on));
    if (!grant) {
        throw new AuthorizationError('Authorization rejected: no active authorization.');
    }
    if (grant.role === 'super_admin')
        return grant;
    if (request.requiredPermission && !grant.permissionCodes.includes(request.requiredPermission)) {
        throw new AuthorizationError('Authorization rejected: permission is not granted.');
    }
    if (request.targetGroupId && !grant.groupIds?.includes(request.targetGroupId)) {
        throw new AuthorizationError('Authorization rejected: group scope does not include the target.');
    }
    return grant;
}
