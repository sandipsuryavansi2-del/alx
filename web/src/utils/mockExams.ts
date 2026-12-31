/**
 * Government exam mock test catalog.
 * Patterns are taken from the "Government Exams Guide" PDF (31 Dec 2026) and
 * marked `approx` where the guide itself says details are limited / may change.
 * Always show the disclaimer: official notification se pattern verify karein.
 */

export type MockLanguage = 'hinglish' | 'hindi' | 'english';
export type MockMode = 'full' | 'section' | 'topic';
export type ExamCategory = 'SSC' | 'Railway' | 'Banking' | 'UPSC' | 'Maharashtra' | 'Other';

export interface MockSectionDef {
  id: string;
  name: string;
  /** Subject name sent to the AI prompt. */
  subject: string;
  /** Number of questions in the full exam pattern. */
  count: number;
  topics: string[];
}

export interface ExamPattern {
  id: string;
  name: string;
  shortName: string;
  stageName: string;
  category: ExamCategory;
  questions: number;
  totalMarks: number;
  durationMin: number;
  /** Marks deducted per wrong answer (0 = no negative marking). */
  negativePerWrong: number;
  sections: MockSectionDef[];
  notes: string;
  approx?: boolean;
  keywords?: string;
  officialUrl?: string;
}

export interface MockSectionPlan {
  name: string;
  subject: string;
  count: number;
  topics: string[];
}

export interface MockSpec {
  examId: string;
  examName: string;
  stageName: string;
  approx?: boolean;
  mode: MockMode;
  title: string;
  language: MockLanguage;
  durationSec: number;
  marksPerCorrect: number;
  negativePerWrong: number;
  totalQuestions: number;
  totalMarks: number;
  sections: MockSectionPlan[];
  /** Stable key used to reuse an already generated paper (empty = never cached). */
  cacheKey: string;
}

const ONE_THIRD = 1 / 3;
const TWO_THIRDS = 2 / 3;

const QUANT_TOPICS = [
  'Number System',
  'HCF & LCM',
  'Percentage',
  'Ratio & Proportion',
  'Average',
  'Profit & Loss',
  'Discount',
  'Simple & Compound Interest',
  'Time & Work',
  'Time, Speed & Distance',
  'Mensuration',
  'Geometry',
  'Algebra',
  'Trigonometry',
  'Data Interpretation',
];

const REASONING_TOPICS = [
  'Analogy',
  'Classification',
  'Series',
  'Coding-Decoding',
  'Blood Relations',
  'Direction Sense',
  'Order & Ranking',
  'Syllogism',
  'Venn Diagram',
  'Clock & Calendar',
  'Missing Number',
  'Matrix',
  'Statement & Conclusion',
  'Non-Verbal Reasoning',
];

const ENGLISH_TOPICS = [
  'Reading Comprehension',
  'Cloze Test',
  'Error Spotting',
  'Sentence Improvement',
  'Fill in the Blanks',
  'Para Jumbles',
  'Synonyms',
  'Antonyms',
  'Idioms & Phrases',
  'One Word Substitution',
  'Spelling',
  'Active & Passive Voice',
];

const GA_TOPICS = [
  'History',
  'Polity',
  'Geography',
  'Economy',
  'Science',
  'Static GK',
  'Current Affairs',
  'Art & Culture',
  'Sports',
  'Awards & Honours',
  'Important Days',
];

const BANKING_REASONING_TOPICS = [
  'Puzzles & Seating Arrangement',
  'Inequality',
  'Syllogism',
  'Coding-Decoding',
  'Blood Relations',
  'Direction Sense',
  'Order & Ranking',
  'Alphanumeric Series',
  'Input-Output',
  'Data Sufficiency',
  'Logical Reasoning',
];

const BANKING_QUANT_TOPICS = [
  'Simplification & Approximation',
  'Number Series',
  'Quadratic Equations',
  'Data Interpretation',
  'Percentage',
  'Ratio & Proportion',
  'Average',
  'Profit & Loss',
  'Simple & Compound Interest',
  'Time & Work',
  'Time, Speed & Distance',
  'Mixture & Alligation',
  'Probability',
  'Mensuration',
];

const BANKING_ENGLISH_TOPICS = [
  'Reading Comprehension',
  'Cloze Test',
  'Error Spotting',
  'Sentence Improvement',
  'Fill in the Blanks',
  'Para Jumbles',
  'Para Completion',
  'Connectors',
  'Column Based Questions',
  'Synonyms & Antonyms',
  'Idioms & Phrases',
  'Word Usage',
];

const CSAT_NUMERACY_TOPICS = [
  'Number System',
  'Percentage',
  'Ratio & Proportion',
  'Average',
  'Profit & Loss',
  'Simple & Compound Interest',
  'Time & Work',
  'Time, Speed & Distance',
  'Mixture & Alligation',
  'Permutation & Combination',
  'Probability',
  'Mensuration',
];

const CSAT_REASONING_TOPICS = [
  'Analogy',
  'Series',
  'Coding-Decoding',
  'Blood Relations',
  'Direction Sense',
  'Order & Ranking',
  'Syllogism',
  'Venn Diagram',
  'Statement & Assumption',
  'Statement & Conclusion',
  'Puzzle',
  'Clock & Calendar',
];

