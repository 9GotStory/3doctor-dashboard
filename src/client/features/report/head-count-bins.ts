import { TOP_CITIZENS_BIN } from '@shared/index';

/** Ticks of a histogram of head counts where there is no room for all of them. */
export const EVERY_FIFTH_BIN = [1, 5, 10, 15, 20, TOP_CITIZENS_BIN];

export const formatBin = (citizens: number) =>
  citizens === TOP_CITIZENS_BIN ? `${citizens} คนขึ้นไป` : `${citizens} คน`;

export const formatBinTick = (citizens: number) =>
  citizens === TOP_CITIZENS_BIN ? `${citizens}+` : String(citizens);
