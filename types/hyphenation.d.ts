declare module "hypher" {
  export default class Hypher {
    constructor(patterns: unknown);
    hyphenate(word: string): string[];
    hyphenateText(text: string): string;
  }
}
declare module "hyphenation.de" {
  const patterns: unknown;
  export default patterns;
}