const CSAT_DI_TOPICS = [
  'Data Tables',
  'Bar & Line Graphs',
  'Pie Charts',
  'Caselets',
  'Data Sufficiency',
  'Decision Making',
  'Logical Deduction',
];

export const GOVT_EXAMS: ExamPattern[] = [
  // ───────────────────────────── SSC ─────────────────────────────
  {
    id: 'ssc-cgl-tier1',
    name: 'SSC CGL',
    shortName: 'SSC CGL',
    stageName: 'Tier 1',
    category: 'SSC',
    questions: 100,
    totalMarks: 200,
    durationMin: 60,
    negativePerWrong: 0.5,
    sections: [
      { id: 'quant', name: 'Quantitative Aptitude', subject: 'Quantitative Aptitude (Maths)', count: 25, topics: QUANT_TOPICS },
      { id: 'english', name: 'English', subject: 'English Comprehension', count: 25, topics: ENGLISH_TOPICS },
      { id: 'reasoning', name: 'Reasoning', subject: 'General Intelligence & Reasoning', count: 25, topics: REASONING_TOPICS },
      { id: 'ga', name: 'General Awareness', subject: 'General Awareness', count: 25, topics: GA_TOPICS },
    ],
    notes:
      'Tier 1 qualifying hai: 4 sections × 25 questions, har section 15 min (total 60 min). Tier 2 me Paper 1 par -1 (kuch sections) aur Paper 2 par -0.50 hota hai. Official notification verify karein.',
    officialUrl: 'https://ssc.gov.in',
    keywords: 'cgl graduate combined staff selection commission',
  },
  {
    id: 'ssc-chsl-tier1',
    name: 'SSC CHSL',
    shortName: 'SSC CHSL',
    stageName: 'Tier 1',
    category: 'SSC',
    questions: 100,
    totalMarks: 200,
    durationMin: 60,
    negativePerWrong: 0.5,
    sections: [
      { id: 'english', name: 'English', subject: 'English Language', count: 25, topics: ENGLISH_TOPICS },
      { id: 'reasoning', name: 'Reasoning', subject: 'General Intelligence', count: 25, topics: REASONING_TOPICS },
      { id: 'quant', name: 'Quantitative Aptitude', subject: 'Quantitative Aptitude (Maths)', count: 25, topics: QUANT_TOPICS },
      { id: 'ga', name: 'General Awareness', subject: 'General Awareness', count: 25, topics: GA_TOPICS },
    ],
    notes:
      'Tier 1: 4 sections × 25 questions, har section 15 min (total 60 min), -0.50 per galat. Tier 2 me -1 mark (Section I, II, III Module I). Official notification verify karein.',
    officialUrl: 'https://ssc.gov.in',
    keywords: 'chsl 10+2 data entry ldc jsd',
  },
  {
    id: 'ssc-gd-cbt',
    name: 'SSC GD Constable',
    shortName: 'SSC GD',
    stageName: 'CBT',
    category: 'SSC',
    questions: 80,
    totalMarks: 160,
    durationMin: 60,
    negativePerWrong: 0.25,
    sections: [
      { id: 'reasoning', name: 'Reasoning', subject: 'General Intelligence & Reasoning', count: 20, topics: REASONING_TOPICS.slice(0, 12) },
      { id: 'gk', name: 'General Knowledge', subject: 'General Knowledge & General Awareness', count: 20, topics: GA_TOPICS },
      { id: 'maths', name: 'Maths', subject: 'Elementary Mathematics', count: 20, topics: QUANT_TOPICS.slice(0, 14) },
      {
        id: 'language',
        name: 'English / Hindi',
        subject: 'English / Hindi Language (as per requested language)',
        count: 20,
        topics: [
          'Grammar',
          'Error Spotting',
          'Fill in the Blanks',
          'Synonyms & Antonyms',
          'Idioms & Phrases',
          'One Word Substitution',
          'Spelling',
          'Sentence Improvement',
          'Comprehension',
        ],
      },
    ],
    notes:
      'CBT: 80 questions, 160 marks, 60 min, -0.25 per galat. Iske baad PET, PST aur medical hota hai. English/Hindi section me questions requested language me aate hain.',
    officialUrl: 'https://ssc.gov.in',
    keywords: 'gd constable police bsf cisf crpf itbp ssb paramilitary',
  },
  {
    id: 'ssc-mts-s1',
    name: 'SSC MTS',
    shortName: 'SSC MTS',
    stageName: 'Session 1 (Numerical & Reasoning)',
    category: 'SSC',
    questions: 40,
    totalMarks: 120,
    durationMin: 60,
    negativePerWrong: 0,
    sections: [
      { id: 'numerical', name: 'Numerical Ability', subject: 'Numerical Ability (Maths)', count: 20, topics: QUANT_TOPICS.slice(0, 12) },
      { id: 'reasoning', name: 'Reasoning', subject: 'Reasoning Ability', count: 20, topics: REASONING_TOPICS.slice(0, 12) },
    ],
    notes:
      "Session 1: 40 questions (Numerical + Reasoning), 120 marks. Merit Session 2 (General Awareness + English) se banti hai. Guide me time/negative 'Notification dekhein' likha tha — yahan 60 min aur no negative (SSC MTS me aam taur par negative marking nahi hoti) use kiya gaya hai; official notification verify karein.",
    approx: true,
    officialUrl: 'https://ssc.gov.in',
    keywords: 'mts multi tasking staff session 1',
  },

  // ─────────────────────────── RAILWAY ───────────────────────────
  {
    id: 'rrb-ntpc-cbt1',
    name: 'RRB NTPC',
    shortName: 'RRB NTPC',
    stageName: 'CBT 1',
    category: 'Railway',
    questions: 100,
    totalMarks: 100,
    durationMin: 90,
    negativePerWrong: ONE_THIRD,
    sections: [
      { id: 'ga', name: 'General Awareness', subject: 'General Awareness', count: 40, topics: [...GA_TOPICS, 'Railway & Transport', 'Science & Technology'] },
      { id: 'maths', name: 'Mathematics', subject: 'Mathematics', count: 30, topics: QUANT_TOPICS.slice(0, 13) },
      { id: 'reasoning', name: 'General Intelligence & Reasoning', subject: 'General Intelligence & Reasoning', count: 30, topics: REASONING_TOPICS.slice(0, 13) },
    ],
    notes:
      'CBT 1 (Graduate & 12th pass): 100 questions, 100 marks, 90 min, -1/3 per galat. GA 40, Maths 30, Reasoning 30.',
    officialUrl: 'https://rrbcdg.gov.in',
    keywords: 'ntpc railway non technical cbt 1',
  },
  {
    id: 'rrb-ntpc-cbt2',
    name: 'RRB NTPC',
    shortName: 'RRB NTPC',
    stageName: 'CBT 2',
    category: 'Railway',
    questions: 120,
    totalMarks: 120,
    durationMin: 90,
    negativePerWrong: ONE_THIRD,
    sections: [
      { id: 'ga', name: 'General Awareness', subject: 'General Awareness', count: 50, topics: [...GA_TOPICS, 'Railway & Transport', 'Science & Technology'] },
      { id: 'maths', name: 'Mathematics', subject: 'Mathematics', count: 35, topics: QUANT_TOPICS.slice(0, 13) },
      { id: 'reasoning', name: 'General Intelligence & Reasoning', subject: 'General Intelligence & Reasoning', count: 35, topics: REASONING_TOPICS.slice(0, 13) },
    ],
    notes: 'CBT 2 (merit ke liye): 120 questions, 120 marks, 90 min, -1/3 per galat. GA 50, Maths 35, Reasoning 35.',
    officialUrl: 'https://rrbcdg.gov.in',
    keywords: 'ntpc railway cbt 2',
  },
  {
    id: 'rrb-group-d',
    name: 'RRB Group D',
    shortName: 'RRB Group D',
    stageName: 'CBT',
    category: 'Railway',
    questions: 100,
    totalMarks: 100,
    durationMin: 90,
    negativePerWrong: ONE_THIRD,
    sections: [
      { id: 'maths', name: 'Mathematics', subject: 'Mathematics', count: 30, topics: QUANT_TOPICS.slice(0, 12) },
      { id: 'reasoning', name: 'General Intelligence & Reasoning', subject: 'General Intelligence & Reasoning', count: 30, topics: REASONING_TOPICS.slice(0, 12) },
      { id: 'science', name: 'General Science', subject: 'General Science', count: 25, topics: ['Physics', 'Chemistry', 'Biology', 'Environment', 'Nutrition', 'Human Body', 'Units & Measurements', 'Scientific Inventions'] },
      { id: 'ga', name: 'General Awareness & Current Affairs', subject: 'General Awareness & Current Affairs', count: 15, topics: ['Current Affairs', 'History', 'Polity', 'Geography', 'Economy', 'Static GK', 'Sports', 'Important Days'] },
    ],
    notes:
      "Guide me RRB Group D ka detail kam tha ('sources me kam mili, notification verify karein'). Yahan standard pattern (Maths 30, Reasoning 30, General Science 25, GA 15; 100 Q, 90 min, -1/3) use kiya gaya hai. Official notification verify karein.",
    approx: true,
    officialUrl: 'https://rrbcdg.gov.in',
    keywords: 'group d railway level 1',
  },
  {
    id: 'rrb-alp-cbt1',
    name: 'RRB ALP',
    shortName: 'RRB ALP',
    stageName: 'CBT 1',
    category: 'Railway',
    questions: 75,
    totalMarks: 75,
    durationMin: 60,
    negativePerWrong: ONE_THIRD,
    sections: [
      { id: 'maths', name: 'Mathematics', subject: 'Mathematics', count: 20, topics: QUANT_TOPICS.slice(0, 12) },
      { id: 'reasoning', name: 'General Intelligence & Reasoning', subject: 'General Intelligence & Reasoning', count: 30, topics: REASONING_TOPICS.slice(0, 13) },
      { id: 'science', name: 'General Science', subject: 'General Science', count: 25, topics: ['Physics', 'Chemistry', 'Biology', 'Environment', 'Nutrition', 'Human Body', 'Units & Measurements', 'Scientific Inventions'] },
    ],
    notes:
      'Extra practice pattern (PDF me nahi): RRB ALP CBT 1 — 75 Q, 75 marks, 60 min, -1/3; Maths 20, Reasoning 30, General Science 25. Apne cycle ka official notification verify karein.',
    approx: true,
    officialUrl: 'https://rrbcdg.gov.in',
    keywords: 'alp assistant loco pilot railway',
  },

  // ─────────────────────────── BANKING ───────────────────────────
  {
    id: 'ibps-po-prelims',
    name: 'IBPS PO',
    shortName: 'IBPS PO',
    stageName: 'Prelims',
    category: 'Banking',
    questions: 100,
    totalMarks: 100,
    durationMin: 60,
    negativePerWrong: 0.25,
    sections: [
      { id: 'english', name: 'English Language', subject: 'English Language', count: 30, topics: BANKING_ENGLISH_TOPICS },
      { id: 'quant', name: 'Quantitative Aptitude', subject: 'Quantitative Aptitude', count: 35, topics: BANKING_QUANT_TOPICS },
      { id: 'reasoning', name: 'Reasoning Ability', subject: 'Reasoning Ability', count: 35, topics: BANKING_REASONING_TOPICS },
    ],
    notes:
      'Prelims (screening): 100 questions, 100 marks, 60 min (har section 20 min), -0.25 per galat. English 30, Quant 35, Reasoning 35. Mains 200 marks + Interview.',
    officialUrl: 'https://www.ibps.in',
    keywords: 'ibps po probationary officer bank prelims',
  },
  {
    id: 'ibps-clerk-prelims',
    name: 'IBPS Clerk',
    shortName: 'IBPS Clerk',
    stageName: 'Prelims',
    category: 'Banking',
    questions: 100,
    totalMarks: 100,
    durationMin: 60,
    negativePerWrong: 0.25,
    sections: [
      { id: 'english', name: 'English Language', subject: 'English Language', count: 30, topics: BANKING_ENGLISH_TOPICS },
      { id: 'numerical', name: 'Numerical Ability', subject: 'Numerical Ability', count: 35, topics: BANKING_QUANT_TOPICS },
      { id: 'reasoning', name: 'Reasoning Ability', subject: 'Reasoning Ability', count: 35, topics: BANKING_REASONING_TOPICS },
    ],
    notes:
      'Prelims (shortlisting): 100 questions, 100 marks, 60 min (har section 20 min), -0.25 per galat. English 30, Numerical 35, Reasoning 35. Prelims marks final score me nahi jodte.',
    officialUrl: 'https://www.ibps.in',
    keywords: 'ibps clerk bank prelims',
  },
  {
    id: 'sbi-po-prelims',
    name: 'SBI PO',
    shortName: 'SBI PO',
    stageName: 'Prelims',
    category: 'Banking',
    questions: 100,
    totalMarks: 100,
    durationMin: 60,
    negativePerWrong: 0.25,
    sections: [
      { id: 'english', name: 'English Language', subject: 'English Language', count: 40, topics: BANKING_ENGLISH_TOPICS },
      { id: 'quant', name: 'Quantitative Aptitude', subject: 'Quantitative Aptitude', count: 30, topics: BANKING_QUANT_TOPICS },
      { id: 'reasoning', name: 'Reasoning Ability', subject: 'Reasoning Ability', count: 30, topics: BANKING_REASONING_TOPICS },
    ],
    notes:
      'Prelims (qualifying): 100 questions, 100 marks, 60 min (har section 20 min), -0.25 per galat. Guide ke mutabik section count par sources alag the (40/30/30 ya 30/35/35) — yahan 40/30/30 use kiya gaya hai. Mains me objective 200 + descriptive 50.',
    approx: true,
    officialUrl: 'https://sbi.co.in',
    keywords: 'sbi po state bank prelims',
  },

  // ─────────────────────────── UPSC / MPSC ───────────────────────────
  {
    id: 'upsc-cse-gs1',
    name: 'UPSC CSE',
    shortName: 'UPSC CSE',
    stageName: 'Prelims GS Paper 1',
    category: 'UPSC',
    questions: 100,
    totalMarks: 200,
    durationMin: 120,
    negativePerWrong: TWO_THIRDS,
    sections: [
      {
        id: 'history',
        name: 'History & Art/Culture',
        subject: 'History & Art/Culture',
        count: 18,
        topics: ['Ancient India', 'Medieval India', 'Modern India', 'Freedom Struggle', 'Art & Culture', 'Post-Independence'],
      },
      {
        id: 'polity',
        name: 'Polity & Governance',
        subject: 'Indian Polity & Governance',
        count: 15,
        topics: ['Constitution', 'Fundamental Rights', 'DPSP', 'Parliament', 'Judiciary', 'Federalism', 'Constitutional Bodies', 'Panchayati Raj'],
      },
      {
        id: 'geography',
        name: 'Geography & Environment',
        subject: 'Geography & Environment',
        count: 15,
        topics: ['Physical Geography', 'Indian Geography', 'World Geography', 'Climate', 'Ecology & Biodiversity', 'Environmental Pollution', 'Protected Areas'],
      },
      {
        id: 'economy',
        name: 'Economy',
        subject: 'Indian Economy',
        count: 12,
        topics: ['Indian Economy Basics', 'Budget & Taxation', 'Banking & RBI', 'Inflation', 'Economic Development', 'Poverty & Unemployment', 'International Trade'],
      },
      {
        id: 'science',
        name: 'Science & Technology',
        subject: 'Science & Technology',
        count: 12,
        topics: ['Physics', 'Chemistry', 'Biology', 'Space Technology', 'Defence Technology', 'IT & Computers', 'Biotechnology', 'Health & Diseases'],
      },
      {
        id: 'current',
        name: 'Current Affairs',
        subject: 'Current Affairs',
        count: 16,
        topics: ['National Current Affairs', 'International Current Affairs', 'Schemes & Policies', 'Sports', 'Awards', 'Reports & Indices', 'Summits & Conferences'],
      },
      {
        id: 'ir-society',
        name: 'International Relations & Society',
        subject: 'International Relations & Society',
        count: 12,
        topics: ['India & Neighbours', 'International Organisations', 'Indian Diaspora', 'Social Issues', 'Diversity & Communalism', 'Women & Child Development'],
      },
    ],
    notes:
      'Prelims GS Paper 1: 100 questions, 200 marks, 2 hours, 1/3 negative (~-0.66 per galat). Sirf yeh paper cut-off me count hota hai; Prelims marks final merit me nahi jodte. Guide me section split nahi tha — topic-wise groups practice ke liye banaye gaye hain. CSAT (Paper 2) qualify karna zaroori hai.',
    officialUrl: 'https://upsc.gov.in',
    keywords: 'upsc ias civil services prelims gs paper 1 general studies',
  },
  {
    id: 'upsc-cse-csat',
    name: 'UPSC CSE',
    shortName: 'UPSC CSAT',
    stageName: 'Prelims CSAT (Paper 2)',
    category: 'UPSC',
    questions: 80,
    totalMarks: 200,
    durationMin: 120,
    negativePerWrong: 2.5 / 3,
    sections: [
      {
        id: 'comprehension',
        name: 'Comprehension',
        subject: 'Reading Comprehension',
        count: 20,
        topics: ['Reading Comprehension', 'Passage-Based Inference', 'Assumption', 'Conclusion', "Author's Viewpoint"],
      },
      { id: 'numeracy', name: 'Basic Numeracy', subject: 'Basic Numeracy (Maths)', count: 20, topics: CSAT_NUMERACY_TOPICS },
      { id: 'reasoning', name: 'Logical Reasoning', subject: 'Logical Reasoning & Analytical Ability', count: 20, topics: CSAT_REASONING_TOPICS },
      { id: 'di', name: 'Data Interpretation & Decision Making', subject: 'Data Interpretation & Decision Making', count: 20, topics: CSAT_DI_TOPICS },
    ],
    notes:
      'Prelims CSAT (Paper 2): 80 questions, 200 marks (2.5 marks/question), 2 hours, 1/3 negative (~-0.83 per galat), bilingual. Qualifying paper — 33% zaroori; qualify na kiya to GS Paper 1 ka result nahi dekha jata. Guide me questions 80 ya 100 par confusion tha — 80 use kiya gaya.',
    approx: true,
    officialUrl: 'https://upsc.gov.in',
    keywords: 'upsc csat paper 2 aptitude prelims',
  },
  {
    id: 'mpsc-rajyaseva-p1',
    name: 'MPSC Rajyaseva',
    shortName: 'MPSC',
    stageName: 'Prelims Paper I (GS)',
    category: 'Maharashtra',
    questions: 100,
    totalMarks: 200,
    durationMin: 120,
    negativePerWrong: 0.5,
    sections: [
      { id: 'history', name: 'History', subject: 'History', count: 15, topics: ['Ancient India', 'Medieval India', 'Modern India', 'Maharashtra History', 'Art & Culture', 'Freedom Struggle'] },
      { id: 'geography', name: 'Geography', subject: 'Geography', count: 15, topics: ['Physical Geography', 'Indian Geography', 'Maharashtra Geography', 'World Geography', 'Climate', 'Agriculture & Resources'] },
      { id: 'polity', name: 'Polity', subject: 'Indian Polity', count: 15, topics: ['Constitution', 'Fundamental Rights', 'Parliament', 'Judiciary', 'Federalism', 'Constitutional Bodies', 'Panchayati Raj', 'Maharashtra Administration'] },
      { id: 'economy', name: 'Economy', subject: 'Economy', count: 12, topics: ['Indian Economy', 'Maharashtra Economy', 'Budget & Taxation', 'Banking', 'Agriculture & Industry', 'Poverty & Employment'] },
      { id: 'science', name: 'Science & Technology', subject: 'Science & Technology', count: 13, topics: ['Physics', 'Chemistry', 'Biology', 'Space & Defence Technology', 'IT & Computers', 'Environment & Health'] },
      { id: 'current', name: 'Current Affairs', subject: 'Current Affairs', count: 15, topics: ['National Affairs', 'International Affairs', 'Maharashtra Current Affairs', 'Schemes', 'Sports', 'Awards', 'Reports'] },
      { id: 'maharashtra', name: 'Maharashtra GK', subject: 'Maharashtra Special GK', count: 15, topics: ['Maharashtra History', 'Maharashtra Geography', 'Maharashtra Polity', 'Maharashtra Economy', 'Maharashtra Culture', 'Maharashtra Current Affairs', 'Maharashtra Sports & Personalities'] },
    ],
    notes:
      'Prelims Paper I (GS): 100 questions, 200 marks, 2 hours, Marathi & English medium. Guide ke mutabik negative marking par confusion hai (recent change 1/4 = -0.50, pehle 1/3) — yahan -0.50 use kiya gaya hai. Official notification verify karein.',
    approx: true,
    officialUrl: 'https://mpsc.gov.in',
    keywords: 'mpsc rajyaseva prelims paper 1 maharashtra psc',
  },
  {
    id: 'mpsc-rajyaseva-p2',
    name: 'MPSC Rajyaseva',
    shortName: 'MPSC CSAT',
    stageName: 'Prelims Paper II (CSAT)',
    category: 'Maharashtra',
    questions: 80,
    totalMarks: 200,
    durationMin: 120,
    negativePerWrong: 0,
    sections: [
      {
        id: 'comprehension',
        name: 'Comprehension',
        subject: 'Reading Comprehension',
        count: 20,
        topics: ['Reading Comprehension', 'Passage-Based Inference', 'Assumption', 'Conclusion', "Author's Viewpoint"],
      },
      { id: 'numeracy', name: 'Basic Numeracy', subject: 'Basic Numeracy (Maths)', count: 20, topics: CSAT_NUMERACY_TOPICS },
      { id: 'reasoning', name: 'Logical Reasoning', subject: 'Logical Reasoning & Analytical Ability', count: 20, topics: CSAT_REASONING_TOPICS },
      { id: 'di', name: 'Data Interpretation & Decision Making', subject: 'Data Interpretation & Decision Making', count: 20, topics: CSAT_DI_TOPICS },
    ],
    notes:
      "Prelims Paper II (CSAT): 80 questions, 200 marks, 2 hours, qualifying paper (marks merit me nahi jodte). Guide me negative marking 'Notification dekhein' tha aur questions 80 ya 100 par confusion tha — yahan 80 questions aur no negative use kiya gaya hai. Official notification verify karein.",
    approx: true,
    officialUrl: 'https://mpsc.gov.in',
    keywords: 'mpsc rajyaseva csat paper 2 aptitude maharashtra',
  },
  {
    id: 'maharashtra-police-constable',
    name: 'Maharashtra Police Constable',
    shortName: 'Maha Police',
    stageName: 'Written Exam',
    category: 'Maharashtra',
    questions: 100,
    totalMarks: 100,
    durationMin: 90,
    negativePerWrong: 0,
    sections: [
      { id: 'marathi', name: 'Marathi', subject: 'Marathi Language', count: 20, topics: ['व्याकरण', 'समानार्थी शब्द', 'विरुद्धार्थी शब्द', 'म्हणी व वाक्प्रचार', 'वाक्यशुद्धी', 'आकलन'] },
      { id: 'english', name: 'English', subject: 'English Language', count: 20, topics: ENGLISH_TOPICS.slice(0, 10) },
      { id: 'maths', name: 'Mathematics', subject: 'Mathematics', count: 20, topics: QUANT_TOPICS.slice(0, 12) },
      { id: 'reasoning', name: 'Reasoning', subject: 'Reasoning', count: 20, topics: REASONING_TOPICS.slice(0, 12) },
      { id: 'gk', name: 'General Knowledge', subject: 'General Knowledge & Current Affairs', count: 20, topics: ['Maharashtra GK', 'History', 'Polity', 'Geography', 'Science', 'Current Affairs', 'Static GK'] },
    ],
    notes:
      'Written exam (qualifying 40%): 100 questions, 100 marks, 90 min, no negative marking, Marathi medium. Physical test (PET) alag hota hai (50 marks). Guide me section-wise split nahi tha — yahan 5 sections × 20 (approx) practice ke liye banaye gaye hain. Official notification verify karein.',
    approx: true,
    officialUrl: 'https://mahapolice.gov.in',
    keywords: 'maharashtra police constable mp police written',
  },

  // ─────────────────────────── OTHER / EXTRA ───────────────────────────
  {
    id: 'ctet-paper1',
    name: 'CTET',
    shortName: 'CTET',
    stageName: 'Paper 1 (Class I–V)',
    category: 'Other',
    questions: 150,
    totalMarks: 150,
    durationMin: 150,
    negativePerWrong: 0,
    sections: [
      {
        id: 'cdp',
        name: 'Child Development & Pedagogy',
        subject: 'Child Development & Pedagogy',
        count: 30,
        topics: ['Child Development', 'Learning Theories', 'Inclusive Education', 'Assessment', 'Socialization', 'Intelligence', 'Motivation', 'Cognition & Emotion'],
      },
      { id: 'lang1', name: 'Language I', subject: 'Language I', count: 30, topics: ['Reading Comprehension', 'Grammar', 'Vocabulary', 'Language Pedagogy', 'Listening & Speaking'] },
      { id: 'lang2', name: 'Language II', subject: 'Language II', count: 30, topics: ['Reading Comprehension', 'Grammar', 'Vocabulary', 'Language Pedagogy', 'Listening & Speaking'] },
      {
        id: 'maths',
        name: 'Mathematics',
        subject: 'Mathematics',
        count: 30,
        topics: ['Number System', 'Fractions', 'Geometry', 'Measurement', 'Data Handling', 'Patterns', 'Pedagogical Issues'],
      },
      {
        id: 'evs',
        name: 'Environmental Studies',
        subject: 'Environmental Studies',
        count: 30,
        topics: ['Family & Friends', 'Plants & Animals', 'Food', 'Water', 'Travel', 'Shelter', 'Environment', 'Pedagogy'],
      },
    ],
    notes:
      'Extra practice pattern (PDF me nahi): CTET Paper 1 (Class I–V) — 150 questions, 150 marks, 2.5 hours, no negative marking; 5 sections × 30. CTET me qualification ke liye 60% chahiye. Official notification verify karein.',
    approx: true,
    officialUrl: 'https://ctet.nic.in',
    keywords: 'ctet teacher eligibility tet paper 1',
  },
];

