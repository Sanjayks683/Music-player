/** Codestyle: the lyric typed out as code, under a blinking red cursor. */
import type { ThemeModule } from '../../core/types';
import { Code } from './code';
export default { create: (h, e) => new Code(h, e, false) } satisfies ThemeModule;
