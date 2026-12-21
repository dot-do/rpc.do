import * as left from './left.mjs'
import * as right from './right.mjs'
observe(left.sequence)
observe(right.sequence)
export const latest = right.sequence
