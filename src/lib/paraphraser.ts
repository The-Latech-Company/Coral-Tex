export type ParaphraseMode = "academic" | "concise" | "formal" | "standard";

export interface ParaphraseResult {
  output: string;
  originalWords: number;
  paraphrasedWords: number;
  changesCount: number;
  protectedCount: number;
  lexiconCount: number;
}

interface Rule {
  pattern: RegExp;
  replacements: string[];
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has", "had",
  "were", "was", "are", "been", "being", "they", "them", "their", "there",
  "what", "when", "where", "which", "while", "whose", "whom", "will", "would",
  "could", "should", "shall", "might", "must", "about", "above", "after",
  "again", "against", "among", "around", "because", "before", "below",
  "between", "both", "during", "each", "either", "every", "first", "found",
  "further", "great", "here", "herself", "himself", "into", "itself", "just",
  "large", "last", "later", "less", "like", "many", "more", "most", "much",
  "myself", "neither", "never", "next", "none", "only", "other", "others",
  "ours", "ourselves", "over", "same", "second", "several", "should", "since",
  "some", "still", "such", "than", "then", "these", "thing", "things", "those",
  "though", "through", "thus", "under", "until", "upon", "very", "well",
  "within", "without", "your", "yours", "yourself",
]);

const CONTRACTIONS: [RegExp, string][] = [
  [/\bcan't\b/gi, "cannot"],
  [/\bwon't\b/gi, "will not"],
  [/\bdon't\b/gi, "do not"],
  [/\bdoesn't\b/gi, "does not"],
  [/\bdidn't\b/gi, "did not"],
  [/\bisn't\b/gi, "is not"],
  [/\baren't\b/gi, "are not"],
  [/\bwasn't\b/gi, "was not"],
  [/\bweren't\b/gi, "were not"],
  [/\bhasn't\b/gi, "has not"],
  [/\bhaven't\b/gi, "have not"],
  [/\bhadn't\b/gi, "had not"],
  [/\bwouldn't\b/gi, "would not"],
  [/\bcouldn't\b/gi, "could not"],
  [/\bshouldn't\b/gi, "should not"],
  [/\bit's\b/gi, "it is"],
  [/\bthat's\b/gi, "that is"],
  [/\bthere's\b/gi, "there is"],
  [/\bthey're\b/gi, "they are"],
  [/\bwe're\b/gi, "we are"],
  [/\bwe've\b/gi, "we have"],
];

// Negation + antonym inversions for cleaner, natural paraphrasing
const ANTONYM_FLIP_RULES: Rule[] = [
  { pattern: /\bnot effective\b/gi, replacements: ["ineffective", "unproductive"] },
  { pattern: /\bnot efficient\b/gi, replacements: ["inefficient"] },
  { pattern: /\bnot sufficient\b/gi, replacements: ["insufficient", "inadequate"] },
  { pattern: /\bnot adequate\b/gi, replacements: ["inadequate", "insufficient"] },
  { pattern: /\bnot consistent\b/gi, replacements: ["inconsistent", "variable"] },
  { pattern: /\bnot accurate\b/gi, replacements: ["inaccurate", "imprecise"] },
  { pattern: /\bnot clear\b/gi, replacements: ["unclear", "ambiguous"] },
  { pattern: /\bnot safe\b/gi, replacements: ["unsafe", "hazardous"] },
  { pattern: /\bnot reliable\b/gi, replacements: ["unreliable", "inconsistent"] },
  { pattern: /\bnot complete\b/gi, replacements: ["incomplete", "partial"] },
  { pattern: /\bnot possible\b/gi, replacements: ["impossible", "unfeasible"] },
  { pattern: /\bnot common\b/gi, replacements: ["uncommon", "rare"] },
  { pattern: /\bnot formal\b/gi, replacements: ["informal"] },
  { pattern: /\bnot significant\b/gi, replacements: ["insignificant", "negligible"] },
  { pattern: /\bnot necessary\b/gi, replacements: ["unnecessary", "optional"] },
  { pattern: /\bnot required\b/gi, replacements: ["optional", "unnecessary"] },
  { pattern: /\bnot easy\b/gi, replacements: ["difficult", "challenging"] },
  { pattern: /\bnot fast\b/gi, replacements: ["slow", "gradual"] },
  { pattern: /\bnot large\b/gi, replacements: ["modest", "small"] },
  { pattern: /\bdid not succeed\b/gi, replacements: ["failed"] },
  { pattern: /\bfailed to include\b/gi, replacements: ["omitted", "excluded"] },
];

const CONCISE_RULES: Rule[] = [
  { pattern: /\bit is important to note that\s+/gi, replacements: ["notably, ", ""] },
  { pattern: /\bit should be noted that\s+/gi, replacements: ["notably, ", ""] },
  { pattern: /\bit is worth mentioning that\s+/gi, replacements: ["notably, ", ""] },
  { pattern: /\bdue to the fact that\b/gi, replacements: ["because", "since"] },
  { pattern: /\bowing to the fact that\b/gi, replacements: ["because", "since"] },
  { pattern: /\bin spite of the fact that\b/gi, replacements: ["although", "even though"] },
  { pattern: /\bdespite the fact that\b/gi, replacements: ["although", "even though"] },
  { pattern: /\bin order to\b/gi, replacements: ["to"] },
  { pattern: /\bfor the purpose of\b/gi, replacements: ["for", "to"] },
  { pattern: /\bat this point in time\b/gi, replacements: ["currently", "now"] },
  { pattern: /\bat the present time\b/gi, replacements: ["currently", "presently"] },
  { pattern: /\bin the event that\b/gi, replacements: ["if", "when"] },
  { pattern: /\bprior to\b/gi, replacements: ["before"] },
  { pattern: /\bsubsequent to\b/gi, replacements: ["after"] },
  { pattern: /\ba large number of\b/gi, replacements: ["many", "numerous"] },
  { pattern: /\ba majority of\b/gi, replacements: ["most"] },
  { pattern: /\bhas the ability to\b/gi, replacements: ["can"] },
  { pattern: /\bis able to\b/gi, replacements: ["can"] },
  { pattern: /\bmake a decision\b/gi, replacements: ["decide"] },
  { pattern: /\btake into consideration\b/gi, replacements: ["consider"] },
  { pattern: /\bwith regard to\b/gi, replacements: ["regarding", "concerning"] },
  { pattern: /\bwith respect to\b/gi, replacements: ["regarding", "about"] },
  { pattern: /\bin relation to\b/gi, replacements: ["regarding", "about"] },
  { pattern: /\bon a daily basis\b/gi, replacements: ["daily"] },
  { pattern: /\bon a regular basis\b/gi, replacements: ["regularly"] },
  { pattern: /\bin the near future\b/gi, replacements: ["soon"] },
  { pattern: /\buntil such time as\b/gi, replacements: ["until"] },
  { pattern: /\bby means of\b/gi, replacements: ["via", "using"] },
  { pattern: /\bas a result of\b/gi, replacements: ["because of", "from"] },
  { pattern: /\b(basically|actually|really|literally)\s+/gi, replacements: [""] },
  { pattern: /\bvery\s+(significant|important|large|small|effective|useful|clear|high|low)\b/gi, replacements: ["highly $1", "markedly $1"] },
  { pattern: /\bproperly staffed\b/gi, replacements: ["well-staffed", "qualified"] },
  { pattern: /\bundertake\b/gi, replacements: ["perform", "run"] },
  { pattern: /\barrangements\b/gi, replacements: ["plans", "measures"] },
];

const ACADEMIC_RULES: Rule[] = [
  { pattern: /\ba lot of\b/gi, replacements: ["numerous", "a substantial number of", "extensive"] },
  { pattern: /\blots of\b/gi, replacements: ["numerous", "abundant"] },
  { pattern: /\bkind of\b/gi, replacements: ["somewhat", "partially"] },
  { pattern: /\bsort of\b/gi, replacements: ["somewhat", "relatively"] },
  { pattern: /\bfind out\b/gi, replacements: ["determine", "ascertain", "identify"] },
  { pattern: /\blook at\b/gi, replacements: ["examine", "investigate", "analyze"] },
  { pattern: /\blook into\b/gi, replacements: ["investigate", "explore", "scrutinize"] },
  { pattern: /\bcome up with\b/gi, replacements: ["devise", "formulate", "propose"] },
  { pattern: /\bput together\b/gi, replacements: ["assemble", "compile", "construct"] },
  { pattern: /\bpoint out\b/gi, replacements: ["indicate", "highlight", "note"] },
  { pattern: /\bset up\b/gi, replacements: ["establish", "configure", "design"] },
  { pattern: /\bcarry out\b/gi, replacements: ["conduct", "execute", "perform"] },
  { pattern: /\bundertake\b/gi, replacements: ["conduct", "execute", "perform"] },
  { pattern: /\bundertaken\b/gi, replacements: ["conducted", "executed", "performed"] },
  { pattern: /\bundertaking\b/gi, replacements: ["conducting", "executing", "performing"] },
  { pattern: /\bproperly\b/gi, replacements: ["appropriately", "adequately", "suitably"] },
  { pattern: /\bstaffed\b/gi, replacements: ["resourced", "crewed", "equipped"] },
  { pattern: /\bteam\b/gi, replacements: ["unit", "crew", "personnel"] },
  { pattern: /\bsupervision\b/gi, replacements: ["oversight", "monitoring", "superintendence"] },
  { pattern: /\barrangements\b/gi, replacements: ["provisions", "protocols", "measures"] },
  { pattern: /\bwork\b/gi, replacements: ["operations", "tasks", "activities"] },
  { pattern: /\bshow\b/gi, replacements: ["demonstrate", "illustrate", "reveal"] },
  { pattern: /\bshows\b/gi, replacements: ["demonstrates", "illustrates", "indicates"] },
  { pattern: /\bshowed\b/gi, replacements: ["demonstrated", "illustrated", "revealed"] },
  { pattern: /\bshown\b/gi, replacements: ["demonstrated", "established", "evidenced"] },
  { pattern: /\buse\b/gi, replacements: ["utilize", "employ", "apply"] },
  { pattern: /\buses\b/gi, replacements: ["utilizes", "employs", "applies"] },
  { pattern: /\bused\b/gi, replacements: ["utilized", "employed", "applied"] },
  { pattern: /\busing\b/gi, replacements: ["utilizing", "employing", "applying"] },
  { pattern: /\bget\b/gi, replacements: ["obtain", "acquire", "attain"] },
  { pattern: /\bgets\b/gi, replacements: ["obtains", "acquires", "attains"] },
  { pattern: /\bgot\b/gi, replacements: ["obtained", "acquired", "attained"] },
  { pattern: /\bmake\b/gi, replacements: ["produce", "generate", "construct"] },
  { pattern: /\bmakes\b/gi, replacements: ["produces", "generates", "renders"] },
  { pattern: /\bmade\b/gi, replacements: ["produced", "generated", "constructed"] },
  { pattern: /\bhelp\b/gi, replacements: ["facilitate", "assist", "support"] },
  { pattern: /\bhelps\b/gi, replacements: ["facilitates", "assists", "enables"] },
  { pattern: /\bneed\b/gi, replacements: ["require", "necessitate"] },
  { pattern: /\bneeds\b/gi, replacements: ["requires", "necessitates"] },
  { pattern: /\bneeded\b/gi, replacements: ["required", "necessitated"] },
  { pattern: /\bbig\b/gi, replacements: ["substantial", "considerable", "marked"] },
  { pattern: /\bsmall\b/gi, replacements: ["minimal", "modest", "negligible"] },
  { pattern: /\bgood\b/gi, replacements: ["favorable", "effective", "robust"] },
  { pattern: /\bbad\b/gi, replacements: ["adverse", "suboptimal", "detrimental"] },
  { pattern: /\bimportant\b/gi, replacements: ["pivotal", "critical", "essential"] },
  { pattern: /\bchange\b/gi, replacements: ["modify", "alter", "adjust"] },
  { pattern: /\bchanges\b/gi, replacements: ["modifications", "alterations", "variations"] },
  { pattern: /\babout\b/gi, replacements: ["approximately", "roughly"] },
  { pattern: /\benough\b/gi, replacements: ["sufficient", "adequate"] },
  { pattern: /\btry\b/gi, replacements: ["attempt", "endeavor"] },
  { pattern: /\btried\b/gi, replacements: ["attempted", "endeavored"] },
  { pattern: /\bkeep\b/gi, replacements: ["maintain", "retain", "preserve"] },
  { pattern: /\bkeeps\b/gi, replacements: ["maintains", "retains", "preserves"] },
  { pattern: /\bstart\b/gi, replacements: ["initiate", "commence"] },
  { pattern: /\bstarts\b/gi, replacements: ["initiates", "commences"] },
  { pattern: /\bstarted\b/gi, replacements: ["initiated", "commenced"] },
  { pattern: /\bend\b/gi, replacements: ["conclude", "terminate"] },
  { pattern: /\bbetter\b/gi, replacements: ["superior", "enhanced", "improved"] },
  { pattern: /\bworse\b/gi, replacements: ["inferior", "degraded"] },
  { pattern: /\bso,\b/gi, replacements: ["consequently,", "therefore,", "accordingly,"] },
  { pattern: /\bbut\b/gi, replacements: ["however", "yet", "nevertheless"] },
  { pattern: /\balso,\b/gi, replacements: ["furthermore,", "moreover,", "additionally,"] },
  { pattern: /\bfor example\b/gi, replacements: ["for instance", "as an illustration"] },
  { pattern: /\bensure\b/gi, replacements: ["verify", "guarantee", "safeguard"] },
  { pattern: /\bprovide\b/gi, replacements: ["supply", "furnish", "deliver"] },
  { pattern: /\ballow\b/gi, replacements: ["enable", "permit"] },
  { pattern: /\bcheck\b/gi, replacements: ["verify", "inspect", "evaluate"] },
  { pattern: /\bbuild\b/gi, replacements: ["construct", "develop", "fabricate"] },
];

const FORMAL_RULES: Rule[] = [
  { pattern: /\bwe think\b/gi, replacements: ["it is posited that", "this work suggests", "we contend"] },
  { pattern: /\bwe believe\b/gi, replacements: ["it is hypothesized that", "this study maintains"] },
  { pattern: /\byou can see\b/gi, replacements: ["it can be observed", "one can observe"] },
  { pattern: /\bwe can see\b/gi, replacements: ["it is evident", "it can be observed"] },
  { pattern: /\bfirst,\b/gi, replacements: ["initially,", "at the outset,"] },
  { pattern: /\bsecond,\b/gi, replacements: ["subsequently,", "secondly,"] },
  { pattern: /\bnext,\b/gi, replacements: ["subsequently,", "thereafter,"] },
  { pattern: /\bin the end,\b/gi, replacements: ["ultimately,", "in conclusion,"] },
  { pattern: /\bbecause of this,\b/gi, replacements: ["consequently,", "as a consequence,"] },
  { pattern: /\bon the other hand,\b/gi, replacements: ["conversely,", "in contrast,"] },
  { pattern: /\bin summary,\b/gi, replacements: ["to summarize,", "taken together,"] },
  { pattern: /\bmaybe\b/gi, replacements: ["perhaps", "potentially"] },
  { pattern: /\bprobably\b/gi, replacements: ["likely", "presumably"] },
  { pattern: /\bnearly\b/gi, replacements: ["approximately", "virtually"] },
  { pattern: /\bmostly\b/gi, replacements: ["primarily", "predominantly"] },
  { pattern: /\busually\b/gi, replacements: ["typically", "ordinarily"] },
  { pattern: /\balways\b/gi, replacements: ["invariably", "consistently"] },
  { pattern: /\bnever\b/gi, replacements: ["at no point", "seldom if ever"] },
  ...ACADEMIC_RULES,
];

const STANDARD_SYNONYM_GROUPS: Record<string, string[]> = {
  undertake: ["conduct", "perform", "carry out", "execute"],
  undertaken: ["conducted", "performed", "executed"],
  work: ["operations", "tasks", "activities"],
  properly: ["appropriately", "correctly", "adequately", "suitably"],
  staffed: ["resourced", "crewed", "equipped"],
  team: ["crew", "group", "unit", "personnel"],
  supervision: ["oversight", "monitoring", "direction"],
  arrangements: ["provisions", "measures", "plans", "protocols"],
  standby: ["backup", "reserve"],
  rescue: ["emergency", "recovery"],
  however: ["nevertheless", "nonetheless", "yet"],
  therefore: ["consequently", "hence", "accordingly"],
  furthermore: ["moreover", "in addition", "additionally"],
  moreover: ["furthermore", "additionally", "besides"],
  additionally: ["furthermore", "moreover", "in addition"],
  demonstrate: ["illustrate", "show", "indicate"],
  demonstrates: ["illustrates", "shows", "indicates"],
  utilize: ["employ", "apply", "use"],
  utilizes: ["employs", "applies", "uses"],
  utilized: ["employed", "applied", "used"],
  significant: ["notable", "substantial", "marked"],
  substantially: ["markedly", "considerably", "significantly"],
  examine: ["analyze", "investigate", "evaluate"],
  examines: ["analyzes", "investigates", "evaluates"],
  provide: ["offer", "supply", "furnish"],
  provides: ["offers", "supplies", "yields"],
  obtain: ["acquire", "achieve", "derive"],
  obtained: ["acquired", "achieved", "derived"],
  effective: ["efficacious", "capable", "productive"],
  efficient: ["streamlined", "productive", "economical"],
  method: ["approach", "technique", "methodology"],
  methods: ["approaches", "techniques", "methodologies"],
  result: ["outcome", "finding"],
  results: ["outcomes", "findings", "observations"],
  issue: ["challenge", "concern", "limitation"],
  issues: ["challenges", "concerns", "limitations"],
  improve: ["enhance", "strengthen", "optimize"],
  improves: ["enhances", "strengthens", "optimizes"],
  improved: ["enhanced", "strengthened", "refined"],
  ensure: ["guarantee", "verify", "confirm"],
  ensures: ["guarantees", "verifies", "confirms"],
  conduct: ["perform", "carry out", "execute"],
  perform: ["conduct", "execute", "carry out"],
  maintain: ["preserve", "uphold", "sustain"],
  support: ["assist", "facilitate", "reinforce"],
  require: ["necessitate", "demand"],
  requires: ["necessitates", "demands"],
  appropriate: ["suitable", "fitting", "proper"],
  adequate: ["sufficient", "satisfactory"],
  sufficient: ["adequate", "ample"],
  reliable: ["dependable", "consistent", "trustworthy"],
  various: ["diverse", "multiple", "numerous"],
  several: ["multiple", "various", "numerous"],
  different: ["distinct", "varied", "diverse"],
  similar: ["comparable", "analogous"],
  primary: ["main", "principal", "chief"],
  essential: ["vital", "indispensable", "crucial"],
  necessary: ["essential", "required", "vital"],
  specific: ["particular", "defined", "explicit"],
  overall: ["general", "comprehensive", "total"],
  complete: ["full", "entire", "comprehensive"],
  clearly: ["evidently", "distinctly", "explicitly"],
  quickly: ["rapidly", "promptly", "swiftly"],
  directly: ["immediately", "explicitly"],
  generally: ["typically", "broadly", "ordinarily"],
  currently: ["presently", "at present"],
  previously: ["earlier", "formerly"],
  develop: ["create", "formulate", "design"],
  create: ["generate", "produce", "build"],
  reduce: ["decrease", "lower", "minimize"],
  increase: ["raise", "elevate", "expand"],
  describe: ["outline", "detail", "depict"],
  explain: ["clarify", "elucidate", "account for"],
  suggest: ["indicate", "propose", "imply"],
  propose: ["suggest", "present", "put forward"],
};

const STANDARD_RULES: Rule[] = Object.entries(STANDARD_SYNONYM_GROUPS).map(([word, replacements]) => ({
  pattern: new RegExp(`\\b${word}\\b`, "gi"),
  replacements,
}));

/**
 * Match source capitalization pattern onto replacement text.
 */
function matchCase(source: string, replacement: string): string {
  if (!replacement) return replacement;
  if (source === source.toUpperCase() && source.length > 1 && /[A-Z]/.test(source)) {
    return replacement.toUpperCase();
  }
  if (/^[A-Z]/.test(source)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Fix indefinite article agreement ("a" <-> "an") caused by word substitutions.
 */
function fixIndefiniteArticles(text: string): string {
  return text
    .replace(/\b(a)\s+([aeiou][a-z]{2,})/gi, (m, art, nextWord) => {
      if (/^(?:uni|use|usu|eur|one|once)/i.test(nextWord)) return m;
      const fixedArt = art === "A" ? "An" : "an";
      return `${fixedArt} ${nextWord}`;
    })
    .replace(/\b(an)\s+([bcdfghjklmnpqrstvwxyz][a-z]{1,})/gi, (m, art, nextWord) => {
      if (/^(?:hour|honest|honor|heir)/i.test(nextWord)) return m;
      const fixedArt = art === "An" ? "A" : "a";
      return `${fixedArt} ${nextWord}`;
    });
}

/**
 * Protect LaTeX syntax (comments, math, citations, labels, references, commands)
 * so rule-based paraphrasing only touches natural-language prose.
 */
function protectLatex(input: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const stash = (match: string) => {
    const id = `__CORAL_LTX_${tokens.length}__`;
    tokens.push(match);
    return id;
  };

  let text = input;

  // 1. Protect LaTeX comments (% to end of line, excluding escaped \%)
  text = text.replace(/(^|[^\\])(%[^\n]*)/g, (_m, prefix, comment) => `${prefix}${stash(comment)}`);

  // 2. Protect display & inline math environments
  text = text.replace(/\$\$[\s\S]*?\$\$/g, stash);
  text = text.replace(/\\\[[\s\S]*?\\\]/g, stash);
  text = text.replace(/\\\([\s\S]*?\\\)/g, stash);
  text = text.replace(/(^|[^\\])(\$[^$\n]+?\$)/g, (_m, prefix, math) => `${prefix}${stash(math)}`);

  // 3. Protect non-prose / reference commands with their brace arguments
  text = text.replace(
    /\\(?:cite[a-z*]*|parencite|textcite|autocite|ref|eqref|pageref|autoref|cref|Cref|label|input|include|includegraphics|url|bibliography|bibliographystyle|addbibresource|usepackage|documentclass|setlength|newcommand|renewcommand)(?:\[[^\]]*\])?(?:\{[^{}]*\})+/g,
    stash
  );

  // 4. Protect \begin{...} and \end{...} tags (plus optional [args])
  text = text.replace(/\\(?:begin|end)\{[^}]+\}(?:\[[^\]]*\])?/g, stash);

  // 5. Protect remaining macro names (\textbf, \emph, \section, etc.) while keeping prose inside {...} editable
  text = text.replace(/\\[a-zA-Z@*]+/g, stash);

  return { masked: text, tokens };
}

function restoreLatex(masked: string, tokens: string[]): string {
  return masked.replace(/__CORAL_LTX_(\d+)__/g, (_m, idxStr) => {
    const idx = Number(idxStr);
    return tokens[idx] ?? "";
  });
}

function countWords(text: string): number {
  const cleaned = text.replace(/__CORAL_LTX_\d+__/g, " ").trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Extract unique content words from LaTeX-masked prose for Rust WordNet thesaurus lookup.
 */
export function extractContentWordsForThesaurus(input: string): string[] {
  if (!input.trim()) return [];
  const { masked } = protectLatex(input);
  const cleaned = masked.replace(/__CORAL_LTX_\d+__/g, " ");
  const matches = cleaned.match(/\b[a-zA-Z]{4,}\b/g) || [];
  const unique = new Set<string>();
  for (const w of matches) {
    const lower = w.toLowerCase();
    if (!STOPWORDS.has(lower)) {
      unique.add(lower);
    }
    if (unique.size >= 100) break;
  }
  return Array.from(unique);
}

/**
 * Filter WordNet synonym candidates by simple morphological cues to preserve grammar/POS.
 */
function pickMorphologySafeSynonym(
  source: string,
  candidates: string[],
  mode: ParaphraseMode,
  seed: number
): string | null {
  const lower = source.toLowerCase();
  const singleWords = candidates.filter((c) => !c.includes(" ") && c !== lower && c.length >= 3);
  if (singleWords.length === 0) return null;

  let filtered: string[];
  if (lower.endsWith("ly")) {
    filtered = singleWords.filter((c) => c.endsWith("ly"));
  } else if (lower.endsWith("ed")) {
    filtered = singleWords.filter((c) => c.endsWith("ed"));
  } else if (lower.endsWith("ing")) {
    filtered = singleWords.filter((c) => c.endsWith("ing"));
  } else if (
    lower.endsWith("tion") ||
    lower.endsWith("sion") ||
    lower.endsWith("ment") ||
    lower.endsWith("ness") ||
    lower.endsWith("ity")
  ) {
    filtered = singleWords.filter(
      (c) => !c.endsWith("ly") && !c.endsWith("ed") && !c.endsWith("ing") && !c.endsWith("s")
    );
  } else if (
    lower.endsWith("s") &&
    !lower.endsWith("ss") &&
    !lower.endsWith("us") &&
    !lower.endsWith("is")
  ) {
    filtered = singleWords.filter((c) => c.endsWith("s") && !c.endsWith("ss"));
  } else {
    filtered = singleWords.filter(
      (c) => !c.endsWith("ly") && !c.endsWith("ed") && !c.endsWith("ing")
    );
  }

  if (filtered.length === 0) return null;

  if (mode === "concise") {
    filtered.sort((a, b) => a.length - b.length);
    const shorterOrSame = filtered.filter((c) => c.length <= lower.length + 1);
    const pool = shorterOrSame.length > 0 ? shorterOrSame : filtered;
    return pool[seed % pool.length];
  }

  return filtered[seed % filtered.length];
}

/**
 * Paraphrase text using deterministic rules + antonym flips + optional offline Rust WordNet lexicon.
 */
export function paraphraseText(
  input: string,
  mode: ParaphraseMode,
  variantIndex = 0,
  externalSynonyms?: Record<string, string[]>
): ParaphraseResult {
  if (!input.trim()) {
    return {
      output: input,
      originalWords: 0,
      paraphrasedWords: 0,
      changesCount: 0,
      protectedCount: 0,
      lexiconCount: 0,
    };
  }

  const { masked, tokens } = protectLatex(input);
  const originalWords = countWords(masked);
  let text = masked;
  let changesCount = 0;

  // Expand contractions in academic, formal, and concise modes
  if (mode === "academic" || mode === "formal" || mode === "concise") {
    for (const [regex, replacement] of CONTRACTIONS) {
      text = text.replace(regex, (m) => {
        changesCount++;
        return matchCase(m, replacement);
      });
    }
  }

  const baseRules: Rule[] =
    mode === "concise"
      ? [...CONCISE_RULES, ...ANTONYM_FLIP_RULES, ...STANDARD_RULES]
      : mode === "academic"
      ? [...CONCISE_RULES.slice(0, 8), ...ANTONYM_FLIP_RULES, ...ACADEMIC_RULES]
      : mode === "formal"
      ? [...ANTONYM_FLIP_RULES, ...FORMAL_RULES]
      : [...ANTONYM_FLIP_RULES, ...STANDARD_RULES];

  // Guard swapped segments with temporary markers so rules do not overwrite each other's output
  const lockedOutputs: string[] = [];
  for (let rIdx = 0; rIdx < baseRules.length; rIdx++) {
    const rule = baseRules[rIdx];
    text = text.replace(rule.pattern, (match, g1) => {
      const choiceIdx = (variantIndex + rIdx) % rule.replacements.length;
      let repl = rule.replacements[choiceIdx];
      if (typeof g1 === "string" && repl.includes("$1")) {
        repl = repl.replace(/\$1/g, g1);
      }
      const cased = matchCase(match, repl);
      if (cased.toLowerCase() !== match.toLowerCase()) {
        changesCount++;
      }
      const marker = `__CORAL_SWAP_${lockedOutputs.length}__`;
      lockedOutputs.push(cased);
      return marker;
    });
  }

  // Fallback pass: consult Rust WordNet lexicon for remaining untouched lowercase content words
  const lexiconCount = externalSynonyms ? Object.keys(externalSynonyms).length : 0;
  if (externalSynonyms && lexiconCount > 0) {
    let wordIdx = 0;
    text = text.replace(/\b([a-z]{4,})\b/g, (match, _w, offset, fullStr) => {
      // Skip our internal placeholders
      if (match.startsWith("CORAL")) return match;
      const lower = match.toLowerCase();
      if (STOPWORDS.has(lower)) return match;
      // Avoid replacing words immediately prefixed by "__" (inside markers)
      if (offset >= 2 && fullStr.slice(offset - 2, offset) === "__") return match;

      const candidates = externalSynonyms[lower];
      if (!candidates || candidates.length === 0) return match;

      const pick = pickMorphologySafeSynonym(match, candidates, mode, variantIndex + wordIdx);
      wordIdx++;
      if (!pick) return match;

      changesCount++;
      return matchCase(match, pick);
    });
  }

  text = text.replace(/__CORAL_SWAP_(\d+)__/g, (_m, idxStr) => {
    return lockedOutputs[Number(idxStr)] ?? "";
  });

  // Clean up accidental multiple spaces introduced by filler removal while preserving newlines/indentation
  text = text.replace(/([^\S\r\n]){2,}/g, " ");
  text = text.replace(/ +([,.;:!?])/g, "$1");
  text = fixIndefiniteArticles(text);

  const paraphrasedWords = countWords(text);
  const output = restoreLatex(text, tokens);

  return {
    output,
    originalWords,
    paraphrasedWords,
    changesCount,
    protectedCount: tokens.length,
    lexiconCount,
  };
}
