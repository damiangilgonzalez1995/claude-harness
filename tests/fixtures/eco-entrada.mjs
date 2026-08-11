import { readHookInput, injectContext } from '../../hooks/lib/io.mjs';

injectContext(JSON.stringify(readHookInput()));
