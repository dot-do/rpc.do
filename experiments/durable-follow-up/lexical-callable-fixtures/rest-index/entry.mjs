import './side.mjs'
const read = (n, ...rest) => { observe(n); return rest[0] === undefined }
const own = (n, ...rest) => { observe(n); return 0 in rest }
const missing = (n) => read(n + 1) ? true : false
const supplied = (n) => read(n + 2, void 0) ? true : false
const numeric = (n) => read(n + 3, 0) ? true : false
const absent = (n) => own(n + 4) ? true : false
const present = (n) => own(n + 5, void 0) ? true : false
observe(missing(1))
observe(supplied(1))
observe(numeric(1))
observe(absent(1))
export const latest = present(1)
