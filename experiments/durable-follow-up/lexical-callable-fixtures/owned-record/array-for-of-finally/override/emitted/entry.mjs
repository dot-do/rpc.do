const rows = [5, 8, 99];
for (const item of rows) {
    try {
        observe(item);
        await (item === 9 ? Promise.reject(42) : Promise.resolve(11));
        observe(60);
        if (item === 5)
            rows[1] = 9;
        if (item === 9)
            break;
    }
    finally {
        observe(70);
        if (item === 9)
            break;
    }
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map