import { rack } from './state.mjs'
observe(rack[2])
observe(rack.row)
export const latest = rack.row
