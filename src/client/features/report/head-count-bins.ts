import { TOP_CITIZENS_BIN } from '@shared/index';

/** Ticks of a histogram of head counts where there is no room for all of them. */
export const EVERY_FIFTH_BIN = [1, 5, 10, 15, 20, TOP_CITIZENS_BIN];

/** `top`: the last bin, which holds everything from that number upwards. */
export const formatBin = (people: number, top: number = TOP_CITIZENS_BIN) =>
  people === top ? `${people} คนขึ้นไป` : `${people} คน`;

export const formatBinTick = (people: number, top: number = TOP_CITIZENS_BIN) =>
  people === top ? `${people}+` : String(people);