export const CATEGORY_LABELS: Record<ExamCategory, string> = {
  SSC: 'SSC',
  Railway: 'Railway',
  Banking: 'Banking',
  UPSC: 'UPSC',
  Maharashtra: 'Maharashtra / Police',
  Other: 'Other',
};

export const MOCK_LANGUAGES: Array<{ id: MockLanguage; label: string; prompt: string }> = [
  {
    id: 'hindi',
    label: 'Hindi',
    prompt: 'Hindi (Devanagari script me questions, options aur solutions)',
  },
  {
    id: 'english',
    label: 'English',
    prompt: 'English (all questions, options and solutions in English)',
  },
  {
    id: 'hinglish',
    label: 'Hinglish',
    prompt:
      'Hinglish (question and options simple Hinglish/Hindi-English mix me; solution bhi easy Hinglish me, technical terms English me)',
  },
];

export function languageLabel(lang: MockLanguage): string {
  return MOCK_LANGUAGES.find((l) => l.id === lang)?.label || 'Hinglish';
}

export function languagePrompt(lang: MockLanguage): string {
  return MOCK_LANGUAGES.find((l) => l.id === lang)?.prompt || MOCK_LANGUAGES[2].prompt;
}

export function getExamById(id: string): ExamPattern | undefined {
  return GOVT_EXAMS.find((e) => e.id === id);
}

