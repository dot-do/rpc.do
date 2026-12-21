import { val } from './root.js'; import { side } from './sibling.js'; import { stage } from './branch.js'; export { val as latest } from './tail.js'; observe(val); observe(side); observe(stage);
