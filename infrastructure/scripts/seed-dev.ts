const environmentId = process.env.CLOUDBASE_ENV_ID_DEV;

if (!environmentId) {
  throw new Error('CLOUDBASE_ENV_ID_DEV is required. Put it in .env.local, never Git.');
}

const seedPlan = {
  organization: { name: '青柠点到开发组织', code: 'qingning-dev' },
  identities: ['super_admin', 'admin', 'member_1', 'member_2'],
};

console.log(`Seed plan prepared for ${environmentId}:`);
console.log(JSON.stringify(seedPlan, null, 2));
console.log('Actual inserts are intentionally deferred until identity cloud functions exist.');
