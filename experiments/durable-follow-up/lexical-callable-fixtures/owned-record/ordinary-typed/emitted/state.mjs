export function total(a, b) {
    return a < b ? a + b + total.base : a;
}
(function (total) {
    total.base = 7;
})(total || (total = {}));
//# sourceMappingURL=state.mjs.map