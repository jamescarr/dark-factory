import type { Layout } from '../layout';
import { promptDeployGated } from './prompt-deploy-gated';

/** `prompt-deploy-gated` with `monitoring` watching production, so a failed deploy is found in minutes and not through churn. */
export const promptDeployMonitored: Layout = {
  name: 'prompt-deploy-monitored',
  inputs: [...promptDeployGated.inputs, { type: 'place', kind: 'monitoring', x: 960, y: 160 }],
};
