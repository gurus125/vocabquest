/**
 * Optional starter packs (section 4). They are sample content, clearly
 * labelled, owned and editable by the user once added. Profiles are curated
 * so packs work even before AI is configured.
 */
export interface StarterWord {
  text: string;
  pos: string;
  definition: string;
  synonyms: string[];
  antonyms: string[];
  example: string;
  difficulty: "easy" | "medium" | "hard";
  cefr: string;
  collocations?: string[];
}

export interface StarterPack {
  key: string;
  name: string;
  description: string;
  purposes: string[];
  words: StarterWord[];
}

const w = (
  text: string,
  pos: string,
  definition: string,
  synonyms: string[],
  antonyms: string[],
  example: string,
  difficulty: StarterWord["difficulty"],
  cefr: string,
  collocations?: string[],
): StarterWord => ({ text, pos, definition, synonyms, antonyms, example, difficulty, cefr, collocations });

export const STARTER_PACKS: StarterPack[] = [
  {
    key: "gre-core",
    name: "Common GRE words (sample)",
    description: "40 high-frequency words from GRE and similar exams.",
    purposes: ["exam"],
    words: [
      w("abate", "verb", "To become less strong or intense.", ["subside", "diminish"], ["intensify"], "We waited for the storm to abate before driving home.", "hard", "C2"),
      w("aberrant", "adjective", "Departing from what is normal or expected.", ["abnormal", "deviant"], ["normal", "typical"], "The scientist noticed one aberrant result in the data.", "hard", "C2"),
      w("alacrity", "noun", "Brisk and cheerful readiness.", ["eagerness", "willingness"], ["reluctance"], "She accepted the invitation with alacrity.", "hard", "C2"),
      w("ambivalent", "adjective", "Having mixed feelings about something.", ["uncertain", "undecided"], ["certain", "decided"], "He felt ambivalent about moving to a new city.", "medium", "C1"),
      w("anomaly", "noun", "Something that is different from what is usual.", ["irregularity", "oddity"], ["norm"], "The warm day in January was an anomaly.", "medium", "C1"),
      w("arduous", "adjective", "Needing a lot of effort and hard work.", ["difficult", "strenuous"], ["easy", "effortless"], "The climb to the summit was long and arduous.", "medium", "C1", ["arduous journey", "arduous task"]),
      w("assuage", "verb", "To make an unpleasant feeling less intense.", ["ease", "relieve"], ["aggravate", "worsen"], "Nothing could assuage her guilt.", "hard", "C2"),
      w("audacious", "adjective", "Showing a willingness to take bold risks.", ["bold", "daring"], ["timid", "cautious"], "It was an audacious plan to cross the desert alone.", "hard", "C1"),
      w("austere", "adjective", "Severe or strict; plain and without decoration.", ["stern", "plain"], ["ornate", "lavish"], "The monks lived in an austere stone building.", "hard", "C2"),
      w("belie", "verb", "To give a false impression of something.", ["disguise", "misrepresent"], ["reveal"], "His calm face belied his nervousness.", "hard", "C2"),
      w("capricious", "adjective", "Changing mood or behaviour suddenly and unpredictably.", ["fickle", "unpredictable"], ["steady", "consistent"], "The weather in the mountains is capricious.", "hard", "C2"),
      w("castigate", "verb", "To criticise someone severely.", ["reprimand", "rebuke"], ["praise", "commend"], "The coach castigated the team for their lazy play.", "hard", "C2"),
      w("cogent", "adjective", "Clear, logical and convincing.", ["convincing", "compelling"], ["unconvincing", "weak"], "She made a cogent argument for the new policy.", "hard", "C2", ["cogent argument"]),
      w("conundrum", "noun", "A confusing and difficult problem or question.", ["puzzle", "dilemma"], [], "Finding a date that suits everyone is a real conundrum.", "medium", "C1"),
      w("corroborate", "verb", "To confirm or give support to a statement or theory.", ["confirm", "verify"], ["contradict", "refute"], "Two witnesses corroborate her story.", "hard", "C2"),
      w("diatribe", "noun", "A forceful and bitter verbal attack.", ["tirade", "rant"], ["praise", "tribute"], "He launched into a diatribe against modern music.", "hard", "C2"),
      w("didactic", "adjective", "Intended to teach, often in a preachy way.", ["instructive", "educational"], [], "The film was too didactic to be entertaining.", "hard", "C2"),
      w("diligent", "adjective", "Showing care and effort in your work.", ["hard-working", "industrious"], ["lazy", "negligent"], "She is a diligent student who never misses a class.", "medium", "B2"),
      w("disparate", "adjective", "So different that they cannot be compared.", ["different", "dissimilar"], ["similar", "alike"], "The book brings together disparate ideas from many fields.", "hard", "C2"),
      w("enervate", "verb", "To make someone feel drained of energy.", ["exhaust", "weaken"], ["energise", "invigorate"], "The intense heat seemed to enervate everyone.", "hard", "C2"),
      w("ephemeral", "adjective", "Lasting for only a very short time.", ["fleeting", "transient"], ["permanent", "lasting"], "Fame on social media is often ephemeral.", "hard", "C1", ["ephemeral beauty"]),
      w("equivocal", "adjective", "Unclear and open to more than one interpretation.", ["ambiguous", "vague"], ["clear", "unambiguous"], "The minister gave an equivocal answer.", "hard", "C2"),
      w("erudite", "adjective", "Having or showing great knowledge from study.", ["learned", "scholarly"], ["ignorant", "uneducated"], "The professor gave an erudite lecture on ancient Rome.", "hard", "C2"),
      w("exacerbate", "verb", "To make a problem or bad situation worse.", ["worsen", "aggravate"], ["alleviate", "ease"], "Scratching will only exacerbate the rash.", "hard", "C1"),
      w("fastidious", "adjective", "Very attentive to accuracy and detail.", ["meticulous", "particular"], ["careless", "sloppy"], "He is fastidious about keeping his desk tidy.", "hard", "C2"),
      w("gregarious", "adjective", "Enjoying the company of other people.", ["sociable", "outgoing"], ["reclusive", "shy"], "Her gregarious nature made her popular at work.", "hard", "C2"),
      w("harangue", "verb", "To lecture someone at length in an aggressive way.", ["lecture", "berate"], [], "The manager would harangue staff about punctuality.", "hard", "C2"),
      w("laconic", "adjective", "Using very few words.", ["terse", "concise"], ["verbose", "talkative"], "His laconic reply was simply 'No.'", "hard", "C2"),
      w("lucid", "adjective", "Expressed clearly; easy to understand.", ["clear", "coherent"], ["confusing", "unclear"], "She gave a lucid explanation of the theory.", "medium", "C1"),
      w("magnanimous", "adjective", "Generous and forgiving, especially towards a rival.", ["generous", "gracious"], ["petty", "spiteful"], "The champion was magnanimous in victory.", "hard", "C2"),
      w("mitigate", "verb", "To make something bad less severe.", ["alleviate", "lessen"], ["aggravate", "intensify"], "Planting trees can help mitigate flooding.", "medium", "C1", ["mitigate the risk"]),
      w("obdurate", "adjective", "Stubbornly refusing to change your opinion.", ["stubborn", "obstinate"], ["flexible", "amenable"], "The landlord remained obdurate despite our complaints.", "hard", "C2"),
      w("paucity", "noun", "The presence of something in very small amounts.", ["scarcity", "lack"], ["abundance", "plenty"], "There is a paucity of evidence for that claim.", "hard", "C2"),
      w("pragmatic", "adjective", "Dealing with problems in a sensible, practical way.", ["practical", "realistic"], ["idealistic", "impractical"], "We need a pragmatic approach to the budget.", "medium", "C1", ["pragmatic approach"]),
      w("prodigal", "adjective", "Spending money or resources wastefully.", ["wasteful", "extravagant"], ["thrifty", "frugal"], "The prodigal heir spent his fortune in a year.", "hard", "C2"),
      w("quiescent", "adjective", "In a state of inactivity or rest.", ["dormant", "inactive"], ["active", "busy"], "The volcano has been quiescent for centuries.", "hard", "C2"),
      w("reticent", "adjective", "Not revealing your thoughts or feelings readily.", ["reserved", "restrained"], ["open", "forthcoming"], "She was reticent about her personal life.", "hard", "C1"),
      w("sanction", "verb", "To give official permission or approval for something.", ["authorise", "approve"], ["forbid", "prohibit"], "The council refused to sanction the new building.", "medium", "C1"),
      w("taciturn", "adjective", "Saying very little; reserved in speech.", ["quiet", "reserved"], ["talkative", "chatty"], "Her taciturn father rarely spoke at dinner.", "hard", "C2"),
      w("venerate", "verb", "To regard someone with great respect.", ["revere", "honour"], ["despise", "scorn"], "Many cultures venerate their elders.", "hard", "C2"),
    ],
  },
  {
    key: "business-english",
    name: "Everyday business English (sample)",
    description: "25 words for meetings, emails and negotiations.",
    purposes: ["work"],
    words: [
      w("agenda", "noun", "A list of things to be discussed at a meeting.", ["schedule", "programme"], [], "The first item on the agenda is the budget.", "easy", "B1", ["set the agenda"]),
      w("allocate", "verb", "To give a share of something for a particular purpose.", ["assign", "distribute"], [], "We need to allocate more funds to marketing.", "medium", "B2", ["allocate resources"]),
      w("benchmark", "noun", "A standard used for comparison.", ["standard", "yardstick"], [], "Last year's sales figures are our benchmark.", "medium", "B2"),
      w("collaborate", "verb", "To work together with others on a task.", ["cooperate", "team up"], ["compete"], "Our teams collaborate on every product launch.", "easy", "B2"),
      w("deadline", "noun", "A time or date by which something must be finished.", ["due date", "time limit"], [], "The deadline for the report is Friday.", "easy", "B1", ["meet a deadline", "miss a deadline"]),
      w("delegate", "verb", "To give part of your work or responsibility to someone else.", ["assign", "entrust"], [], "Good managers know how to delegate tasks.", "medium", "B2"),
      w("deliverable", "noun", "A product or result that must be provided as part of a project.", ["output", "result"], [], "The main deliverable is a working prototype.", "medium", "C1"),
      w("expedite", "verb", "To make something happen more quickly.", ["speed up", "accelerate"], ["delay", "hinder"], "Can you expedite the shipping of our order?", "hard", "C1"),
      w("feasible", "adjective", "Possible to do easily or conveniently.", ["practicable", "achievable"], ["impossible", "impractical"], "Is it feasible to finish the project by June?", "medium", "B2"),
      w("incentive", "noun", "Something that encourages a person to do something.", ["motivation", "inducement"], ["deterrent"], "The bonus is an incentive to sell more.", "medium", "B2"),
      w("invoice", "noun", "A document listing goods or services and the amount owed.", ["bill", "statement"], [], "Please send the invoice to our finance team.", "easy", "B1"),
      w("leverage", "verb", "To use something to maximum advantage.", ["exploit", "capitalise on"], [], "We can leverage our network to find partners.", "medium", "C1"),
      w("liability", "noun", "Legal responsibility for something.", ["responsibility", "accountability"], ["immunity"], "The company accepted liability for the accident.", "hard", "C1"),
      w("negotiate", "verb", "To discuss something formally in order to reach an agreement.", ["bargain", "discuss terms"], [], "They will negotiate a new contract next week.", "easy", "B2", ["negotiate a deal"]),
      w("objective", "noun", "Something you plan to achieve.", ["goal", "aim"], [], "Our main objective is to increase profits.", "easy", "B2"),
      w("outsource", "verb", "To pay another company to do work for you.", ["subcontract", "contract out"], [], "Many firms outsource their customer service.", "medium", "B2"),
      w("proactive", "adjective", "Acting in advance to deal with an expected difficulty.", ["forward-thinking", "enterprising"], ["reactive", "passive"], "We need to be proactive about security.", "medium", "C1"),
      w("projection", "noun", "An estimate of future amounts based on present trends.", ["forecast", "estimate"], [], "The sales projection for next year looks strong.", "medium", "C1"),
      w("revenue", "noun", "Income that a company receives from its business.", ["income", "earnings"], ["expenditure"], "Online sales now account for half our revenue.", "medium", "B2", ["generate revenue"]),
      w("scalable", "adjective", "Able to grow or be enlarged easily.", ["expandable", "adaptable"], [], "We chose a scalable system for the new website.", "hard", "C1"),
      w("stakeholder", "noun", "A person with an interest or concern in a business.", ["interested party", "investor"], [], "We updated every stakeholder on the delay.", "medium", "C1"),
      w("streamline", "verb", "To make a system more efficient by simplifying it.", ["simplify", "rationalise"], ["complicate"], "The new software will streamline our payroll.", "medium", "C1"),
      w("tentative", "adjective", "Not certain or fixed; provisional.", ["provisional", "unconfirmed"], ["definite", "confirmed"], "We have a tentative date for the launch.", "medium", "C1"),
      w("turnover", "noun", "The amount of money a business takes in a period.", ["sales", "revenue"], [], "The firm has an annual turnover of two million.", "medium", "B2"),
      w("viable", "adjective", "Capable of working successfully.", ["workable", "feasible"], ["unworkable", "impractical"], "Is this a viable business plan?", "medium", "C1"),
    ],
  },
  {
    key: "readers-words",
    name: "Words for avid readers (sample)",
    description: "20 words that often appear in novels and long-form articles.",
    purposes: ["reading", "language", "other"],
    words: [
      w("bewildered", "adjective", "Very confused and unsure what to do.", ["puzzled", "baffled"], ["clear-headed"], "She looked bewildered by the strange instructions.", "medium", "B2"),
      w("brooding", "adjective", "Showing deep unhappiness or worry.", ["moody", "sullen"], ["cheerful"], "The hero was a brooding, silent man.", "medium", "C1"),
      w("clandestine", "adjective", "Kept secret or done secretly.", ["secret", "covert"], ["open", "public"], "They held clandestine meetings at night.", "hard", "C2"),
      w("desolate", "adjective", "Empty, bleak and without people.", ["bleak", "deserted"], ["lively", "populated"], "The road crossed a desolate stretch of moorland.", "medium", "C1"),
      w("eloquent", "adjective", "Fluent and persuasive in speaking or writing.", ["articulate", "expressive"], ["inarticulate"], "She gave an eloquent speech at the wedding.", "medium", "C1"),
      w("enigmatic", "adjective", "Difficult to understand; mysterious.", ["mysterious", "puzzling"], ["obvious", "clear"], "He gave an enigmatic smile and left.", "hard", "C1"),
      w("forlorn", "adjective", "Pitifully sad and lonely.", ["unhappy", "lonely"], ["happy", "cheerful"], "A forlorn dog sat waiting outside the shop.", "hard", "C2"),
      w("furtive", "adjective", "Done quietly and secretly to avoid being noticed.", ["secretive", "stealthy"], ["open", "brazen"], "He cast a furtive glance at the door.", "hard", "C2"),
      w("incessant", "adjective", "Continuing without stopping.", ["constant", "ceaseless"], ["intermittent", "occasional"], "The incessant rain lasted all week.", "medium", "C1"),
      w("languid", "adjective", "Relaxed and slow, without energy.", ["relaxed", "lethargic"], ["energetic", "lively"], "They spent a languid afternoon by the river.", "hard", "C2"),
      w("melancholy", "noun", "A deep, long-lasting sadness.", ["sadness", "sorrow"], ["happiness", "joy"], "A sense of melancholy filled the empty house.", "medium", "C1"),
      w("ominous", "adjective", "Suggesting that something bad is going to happen.", ["threatening", "menacing"], ["promising", "auspicious"], "Dark, ominous clouds gathered over the hills.", "medium", "C1"),
      w("placid", "adjective", "Calm and not easily upset.", ["calm", "serene"], ["agitated", "excitable"], "The lake was placid in the early morning.", "medium", "C1"),
      w("poignant", "adjective", "Causing a strong feeling of sadness or regret.", ["moving", "touching"], [], "The letter was a poignant reminder of their friendship.", "hard", "C1"),
      w("resolute", "adjective", "Determined and not willing to change your mind.", ["determined", "steadfast"], ["hesitant", "irresolute"], "She remained resolute in the face of criticism.", "medium", "C1"),
      w("serene", "adjective", "Calm, peaceful and untroubled.", ["tranquil", "peaceful"], ["agitated", "turbulent"], "Her face looked serene in the candlelight.", "medium", "C1"),
      w("sinister", "adjective", "Giving the impression that something harmful is happening.", ["menacing", "evil"], ["harmless", "innocent"], "There was something sinister about the empty house.", "medium", "C1"),
      w("solemn", "adjective", "Serious and formal, without humour.", ["serious", "grave"], ["frivolous", "cheerful"], "He made a solemn promise to return.", "medium", "B2"),
      w("vivid", "adjective", "Producing very clear, powerful images in the mind.", ["graphic", "striking"], ["dull", "vague"], "The novel has vivid descriptions of Paris.", "easy", "B2"),
      w("wistful", "adjective", "Having a feeling of sad longing for the past.", ["nostalgic", "yearning"], ["contented"], "He gave a wistful look at his old school.", "hard", "C2"),
    ],
  },
];

export function getStarterPack(key: string): StarterPack | undefined {
  return STARTER_PACKS.find((p) => p.key === key);
}
