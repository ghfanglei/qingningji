type Database = { collection(name: string): any };
type Repository = { claimMember(input: { organizationId: string; managerId: string; memberId: string; userId: string }): Promise<any> };

export async function claimMemberIdentity({ database, repository, userId, organizationId, name, memberNo, now = () => new Date() }: {
  database: Database; repository: Repository; userId: string; organizationId?: string; name: string; memberNo: string; now?: () => Date;
}) {
  const organization = organizationId?.trim() ?? '';
  const normalizedName = name.trim();
  const normalizedNumber = memberNo.trim();
  if (!normalizedName || !normalizedNumber) throw new Error('请填写姓名和学号或工号。');
  const filter = organization ? { organizationId: organization, memberNo: normalizedNumber } : { memberNo: normalizedNumber };
  const allForNumber = (await database.collection('memberProfiles').where(filter).limit(1000).get()).data ?? [];
  if (!organization && allForNumber.some((profile: any) => profile.status !== 'archived' && profile.name !== normalizedName)) throw new Error('这个学号或工号对应的姓名不一致，请联系管理员核实名册。');
  const matches = allForNumber.filter((profile: any) => profile.status !== 'archived' && profile.name === normalizedName);
  if (matches.length === 0) throw new Error('名册中没有匹配的人员，请核对信息或联系管理员。');
  if (allForNumber.some((profile: any) => profile.userId && profile.userId !== userId)) throw new Error('这个学号或工号已绑定其他微信账号，请联系管理员。');
  const claimed = [];
  for (const match of matches) {
    const profile = await repository.claimMember({ organizationId: String(match.organizationId), managerId: String(match.managerId), memberId: String(match.id ?? match._id), userId });
    if (!profile) throw new Error('该人员身份已被认领，请联系管理员。');
    claimed.push(profile);
  }
  for (const claimedOrganization of new Set(matches.map((match: any) => String(match.organizationId)))) {
    const existing = (await database.collection('roleGrants').where({ userId, organizationId: claimedOrganization, role: 'member' }).limit(1).get()).data ?? [];
    if (existing.length === 0) {
      const timestamp = now().toISOString();
      const grantId = `member-grant__${claimedOrganization}__${userId}`;
      await database.collection('roleGrants').doc(encodeURIComponent(grantId)).set({ data: {
        id: grantId, userId, organizationId: claimedOrganization, role: 'member', status: 'active',
        effectiveFrom: timestamp.slice(0, 10), permissionCodes: [], createdAt: timestamp, updatedAt: timestamp,
      } });
    }
  }
  return { memberProfileId: claimed[0].id, memberProfileIds: claimed.map((profile) => profile.id), userId };
}
