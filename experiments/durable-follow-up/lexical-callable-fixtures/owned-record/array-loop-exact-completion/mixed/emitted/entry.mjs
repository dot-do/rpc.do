const rows = [5, 8];
const first = new TypeError('fixed', { cause: 7 });
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject(-0) : Promise.reject(first));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === 0)
            observe(61);
        if (Object.is(reason, -0)) {
            observe(62);
            continue;
        }
        if (Object.is(reason, 0))
            observe(63);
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