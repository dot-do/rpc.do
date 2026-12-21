import { total } from "./state.mjs";
observe(total);
function pair(a = 4, b = a + 3) {
    return a + a + b + arguments.length;
}
const explicit = [undefined, 8];
const sparse = [, 8];
const missing = [];
const zero = [0, 0];
export const explicitResult = pair(...explicit);
export const sparseResult = pair(...sparse);
export const missingResult = pair(...missing);
export const latest = pair(...zero);
//# sourceMappingURL=entry.mjs.map