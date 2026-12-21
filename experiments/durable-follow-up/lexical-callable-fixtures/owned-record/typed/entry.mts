import { Tier, live as value } from "./state.mjs";
declare function observe(value: number | string): void;
const seen: number = Tier.Ready;
observe(seen);
observe(Tier[8]);
observe(value);
export const latest: number = seen;
