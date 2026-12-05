/** 包入口：默认导出 `WorldDefinition`，加载器按 `cortico.kind === 'world'` 认它。 */
import { FREE_SEARCH } from './definition.ts';

export default FREE_SEARCH;
export { FREE_SEARCH };
export type { FreeSearchConfigSection } from './config.ts';
