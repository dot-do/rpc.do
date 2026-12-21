function pair(a,b) { return a + a + b; }
const a = [,5];
const alias = a;
const first = [...alias];
observe(first[0]);
observe(Reflect.ownKeys(first)[0] === '0');
observe(Reflect.ownKeys(a)[0] === '1');
alias[0] = 9;
observe(pair(...alias));
observe(first[0]);
Object.defineProperty(a,'length',{value:1});
observe(pair(3,...a));
export const latest = pair(...a,4);
