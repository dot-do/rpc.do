import * as bridge from './barrel-override.mjs'
import './side.mjs'
observe(bridge['source-view'].sequence)
export const latest = bridge['source-view'].sequence
