/** Runs before the first paint. The week starts level, and falls when the page is ready. */
export const LEVEL_SCRIPT = `if(!matchMedia('(prefers-reduced-motion:reduce)').matches){document.documentElement.classList.add('pre');setTimeout(function(){document.documentElement.classList.remove('pre')},3000)}`;
