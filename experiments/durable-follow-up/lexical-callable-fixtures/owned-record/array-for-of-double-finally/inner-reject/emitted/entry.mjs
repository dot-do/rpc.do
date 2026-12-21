const rows = [5, 8, 99];
for (const item of rows) {
    try {
        try {
            observe(item);
            await (item === 9 ? Promise.reject(42) : Promise.resolve(11));
            observe(60);
            if (item === 5) {
                rows[1] = 9;
                continue;
            }
            if (item === 9)
                break;
        }
        finally {
            observe(69);
            await (item === 9 ? Promise.reject(77) : Promise.resolve(21));
            observe(73);
        }
    }
    finally {
        observe(70);
        await (item === 0 ? Promise.reject(99) : Promise.resolve(22));
        observe(71);
    }
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map