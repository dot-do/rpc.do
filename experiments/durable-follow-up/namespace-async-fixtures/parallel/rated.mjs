let rating = 4;
export { rating as 'é', rating as '\uE000' };
observe(rating); await pause(1); rating = 6;
observe(rating);
