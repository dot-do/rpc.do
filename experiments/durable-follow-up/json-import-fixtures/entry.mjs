import first, * as one from './data.json' with { type: 'json' };
import second, * as two from './data.json' with { type: 'json' };
import other, * as three from './other.json' with { type: 'json' };
observe(first.count);
observe(first === second);
observe(one === two);
observe(first === one.default);
observe(one === three);
observe(first === other);
