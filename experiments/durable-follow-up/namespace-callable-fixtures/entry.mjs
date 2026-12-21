import * as direct from './owner.mjs';
import * as outer from './barrel.mjs';
import * as mirror from './mirror.mjs';
observe(outer['view-of-owner'] === direct);
observe(direct === mirror);
observe(outer['view-of-owner']['run-now']());
observe(mirror['run-now']());
