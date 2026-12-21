import cfg from './settings.json' with { type: 'json' };
export default function work() { return 7; }
export { work as 'run-now' };
observe(cfg.count);
observe(work());
await pause(1);
work = () => 11;
observe(work());
