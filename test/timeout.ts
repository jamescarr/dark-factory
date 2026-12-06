import { setDefaultTimeout } from 'bun:test';

/** Engine tests play whole runs; CI is slower than a laptop, so the default limit is 30 s, not bun's 5 s. A test may still set its own. */
setDefaultTimeout(30000);
