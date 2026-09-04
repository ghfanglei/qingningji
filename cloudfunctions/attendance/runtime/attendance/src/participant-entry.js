"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAttendanceParticipantEntry = createAttendanceParticipantEntry;
function documentId(...parts) {
    return parts.map((part) => encodeURIComponent(part)).join('__');
}
function clean(value) {
    return typeof value === 'string' ? value.trim() : '';
}
async function records(collection, filters, limit = 2) {
    return (await collection.where(filters).limit(limit).get()).data;
}
async function first(collection, filters) {
    return (await records(collection, filters, 1))[0];
}
function storedData(record) {
    const { _id: _ignored, ...data } = record;
    return data;
}
function requireValue(value, message) {
    if (!value)
        throw new Error(message);
    return value;
}
function recordDocumentId(record, fallback) {
    return clean(record._id) || documentId(fallback);
}
async function resolvePlatformUserId(transaction, openId, timestamp) {
    const users = transaction.collection('users');
    let matches = await records(users, { openId });
    if (matches.length === 0)
        matches = await records(users, { wechatIdentity: openId });
    if (matches.length > 1)
        throw new Error('The WeChat identity matches more than one platform account.');
    if (matches.length === 1) {
        if (matches[0].status !== 'active')
            throw new Error('The platform account is not active.');
        return clean(matches[0].id) || clean(matches[0]._id);
    }
    const userId = documentId('wechat-user', openId);
    await users.doc(userId).set({
        data: { id: userId, openId, status: 'active', createdAt: timestamp, updatedAt: timestamp },
    });
    return userId;
}
function requireCheckInTime(activity, at) {
    const startAt = Date.parse(clean(activity.startAt));
    const endAt = Date.parse(clean(activity.endAt));
    const timestamp = at.getTime();
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || timestamp < startAt || timestamp > endAt) {
        throw new Error('Check-in is outside the activity time range.');
    }
}
function beaconNumber(value) {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535 ? parsed : undefined;
}
async function requireActivityBeacon(transaction, activity, input) {
    const uuid = clean(input.uuid).toLowerCase();
    const major = beaconNumber(input.major);
    const minor = beaconNumber(input.minor);
    if (!uuid || major === undefined || minor === undefined)
        throw new Error('A complete iBeacon signal is required.');
    const deviceId = clean(activity.deviceId);
    if (!deviceId)
        throw new Error('The iBeacon device does not match this activity.');
    const device = await first(transaction.collection('devices'), {
        id: deviceId,
        organizationId: clean(activity.organizationId),
        status: 'active',
    });
    if (!device
        || clean(device.uuid).toLowerCase() !== uuid
        || beaconNumber(device.major) !== major
        || beaconNumber(device.minor) !== minor) {
        throw new Error('The iBeacon device does not match this activity.');
    }
}
function requireWritableStatus(record) {
    const status = clean(record?.status);
    if (!record || status === 'pending')
        return;
    throw new Error('Attendance record cannot be checked in from its current status.');
}
function checkedInResult(record) {
    return clean(record?.status) === 'checked_in' ? { record: storedData(record) } : undefined;
}
async function ensureMemberGrant(transaction, organizationId, userId, timestamp) {
    const grants = transaction.collection('roleGrants');
    const existing = await records(grants, { userId, organizationId, role: 'member' }, 20);
    const on = timestamp.slice(0, 10);
    const effectiveGrant = existing.find((grant) => {
        const effectiveFrom = clean(grant.effectiveFrom) || clean(grant.startAt);
        const effectiveTo = clean(grant.effectiveTo) || clean(grant.endAt);
        return grant.status === 'active' && Boolean(effectiveFrom) && effectiveFrom <= on && (!effectiveTo || on <= effectiveTo);
    });
    if (effectiveGrant)
        return;
    if (existing.length > 0)
        throw new Error('Member access is not active.');
    const grantId = documentId('member-grant', organizationId, userId);
    await grants.doc(grantId).set({ data: {
            id: grantId,
            userId,
            organizationId,
            role: 'member',
            status: 'active',
            effectiveFrom: timestamp.slice(0, 10),
            permissionCodes: [],
            createdAt: timestamp,
            updatedAt: timestamp,
        } });
}
function createAttendanceParticipantEntry({ database, now = () => new Date(), memberIdGenerator = () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, }) {
    return {
        async checkIn(rawInput) {
            const input = {
                ...rawInput,
                organizationId: requireValue(clean(rawInput.organizationId), 'Organization is required.'),
                activityId: requireValue(clean(rawInput.activityId), 'Activity is required.'),
                name: requireValue(clean(rawInput.name), 'Name is required.'),
                unit: clean(rawInput.unit),
                memberNo: clean(rawInput.memberNo),
            };
            return database.runTransaction(async (transaction) => {
                const activities = transaction.collection('activities');
                const members = transaction.collection('memberProfiles');
                const attendance = transaction.collection('attendanceRecords');
                const activity = await first(activities, { id: input.activityId, organizationId: input.organizationId });
                if (!activity)
                    throw new Error('Activity was not found.');
                if (activity.status === 'draft' || activity.status === 'ended' || activity.status === 'cancelled') {
                    throw new Error('Activity is not accepting check-ins.');
                }
                const mode = activity.entryMode === 'self_registration' || activity.entryMode === 'guest' ? activity.entryMode : 'roster';
                const currentTime = now();
                requireCheckInTime(activity, currentTime);
                await requireActivityBeacon(transaction, activity, input);
                const timestamp = currentTime.toISOString();
                const managerId = clean(activity.managerId);
                const userId = await resolvePlatformUserId(transaction, input.openId, timestamp);
                let member;
                let participantType = 'member';
                if (mode === 'roster') {
                    requireValue(input.memberNo, 'Member number is required.');
                    const matches = await records(members, {
                        organizationId: input.organizationId,
                        name: input.name,
                        memberNo: input.memberNo,
                    });
                    if (matches.length !== 1)
                        throw new Error('Roster member was not found.');
                    member = matches[0];
                    const boundUser = clean(member.userId);
                    if (boundUser && boundUser !== userId)
                        throw new Error('Roster member is already bound to another account.');
                    const rosterRecord = await first(attendance, {
                        organizationId: input.organizationId,
                        activityId: input.activityId,
                        memberProfileId: clean(member.id),
                    });
                    if (!rosterRecord)
                        throw new Error('Roster member is not included in this activity.');
                    await ensureMemberGrant(transaction, input.organizationId, userId, timestamp);
                    const repeated = checkedInResult(rosterRecord);
                    if (repeated)
                        return repeated;
                    requireWritableStatus(rosterRecord);
                    await members.doc(recordDocumentId(member, clean(member.id))).set({
                        data: { ...storedData(member), userId, updatedAt: timestamp },
                    });
                    const checkedRecord = {
                        ...storedData(rosterRecord),
                        participantType,
                        userId,
                        unit: clean(member.unit),
                        status: 'checked_in',
                        checkedAt: clean(rosterRecord.checkedAt) || timestamp,
                        method: 'ibeacon',
                        updatedAt: timestamp,
                    };
                    await attendance.doc(recordDocumentId(rosterRecord, clean(rosterRecord.id))).set({ data: checkedRecord });
                    return { record: checkedRecord };
                }
                if (mode === 'self_registration') {
                    requireValue(input.unit, 'Unit is required.');
                    requireValue(input.memberNo, 'Member number is required.');
                    const matches = await records(members, {
                        organizationId: input.organizationId,
                        managerId,
                        memberNo: input.memberNo,
                    });
                    if (matches.length > 1)
                        throw new Error('Member number is duplicated.');
                    member = matches[0];
                    const profilesForUser = await records(members, { organizationId: input.organizationId, managerId, userId });
                    if (profilesForUser.length > 1)
                        throw new Error('The account is linked to more than one member profile.');
                    const memberForUser = profilesForUser[0];
                    if (memberForUser && member && clean(memberForUser.id) !== clean(member.id)) {
                        throw new Error('The account is already linked to another member profile.');
                    }
                    if (member && (clean(member.name) !== input.name || (clean(member.userId) && clean(member.userId) !== userId))) {
                        throw new Error('Member number belongs to another roster member.');
                    }
                    if (!member && memberForUser)
                        throw new Error('The account is already linked to another member profile.');
                    const memberId = clean(member?.id) || memberIdGenerator();
                    await ensureMemberGrant(transaction, input.organizationId, userId, timestamp);
                    const memberData = {
                        ...(member ? storedData(member) : {}),
                        id: memberId,
                        organizationId: input.organizationId,
                        managerId,
                        name: input.name,
                        memberNo: input.memberNo,
                        unit: input.unit,
                        groups: Array.isArray(member?.groups) ? member.groups : [clean(activity.groupName) || '活动参与者'],
                        userId,
                        status: 'active',
                        createdAt: clean(member?.createdAt) || timestamp,
                        updatedAt: timestamp,
                    };
                    const memberDocumentId = member
                        ? recordDocumentId(member, memberId)
                        : documentId('self-registration', input.organizationId, managerId, userId);
                    await members.doc(memberDocumentId).set({ data: memberData });
                    member = memberData;
                }
                else {
                    requireValue(input.unit, 'Unit is required.');
                    participantType = 'guest';
                }
                const memberProfileId = member ? clean(member.id) : '';
                const existing = await first(attendance, participantType === 'guest'
                    ? { organizationId: input.organizationId, activityId: input.activityId, userId, participantType: 'guest' }
                    : { organizationId: input.organizationId, activityId: input.activityId, memberProfileId });
                const repeated = checkedInResult(existing);
                if (repeated)
                    return repeated;
                requireWritableStatus(existing);
                const recordId = clean(existing?.id) || (participantType === 'guest'
                    ? `${input.activityId}:guest:${userId}`
                    : `${input.activityId}:${memberProfileId}`);
                const record = {
                    ...(existing ? storedData(existing) : {}),
                    id: recordId,
                    activityId: input.activityId,
                    organizationId: input.organizationId,
                    managerId,
                    activityName: clean(activity.name),
                    activityDate: clean(activity.startAt).slice(0, 10),
                    location: clean(activity.location),
                    groupName: clean(activity.groupName),
                    participantType,
                    userId,
                    memberProfileId,
                    memberName: input.name,
                    memberNo: member ? clean(member.memberNo) : '',
                    unit: input.unit,
                    status: 'checked_in',
                    checkedAt: clean(existing?.checkedAt) || timestamp,
                    method: 'ibeacon',
                    createdAt: clean(existing?.createdAt) || timestamp,
                    updatedAt: timestamp,
                };
                await attendance.doc(recordDocumentId(existing ?? {}, recordId)).set({ data: record });
                return { record };
            });
        },
    };
}
