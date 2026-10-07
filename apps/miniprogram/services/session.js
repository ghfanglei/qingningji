"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMiniProgramSession = getMiniProgramSession;
function getMiniProgramSession(input) {
    const organization = input.organizations.find((item) => item.id === input.selectedOrganizationId) ?? input.organizations[0];
    if (!organization)
        return { screen: 'claim', mode: 'member', canEnterManagement: false };
    const canEnterManagement = organization.grants.some((grant) => grant.status === 'active' && grant.role !== 'member' && grant.effectiveFrom <= input.on && (!grant.effectiveTo || input.on <= grant.effectiveTo));
    return { screen: 'today', mode: 'member', canEnterManagement, organization };
}
