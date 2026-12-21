import { val } from './root.js'; import { side } from './sibling.js'; export { val as latest } from './tail.js'; observe(val); observe(side);
