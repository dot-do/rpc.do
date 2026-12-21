import { first, second } from './maker.mjs'
import { alias } from './bridge.mjs'
observe(first())
observe(second())
observe(alias())
export const answer = second()
