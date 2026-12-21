declare function observe(value: number | string): void;
export enum Tier { Base = 7, Ready }
export let live: number = 3;
observe(live);
live = 9;
