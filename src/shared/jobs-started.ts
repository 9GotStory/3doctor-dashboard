/** How many of the three jobs an อสม. has started: any item done, or anyone screened (ADR-0025). */
export function countJobsStarted(work: {
  ncdsDone: number;
  carbDone: number;
  screened: number;
}): 0 | 1 | 2 | 3 {
  const started = [work.ncdsDone, work.carbDone, work.screened].filter((done) => done > 0);
  return started.length as 0 | 1 | 2 | 3;
}
