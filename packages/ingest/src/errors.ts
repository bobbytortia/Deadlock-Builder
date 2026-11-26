/** Raised for any structural surprise in the source data. The CLI prints it and exits non-zero. */
export class IngestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestError';
  }
}

export const fail = (msg: string): never => {
  throw new IngestError(msg);
};

/** Mutable bag of report entries filled by the normalisers. */
export interface ReportSink {
  warnings: string[];
  unknownUnits: Array<{ owner: string; key: string }>;
  nullTypeSections: Array<{ item: string; section: string }>;
  altFireFallbacks: Array<{ hero: string; field: string }>;
  unresolvedDescriptions: Array<{ owner: string; descKey: string | null }>;
  excludedItems: Record<string, string[]>;
  formDifferences: string[];
  heroStartingResists: Array<{ hero: string; bulletResist: number; spiritResist: number }>;
  skippedEmptyStrings: Array<{ owner: string; key: string }>;
  nullValueProps: Array<{ owner: string; key: string }>;
  sentinelsDropped: Array<{ owner: string; key: string; value: number }>;
  unitConverted: Array<{ owner: string; key: string; from: number; to: number; unit: string }>;
  unitSuspect: Array<{ owner: string; key: string; value: number; unit: string }>;
  ignoredInnate: Array<{ item: string; key: string }>;
  missingInnateProps: Array<{ item: string; key: string }>;
}

export const newReportSink = (): ReportSink => ({
  warnings: [],
  unknownUnits: [],
  nullTypeSections: [],
  altFireFallbacks: [],
  unresolvedDescriptions: [],
  excludedItems: {},
  formDifferences: [],
  heroStartingResists: [],
  skippedEmptyStrings: [],
  nullValueProps: [],
  sentinelsDropped: [],
  unitConverted: [],
  unitSuspect: [],
  ignoredInnate: [],
  missingInnateProps: [],
});
