import { Tier, live as value } from "./state.mjs";
const seen = Tier.Ready;
observe(seen);
observe(Tier[8]);
observe(value);
export const latest = seen;
//# sourceMappingURL=entry.mjs.map