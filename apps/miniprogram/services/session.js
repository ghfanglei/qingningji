"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMiniProgramSession = getMiniProgramSession;
function getMiniProgramSession(input) {
    var _a;
    var organization = (_a = input.organizations.find(function (item) { return item.id === input.selectedOrganizationId; })) !== null && _a !== void 0 ? _a : input.organizations[0];
    if (!organization)
        return { screen: 'claim', mode: 'member', canEnterManagement: false };
    var canEnterManagement = organization.grants.some(function (grant) { return grant.status === 'active' && grant.role !== 'member' && grant.effectiveFrom <= input.on && (!grant.effectiveTo || input.on <= grant.effectiveTo); });
    return { screen: 'today', mode: 'member', canEnterManagement: canEnterManagement, organization: organization };
}
