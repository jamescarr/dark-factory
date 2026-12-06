import type { Layout } from '../layout';
import { live } from './live';

/**
 * `live` with a digital twin between the nightly deploy and production: each release is run
 * against copies of the outside services first. A change it catches is pulled out of the release
 * and goes back to the worker; the rest goes on.
 */
export const liveTwin: Layout = {
  name: 'live-twin',
  inputs: [
    ...live.inputs.filter(input => !(input.type === 'wire' && input.from === 5 && input.fromPort === 'done')),
    { type: 'place', kind: 'digital twin', x: 840, y: 200 },
    { type: 'wire', from: 5, fromPort: 'done', to: 7, toPort: 'in' },
    { type: 'wire', from: 7, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 7, fromPort: 'failed', to: 3, toPort: 'rework' },
  ],
};
