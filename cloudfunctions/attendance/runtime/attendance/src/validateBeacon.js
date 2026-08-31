"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateBeacon = validateBeacon;
function validateBeacon(input) {
    if (input.now > input.session.expiresAt)
        return { valid: false, reason: '签到会话已结束。' };
    const binding = input.bindings.find((item) => item.organizationId === input.session.organizationId && item.venueId === input.session.venueId && item.status === 'active' && item.uuid === input.detected.uuid && item.major === input.detected.major && item.minor === input.detected.minor);
    return binding ? { valid: true } : { valid: false, reason: '未发现该场地已绑定的设备。' };
}
