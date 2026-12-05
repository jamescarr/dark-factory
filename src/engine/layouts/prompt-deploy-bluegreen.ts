import type { Layout } from '../layout';
import { promptDeployMonitored } from './prompt-deploy-monitored';

/** `prompt-deploy-monitored` with the deploy set to blue-green: the old release stays live, so a bad release harms nobody and mitigating it is quick. */
export const promptDeployBluegreen: Layout = {
  name: 'prompt-deploy-bluegreen',
  inputs: [...promptDeployMonitored.inputs, { type: 'set', id: 2, setting: 'strategy', value: 2 }],
};
