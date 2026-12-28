import type { Env, Frame, RimInstance } from '../core/types';
/** STUB: replaced by the real edge light. */
export function createRim(host: HTMLElement, env: Env): RimInstance { return { restyle() {}, frame(_f: Frame) {}, destroy() { host.textContent = ''; } }; }
