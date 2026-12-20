import snapshot, * as ns from './barrel.js'; import { ready } from './sibling.js'; observe(snapshot); observe(ns.live); observe(ready);
