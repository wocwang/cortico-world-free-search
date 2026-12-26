import { describeTools, type WorldDefinition } from 'cortico/world.ts';
import { FREE_SEARCH_DEFAULTS, FREE_SEARCH_ID, FREE_SEARCH_LABEL, type FreeSearchConfigSection } from './config.ts';
import { FREE_SEARCH_TOOL_DECLS, FreeSearchWorld } from './world.ts';

export const FREE_SEARCH: WorldDefinition<FreeSearchConfigSection> = {
  id: FREE_SEARCH_ID,
  label: FREE_SEARCH_LABEL,
  defaults: () => ({
    ...FREE_SEARCH_DEFAULTS,
    engines: { ...FREE_SEARCH_DEFAULTS.engines },
  }),
  create: (ctx) => new FreeSearchWorld({ cfg: ctx.cfg, timezone: ctx.timezone }),
  describe: {
    tools: describeTools(FREE_SEARCH_TOOL_DECLS, {
      free_search: {
        zh: '用多个免 key 搜索引擎搜索网页，也适合查网络梗、流行语、缩写与百科；返回标题、网址和摘要。',
        en: 'Searches the web through multiple keyless engines, including memes, slang and encyclopedic topics; returns titles, URLs and snippets.',
      },
    }),
    events: [
      {
        type: `${FREE_SEARCH_ID}.started`,
        description: { zh: '免费搜索世界已挂载。', en: 'The free-search World was mounted.' },
      },
    ],
  },
};