export function marksPerCorrect(exam: ExamPattern): number {
  return exam.totalMarks / exam.questions;
}

export function secondsPerQuestion(exam: ExamPattern): number {
  return (exam.durationMin * 60) / exam.questions;
}

export function breakEvenPercent(marksPerQ: number, penalty: number): number {
  if (penalty <= 0 || marksPerQ <= 0) return 0;
  return (penalty / (marksPerQ + penalty)) * 100;
}

export function formatNegative(exam: ExamPattern): string {
  if (exam.negativePerWrong <= 0) return 'No negative';
  const p = exam.negativePerWrong;
  if (Math.abs(p - 1 / 3) < 0.01) return '−1/3 per galat';
  if (Math.abs(p - 2 / 3) < 0.01) return '−0.66 per galat (1/3)';
  if (Math.abs(p - 2.5 / 3) < 0.01) return '−0.83 per galat (1/3)';
  return `−${p.toFixed(2)} per galat`;
}

export function formatMarks(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 0.005) return String(Math.round(n));
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s >= 3600 && s % 3600 === 0) {
    const h = s / 3600;
    return `${h} hour${h > 1 ? 's' : ''}`;
  }
  if (s >= 60) {
    const m = Math.round(s / 60);
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const rem = m % 60;
      return rem ? `${h}h ${rem}m` : `${h} hour${h > 1 ? 's' : ''}`;
    }
    return `${m} min`;
  }
  return `${s} sec`;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(r).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Round to nearest multiple of `step` (min 1 minute). */
