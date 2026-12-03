import { parentPort, workerData } from 'node:worker_threads';
import { localD1, environment, post } from './local-d1.js';

const env = environment(localD1(workerData.file, false));
parentPort.postMessage('ready');
parentPort.once('message', async () => {
  const res = await post(env, workerData.report, workerData.key);
  env.DB.sql.close();
  parentPort.postMessage(res.status);
});
