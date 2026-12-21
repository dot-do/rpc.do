let count = 1;
export { count as 'live-value' };
observe(count);
await pause(1);
count = 8;
observe(count);
