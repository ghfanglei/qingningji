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
    const activeGrants = organizationGrants.filter((candidate) => isEffective(candidate, request.on));
    if (activeGrants.length === 0) {
        throw new AuthorizationError('Authorization rejected: no active authorization.');
    }
    const permittedGrants = request.requiredPermission
        ? activeGrants.filter((grant) => grant.role === 'super_admin' || grant.permissionCodes?.includes(request.requiredPermission))
        : activeGrants;
    if (permittedGrants.length === 0) {
        throw new AuthorizationError('Authorization rejected: permission is not granted.');
    }
    const grant = permittedGrants.find((candidate) => candidate.role === 'super_admin' || !request.targetGroupId || candidate.groupIds?.includes(request.targetGroupId));
    if (!grant) {
        throw new AuthorizationError('Authorization rejected: group scope does not include the target.');
    }
    return grant;
}
