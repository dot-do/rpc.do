import first from './a.mjs'
import second from './b.mjs'
import * as same from './a.mjs'
observe(first())
observe(second())
observe(same.default())
export const answer = second()
