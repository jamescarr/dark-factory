/** A part is a row. Later bullets add the fields; the kernel needs the name and the ledger the rent. */
export interface PartRow {
  readonly kind: string;
  /** What a placed part costs per 30-day month, billed daily. Absent means none. */
  readonly rent?: number;
}
