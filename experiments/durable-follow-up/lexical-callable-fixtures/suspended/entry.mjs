import * as bridge from './barrel.mjs'
import './side.mjs'
observe(bridge['source-view'].sequence)
observe(bridge['source-view'].work())
observe(bridge['source-view'].peer())
export const latest = bridge['source-view'].sequence
