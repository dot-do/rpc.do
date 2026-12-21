export const rack = {};
((stock) => {
  stock["row"] = 2
  stock[2] = "spare"
  observe(stock.row)
  stock.row = 7
})(rack)
