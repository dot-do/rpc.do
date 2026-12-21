import { value } from './left.mjs'
observe(1)
await Promise.resolve(2).then(x => Promise.resolve(x + 2)).then(x => x + 3)
observe(value)
observe(11)
