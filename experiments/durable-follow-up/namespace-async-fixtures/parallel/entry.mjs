import { price } from './left.mjs';
import { rating } from './right.mjs';
import './side.mjs';
export { price as 'latest-price' } from './left.mjs';
observe(price);
observe(rating);
