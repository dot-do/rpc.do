import './consumer.mjs';
observe(3);
observe(choose());
export default function choose() { return 7; }
export { choose as also };
observe(4);
