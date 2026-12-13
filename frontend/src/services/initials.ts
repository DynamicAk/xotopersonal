const TITLE = /^(dr|mr|mrs|ms|mx|prof)\.?$/i;

/** Up to two letters for a face we have no photo of; a title is not part of the name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const named = words.length > 1 && TITLE.test(words[0]) ? words.slice(1) : words;
  const ends = named.length > 1 ? [named[0], named[named.length - 1]] : named;
  return ends.map((word) => Array.from(word)[0].toUpperCase()).join("");
}
