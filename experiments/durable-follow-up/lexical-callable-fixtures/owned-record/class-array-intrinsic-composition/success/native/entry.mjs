import { ready } from './state.mjs';
observe(ready);
class Point {
  constructor(value){this.raw=value;}
  add(a,b){return this.raw+a+b;}
}
const p=new Point(7);
function pair(a=4,b=a+3){return a+a+b+arguments.length;}
observe(p.add(1,2));
export const copied=pair(...[...[,8]]);
export const latest=pair(p.raw,...[]);
export const withHole=pair(p.raw,...[,]);
observe(latest);
