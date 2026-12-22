// elkjs/lib/elk-api.js is UMD (it sets window.ELK): the lab page maps the bare import here, the way the product bundle resolves it.
import '../../node_modules/elkjs/lib/elk-api.js';
export default globalThis.ELK;
