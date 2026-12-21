const table = {}
table.Base = 7
table[7] = 'Base'
table.Ready = 8
table[8] = 'Ready'
let live = 3
const observed = [live]
live = 9
observed.push(table.Ready, table[8], live)
console.log(JSON.stringify({ observed, latest: table.Ready }))
