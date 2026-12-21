import * as bridge from './barrel.mjs'
import './right.mjs'
observe(bridge['source-view'].sequence)
export const latest = bridge['source-view'].sequence
