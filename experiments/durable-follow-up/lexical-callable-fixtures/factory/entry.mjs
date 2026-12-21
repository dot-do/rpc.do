import { first, second, third } from './maker.mjs'
import { alias } from './bridge.mjs'
import * as stack from './maker.mjs'
import * as again from './maker.mjs'
observe(stack === again)
observe(first === alias)
observe(first === third)
observe(first())
observe(second())
observe(alias())
export const answer = third()
