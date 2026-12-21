import './early.mjs';
export default function work() { return 7; }
export { work as 'run-now' };
observe(work());
work = () => 11;
observe(work());
