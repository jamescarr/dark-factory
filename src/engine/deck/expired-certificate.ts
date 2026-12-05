import { effectRow, type OutsideRow } from '../outside';

/** Takes production down until someone responds. */
export const expiredCertificate: OutsideRow = {
  kind: 'expired certificate',
  perDay: 0.01,
  effect: effectRow({ down: true }),
};
