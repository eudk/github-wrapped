// Language colours as GitHub shows them (from github-linguist). The REST API
// does not return colours, so the common ones are kept here.
const COLORS = {
  Assembly: '#6E4C13',
  Astro: '#ff5a03',
  Batchfile: '#C1F12E',
  C: '#555555',
  'C#': '#178600',
  'C++': '#f34b7d',
  CMake: '#DA3434',
  CSS: '#663399',
  Clojure: '#db5855',
  CoffeeScript: '#244776',
  Dart: '#00B4AB',
  Dockerfile: '#384d54',
  Elixir: '#6e4a7e',
  Elm: '#60B5CC',
  Erlang: '#B83998',
  'F#': '#b845fc',
  Fortran: '#4d41b1',
  GDScript: '#355570',
  Go: '#00ADD8',
  Groovy: '#4298b8',
  HCL: '#844FBA',
  HTML: '#e34c26',
  Haskell: '#5e5086',
  Java: '#b07219',
  JavaScript: '#f1e05a',
  Julia: '#a270ba',
  'Jupyter Notebook': '#DA5B0B',
  Kotlin: '#A97BFF',
  Lua: '#000080',
  MATLAB: '#e16737',
  Makefile: '#427819',
  Nix: '#7e7eff',
  'Objective-C': '#438eff',
  PHP: '#4F5D95',
  Perl: '#0298c3',
  PowerShell: '#012456',
  Python: '#3572A5',
  R: '#198CE7',
  Ruby: '#701516',
  Rust: '#dea584',
  SCSS: '#c6538c',
  Scala: '#c22d40',
  Shell: '#89e051',
  Solidity: '#AA6746',
  Svelte: '#ff3e00',
  Swift: '#F05138',
  TeX: '#3D6117',
  TypeScript: '#3178c6',
  'Vim Script': '#199f4b',
  Vue: '#41b883',
  Zig: '#ec915c',
};

const FALLBACKS = ['#6d4dff', '#ff4f9b', '#ff7b31', '#0fa3b1', '#3a7d44', '#b5179e', '#8d6e63'];

/**
 * Colour for a language: the one from the table, or for a language that is
 * not in it a stable pick from a small palette, so the same language always
 * gets the same colour.
 * @param {string} name
 * @returns {string}
 */
export function languageColor(name) {
  if (COLORS[name]) return COLORS[name];
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return FALLBACKS[hash % FALLBACKS.length];
}
