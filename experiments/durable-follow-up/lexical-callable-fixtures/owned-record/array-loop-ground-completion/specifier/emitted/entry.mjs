const rows = [5, 8];
const first = new TypeError('fixed', { cause: 7 });
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject('../fixture.mjs') : Promise.reject(first));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === '../fixture.mjs')
            observe(61);
        if (Object.is(reason, '../fixture.mjs')) {
            observe(62);
        }
        if (reason === './fixture.mjs')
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