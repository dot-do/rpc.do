function gain(a, b) { return a < b ? (a + b) + gain.offset : a; }
function other(a, b) { return a < b ? (a + b) + other.offset : a; }
const alias = gain;
observe(gain(3, 1));
(g => { g.offset = 7; })(gain);
(g => { g.offset = 11; })(other);
observe(alias(1, 3));
observe(other(1, 3));
(g => { g.offset = 13; })(alias);
export const latest = gain(2, 3);
