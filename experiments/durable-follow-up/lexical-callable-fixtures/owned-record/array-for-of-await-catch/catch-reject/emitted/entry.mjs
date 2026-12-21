const rows = [5, 8, 99];
for (const item of rows) {
    try {
        observe(item);
        await (item === 9 ? Promise.reject(43) : Promise.resolve(11));
        observe(60);
        if (item === 5) {
            rows[1] = 9;
            continue;
        }
        if (item === 9)
            break;
    }
    catch (reason) {
        observe(reason);
        await (reason === 43 ? Promise.reject(77) : Promise.resolve(21));
        observe(reason);
        if (reason === 42)
            continue;
        throw reason;
    }
    finally {
        observe(70);
        await Promise.resolve(22);
        observe(71);
    }
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map