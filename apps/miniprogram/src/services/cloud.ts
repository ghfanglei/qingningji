const OWN_ENV = 'cloud1-d1gwxq3st91897b65';
const RESOURCE_APP_ID = 'wxeb311b137180221c';
const RESOURCE_ENV = 'cloud1-d9gk91ogm6d9095ed';

interface SharedCloud {
  init(): Promise<unknown>;
  callFunction(options: {
    name: string;
    data: Record<string, unknown>;
  }): Promise<{ result?: unknown }>;
  uploadFile(options: {
    cloudPath: string;
    filePath: string;
  }): Promise<{ fileID: string }>;
}

let sharedCloud: Promise<SharedCloud> | undefined;

export function initCloud(): Promise<SharedCloud> {
  if (wx.cloud) {
    wx.cloud.init({ env: OWN_ENV, traceUser: true });
  }
  const Cloud = (
    wx.cloud as unknown as {
      Cloud: new (options: { resourceAppid: string; resourceEnv: string }) => SharedCloud;
    }
  ).Cloud;
  const client = new Cloud({ resourceAppid: RESOURCE_APP_ID, resourceEnv: RESOURCE_ENV });
  sharedCloud = Promise.resolve(client.init())
    .then(() => client)
    .catch((error) => {
      sharedCloud = undefined;
      throw error;
    });
  return sharedCloud;
}

function getClient(): Promise<SharedCloud> {
  return sharedCloud ?? initCloud();
}

export async function callCommand(
  name: string,
  data: Record<string, unknown>
): Promise<{ result?: unknown }> {
  return (await getClient()).callFunction({ name, data });
}

export async function uploadCloudFile(options: {
  cloudPath: string;
  filePath: string;
}): Promise<{ fileID: string }> {
  return (await getClient()).uploadFile(options);
}
