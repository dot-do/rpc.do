observe(run(4));
const alias = run;
function run(n) { return n; }
(function (writer) { writer.level = 7; })(alias);
observe(run.level);
observe(alias(9));
(function (writer) { writer.level = 11; })(run);
observe(alias.level);
export const latest = alias(12);
