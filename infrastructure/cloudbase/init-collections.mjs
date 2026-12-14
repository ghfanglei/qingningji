import { execSync } from 'node:child_process';

const envId = process.env.CLOUDBASE_ENV_ID || 'cloud1-d9gk91ogm6d9095ed';
const params = JSON.stringify({ action: 'initCollections' });

console.log(`[init-collections] Invoking svc-core.initCollections on env ${envId}...`);
execSync(`tcb fn invoke svc-core -e ${envId} --params "${params.replace(/"/g, '\\"')}"`, {
  stdio: 'inherit',
});