export function roundDuration(sec: number, step = 30, min = 60): number {
  return Math.max(min, Math.round(sec / step) * step);
}

/** Clamp helper for custom section/topic question counts. */
export function clampCount(count: number, min = 5, max = 50): number {
  if (!Number.isFinite(count)) return min;
  return Math.max(min, Math.min(max, Math.round(count)));
}

function computeCacheKey(
  examId: string,
  mode: MockMode,
  language: MockLanguage,
  sections: MockSectionPlan[]
): string {
  const parts = sections.map((s) => `${s.name}:${s.count}:${s.topics.join(',')}`).join(';');
  return `${examId}|${mode}|${language}|${parts}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildFullSpec(exam: ExamPattern, language: MockLanguage): MockSpec {
  const sections: MockSectionPlan[] = exam.sections.map((s) => ({
    name: s.name,
    subject: s.subject,
    count: s.count,
    topics: [...s.topics],
  }));
  return {
    examId: exam.id,
    examName: exam.name,
    stageName: exam.stageName,
    approx: exam.approx,
    mode: 'full',
    title: `${exam.name} ${exam.stageName} — Full Mock Test`,
    language,
    durationSec: exam.durationMin * 60,
    marksPerCorrect: marksPerCorrect(exam),
    negativePerWrong: exam.negativePerWrong,
    totalQuestions: exam.questions,
    totalMarks: exam.totalMarks,
    sections,
    cacheKey: computeCacheKey(exam.id, 'full', language, sections),
  };
}

export function buildSectionSpec(
  exam: ExamPattern,
  sectionId: string,
  count: number,
  language: MockLanguage
): MockSpec | null {
  const def = exam.sections.find((s) => s.id === sectionId);
  if (!def) return null;
  const n = Math.max(5, Math.min(def.count, Math.round(count) || def.count));
  const sections: MockSectionPlan[] = [
    { name: def.name, subject: def.subject, count: n, topics: [...def.topics] },
  ];
  const pace = secondsPerQuestion(exam);
  const durationSec = roundDuration(n * pace);
  const mpc = marksPerCorrect(exam);
  return {
    examId: exam.id,
    examName: exam.name,
    stageName: exam.stageName,
    approx: exam.approx,
    mode: 'section',
    title: `${exam.name} — ${def.name} Section Test (${n} Q)`,
    language,
    durationSec,
    marksPerCorrect: mpc,
    negativePerWrong: exam.negativePerWrong,
    totalQuestions: n,
    totalMarks: round2(n * mpc),
    sections,
    cacheKey: computeCacheKey(exam.id, 'section', language, sections),
  };
}

export function buildTopicSpec(
  exam: ExamPattern,
  sectionId: string,
  topics: string[],
  count: number,
  language: MockLanguage
): MockSpec | null {
  const def = exam.sections.find((s) => s.id === sectionId);
  if (!def) return null;
  const picked = topics.filter((t) => def.topics.includes(t));
  const chosen = picked.length > 0 ? picked : [...def.topics];
  const n = clampCount(count, 5, 50);
  const sections: MockSectionPlan[] = [
    {
      name: def.name,
      subject: `${def.subject} — focused topics: ${chosen.join(', ')}`,
      count: n,
      topics: chosen,
    },
  ];
  const pace = secondsPerQuestion(exam);
  const durationSec = roundDuration(n * pace);
  const mpc = marksPerCorrect(exam);
  return {
    examId: exam.id,
    examName: exam.name,
    stageName: exam.stageName,
    approx: exam.approx,
    mode: 'topic',
    title: `${exam.name} — ${def.name} Topic Test (${n} Q)`,
    language,
    durationSec,
    marksPerCorrect: mpc,
    negativePerWrong: exam.negativePerWrong,
    totalQuestions: n,
    totalMarks: round2(n * mpc),
    sections,
    cacheKey: computeCacheKey(exam.id, 'topic', language, sections),
  };
}

export type CategoryFilter = ExamCategory | 'All';

/**
 * Hindi / Hinglish / Marathi search words mapped to English catalog keywords.
 * This lets "पुलिस", "रेलवे", "बैंक", "शिक्षक" and similar queries find exams.
 */
const SEARCH_ALIASES: Record<string, string[]> = {
  'पुलिस': ['police', 'constable'],
  'पोलीस': ['police', 'constable'],
  'सिपाही': ['police', 'constable'],
  'कांस्टेबल': ['police', 'constable'],
  'constable': ['police'],
  'रेलवे': ['railway', 'rrb'],
  'रेल्वे': ['railway', 'rrb'],
  'रेल': ['railway', 'rrb'],
  'railway': ['rrb'],
  'बैंक': ['banking', 'ibps', 'sbi'],
  'बँक': ['banking', 'ibps', 'sbi'],
  'बैंकिंग': ['banking', 'ibps', 'sbi'],
  'bank': ['banking', 'ibps', 'sbi'],
  'शिक्षक': ['ctet', 'teacher'],
  'शिक्षण': ['ctet', 'teacher'],
  'अध्यापक': ['ctet', 'teacher'],
  'teacher': ['ctet'],
  'एसएससी': ['ssc'],
  'सीजीएल': ['cgl'],
  'सीएचएसएल': ['chsl'],
  'जीडी': ['gd', 'constable'],
  'एमटीएस': ['mts'],
  'आरआरबी': ['rrb'],
  'एनटीपीसी': ['ntpc'],
  'ग्रुप': ['group'],
  'आईबीपीएस': ['ibps'],
  'एसबीआई': ['sbi'],
  'क्लर्क': ['clerk'],
  'पीओ': ['po'],
  'यूपीएससी': ['upsc'],
  'आईएएस': ['upsc', 'ias'],
  'सिविल': ['upsc', 'civil'],
  'एमपीएससी': ['mpsc'],
  'राज्यसेवा': ['rajyaseva', 'mpsc'],
  'महाराष्ट्र': ['maharashtra'],
  'महाराष्ट्राची': ['maharashtra'],
  'सीटीईटी': ['ctet'],
  'ctet': ['teacher'],
  'ias': ['upsc'],
};

export function searchExams(query: string, category: CategoryFilter = 'All'): ExamPattern[] {
  const q = (query || '').trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return GOVT_EXAMS.filter((exam) => {
    if (category !== 'All' && exam.category !== category) return false;
    if (words.length === 0) return true;
    const haystack = `${exam.name} ${exam.shortName} ${exam.stageName} ${exam.category} ${exam.keywords || ''}`.toLowerCase();
    return words.every((w) => {
      const terms = [w, ...(SEARCH_ALIASES[w] || [])];
      return terms.some((t) => haystack.includes(t));
    });
  });
}

/** Total questions of a spec (sum of section plans). */
export function specTotalQuestions(spec: MockSpec): number {
  return spec.sections.reduce((sum, s) => sum + s.count, 0);
}
