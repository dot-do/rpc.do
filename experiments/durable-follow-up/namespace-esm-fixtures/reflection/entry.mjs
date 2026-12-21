import * as ns from './barrel.mjs';
observe(Object.keys(ns).join(','));
observe(ns.alpha);
try { ns.alpha = 9; } catch (err) { observe(err instanceof TypeError); }
try { ns.missing = 9; } catch (err) { observe(err instanceof TypeError); }
observe(ns.alpha);
observe(Object.keys(ns).join(','));
