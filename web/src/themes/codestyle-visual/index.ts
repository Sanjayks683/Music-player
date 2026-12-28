/** Codestyle Visual: Codestyle with an icon in front of every word that has one, set inline like a glyph. */
import type { ThemeModule } from '../../core/types';
import { Code } from '../codestyle/code';
export default { create: (h, e) => new Code(h, e, true) } satisfies ThemeModule;
