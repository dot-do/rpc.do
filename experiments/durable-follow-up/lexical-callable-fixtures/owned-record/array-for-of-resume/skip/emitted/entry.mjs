const rows = [5, 8, 99];
for (const item of rows) {
    observe(item);
    if (item === 5)
        break;
    await (item === 0 ? Promise.reject(42) : Promise.resolve(11));
    if (item === 5)
        rows[1] = 9;
    if (item === 9)
        break;
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map