const trace=[];
class Point {
  constructor(initial) { this.raw=initial; }
  add(a,b) { return this.raw+a+b; }
}
function pair(a=4,b=a+3) { return a+a+b+arguments.length; }
const point=new Point(7), sparse=[,8], copy=[...sparse];
trace.push(point.add(1,2));
const copied=pair(...copy), latest=pair(point.raw,...[]), withHole=pair(point.raw,...[,]);
trace.push(latest);
console.log(JSON.stringify({trace,ports:{copied,latest,withHole},copyHasFirst:Object.hasOwn(copy,0)}));
