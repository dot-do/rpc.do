const trace=[];
class Point {
  constructor(initial) { this.raw = initial; }
  add(a,b) { return this.raw+a+b; }
}
const left=new Point(7),right=new Point(11);
trace.push(left.add(1,2),right.add(1,2),right.add(2,3));
function pair(a=4,b=a+3) {return a+a+b+arguments.length;}
console.log(JSON.stringify({trace,ports:{explicitResult:pair(...[undefined,8]),sparseResult:pair(...[,8]),
  missingResult:pair(...[]),latest:pair(...[0,0])}}));
