import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { loadEnv } from '@/config/env';
import {
  adminUsers,
  branches,
  diagrams,
  featuredListings,
  pyqPapers,
  pyqSolvedItems,
  questions,
  subjectOfferings,
  subjects,
  teamMembers,
  unitWeightages,
} from '@/db/schema';
import { createDb } from '@/lib/db';

const COMPILER_PHASES_SVG = `<svg viewBox="0 0 720 120" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="1.5">
  <rect x="8" y="34" width="102" height="52" rx="6" />
  <text x="59" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Lexical</text>
  <text x="59" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Analyzer</text>
  <line x1="110" y1="60" x2="128" y2="60" />
  <rect x="128" y="34" width="102" height="52" rx="6" />
  <text x="179" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Syntax</text>
  <text x="179" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Analyzer</text>
  <line x1="230" y1="60" x2="248" y2="60" />
  <rect x="248" y="34" width="102" height="52" rx="6" />
  <text x="299" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Semantic</text>
  <text x="299" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Analyzer</text>
  <line x1="350" y1="60" x2="368" y2="60" />
  <rect x="368" y="34" width="106" height="52" rx="6" />
  <text x="421" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Intermediate</text>
  <text x="421" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Code Gen</text>
  <line x1="474" y1="60" x2="492" y2="60" />
  <rect x="492" y="34" width="102" height="52" rx="6" />
  <text x="543" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Code</text>
  <text x="543" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Optimizer</text>
  <line x1="594" y1="60" x2="612" y2="60" />
  <rect x="612" y="34" width="100" height="52" rx="6" />
  <text x="662" y="57" text-anchor="middle" font-size="11" fill="currentColor" stroke="none">Target</text>
  <text x="662" y="72" text-anchor="middle" font-size="10" fill="currentColor" stroke="none">Code Gen</text>
</svg>`;

const SEED_BRANCHES = [
  {
    slug: 'first-year',
    code: '1ST',
    name: 'First Year (Common)',
    sortOrder: 0,
    isCanonicalFirstYear: true,
  },
  {
    slug: 'cse',
    code: 'CSE',
    name: 'Computer Science & Engineering',
    sortOrder: 1,
    isCanonicalFirstYear: false,
  },
  {
    slug: 'it',
    code: 'IT',
    name: 'Information Technology',
    sortOrder: 2,
    isCanonicalFirstYear: false,
  },
  {
    slug: 'aiml',
    code: 'AIML',
    name: 'Artificial Intelligence & Machine Learning',
    sortOrder: 3,
    isCanonicalFirstYear: false,
  },
  {
    slug: 'ad',
    code: 'AD',
    name: 'Artificial Intelligence & Data Science',
    sortOrder: 4,
    isCanonicalFirstYear: false,
  },
  { slug: 'cy', code: 'CY', name: 'Cyber Security', sortOrder: 5, isCanonicalFirstYear: false },
  {
    slug: 'ece',
    code: 'ECE',
    name: 'Electronics & Communication Engineering',
    sortOrder: 6,
    isCanonicalFirstYear: false,
  },
  {
    slug: 'ex',
    code: 'EX',
    name: 'Electrical & Electronics Engineering',
    sortOrder: 7,
    isCanonicalFirstYear: false,
  },
  {
    slug: 'me',
    code: 'ME',
    name: 'Mechanical Engineering',
    sortOrder: 8,
    isCanonicalFirstYear: false,
  },
  { slug: 'ce', code: 'CE', name: 'Civil Engineering', sortOrder: 9, isCanonicalFirstYear: false },
] as const;

async function main(): Promise<void> {
  const env = loadEnv();
  const db = createDb(env.DATABASE_URL);

  try {
    // 1. Seed all 10 branches idempotently
    for (const branch of SEED_BRANCHES) {
      await db.orm
        .insert(branches)
        .values(branch)
        .onConflictDoUpdate({
          target: branches.slug,
          set: {
            code: branch.code,
            name: branch.name,
            sortOrder: branch.sortOrder,
            isCanonicalFirstYear: branch.isCanonicalFirstYear,
          },
        });
    }

    // 2. Seed founder admin account idempotently
    const seedEmail = env.ADMIN_SEED_EMAIL ?? 'founder@lastoption.in';
    const seedPassword = env.ADMIN_SEED_PASSWORD ?? 'change-me-in-local-env';
    const existingFounder = await db.orm
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(eq(adminUsers.email, seedEmail))
      .limit(1);

    if (existingFounder.length === 0) {
      const passwordHash = await argon2.hash(seedPassword, { type: argon2.argon2id });
      await db.orm.insert(adminUsers).values({
        email: seedEmail,
        name: 'LastOption Founder',
        passwordHash,
        role: 'founder',
        isActive: true,
      });
    }

    const now = new Date();

    // 3. Seed CS-701 Compiler Design
    await db.orm
      .insert(subjects)
      .values({
        slug: 'cs-701',
        code: 'CS-701',
        title: 'Compiler Design',
        canonicalBranchSlug: 'cse',
        canonicalSemester: 7,
        credits: 4,
        schemeTheoryMarks: 70,
        schemeMidSemMarks: 20,
        schemeQuizMarks: 10,
        status: 'published',
        papersChecked: 10,
        repeatRatePercent: 90,
        entitySummary:
          'CS-701 Compiler Design is an RGPV B.Tech CSE 7th Semester core subject covering lexical analysis, parsing techniques, syntax-directed translation, intermediate code generation, and optimization.',
        lastVerifiedAt: now,
        publishedAt: now,
      })
      .onConflictDoNothing({ target: subjects.slug });

    const [cs701] = await db.orm
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.slug, 'cs-701'))
      .limit(1);

    if (cs701) {
      await db.orm
        .insert(subjectOfferings)
        .values({
          subjectId: cs701.id,
          branchSlug: 'cse',
          semester: 7,
          isCanonical: true,
        })
        .onConflictDoNothing();

      const cs701Units = [
        {
          subjectId: cs701.id,
          unitNumber: 1,
          title: 'Introduction to Compiling & Lexical Analysis',
          marksAsked: 28,
          weightPercent: 25,
          repeatPercent: 90,
          estStudyMinutes: 45,
          mstTag: 'MST-1' as const,
          syllabusTopics: [
            'Phases of a compiler',
            'Bootstrapping',
            'Lexical analyzer',
            'Regular expressions',
          ],
          highRepeatTopics: ['Phases of a compiler', 'Input buffering'],
        },
        {
          subjectId: cs701.id,
          unitNumber: 2,
          title: 'Syntax Analysis & Parsing',
          marksAsked: 26,
          weightPercent: 24,
          repeatPercent: 88,
          estStudyMinutes: 60,
          mstTag: 'MST-1' as const,
          syllabusTopics: [
            'LL(1) parsing',
            'FIRST & FOLLOW',
            'SLR / CLR / LALR parsers',
            'Shift-reduce conflicts',
          ],
          highRepeatTopics: ['LL(1) table construction', 'CLR vs LALR'],
        },
        {
          subjectId: cs701.id,
          unitNumber: 3,
          title: 'Syntax Directed Translation & Type Checking',
          marksAsked: 20,
          weightPercent: 18,
          repeatPercent: 72,
          estStudyMinutes: 45,
          mstTag: 'MST-2' as const,
          syllabusTopics: [
            'S-attributed & L-attributed definitions',
            'Type checking',
            'Syntax trees',
          ],
          highRepeatTopics: ['S-attributed vs L-attributed'],
        },
        {
          subjectId: cs701.id,
          unitNumber: 4,
          title: 'Intermediate Code & Runtime Environments',
          marksAsked: 18,
          weightPercent: 16,
          repeatPercent: 70,
          estStudyMinutes: 45,
          mstTag: 'MST-2' as const,
          syllabusTopics: ['Three-address code', 'Quadruples & triples', 'Activation records'],
          highRepeatTopics: ['Three-address code representations'],
        },
        {
          subjectId: cs701.id,
          unitNumber: 5,
          title: 'Code Optimization & Code Generation',
          marksAsked: 18,
          weightPercent: 17,
          repeatPercent: 75,
          estStudyMinutes: 50,
          mstTag: 'End-Sem' as const,
          syllabusTopics: [
            'Basic blocks & flow graphs',
            'DAG representation',
            'Peephole optimization',
          ],
          highRepeatTopics: ['Peephole optimization', 'DAG construction'],
        },
      ];

      for (const unit of cs701Units) {
        await db.orm.insert(unitWeightages).values(unit).onConflictDoNothing();
      }

      const existingCs701Qs = await db.orm
        .select({ id: questions.id })
        .from(questions)
        .where(eq(questions.subjectId, cs701.id))
        .limit(1);

      if (existingCs701Qs.length === 0) {
        const [q1] = await db.orm
          .insert(questions)
          .values([
            {
              subjectId: cs701.id,
              unitNumber: 1,
              marks: 14,
              askedCount: 7,
              estMinutes: 20,
              sessions: ['Dec 2024', 'Jun 2024', 'Dec 2023', 'Jun 2022'],
              questionText:
                'Explain all phases of a compiler with a neat block diagram and trace an expression through each phase.',
              answerPoints: [
                'Lexical analysis converts character stream into tokens.',
                'Syntax analysis builds a parse tree using grammar rules.',
                'Semantic analysis checks types and scope using the symbol table.',
                'Intermediate code generator produces machine-independent three-address code.',
                'Code optimizer removes redundant operations and target code generator emits assembly.',
              ],
              hinglishPoints: [
                'Har phase ka output agle phase ka input hota hai, aur Symbol Table sabke saath shared rehta hai.',
                'Exam me diagram + sample expression trace (position = initial + rate * 60) zaroor banao.',
              ],
              examFormulaOrKey: 'position = initial + rate * 60',
              sortOrder: 1,
            },
            {
              subjectId: cs701.id,
              unitNumber: 2,
              marks: 14,
              askedCount: 6,
              estMinutes: 25,
              sessions: ['Dec 2024', 'Jun 2023', 'Dec 2022'],
              questionText:
                'Differentiate between SLR, CLR, and LALR parsers. Explain why LALR is preferred in practice.',
              answerPoints: [
                'SLR uses FOLLOW sets for reductions and has the fewest states but most conflicts.',
                'CLR tracks exact lookahead symbols per item, giving maximum power but larger tables.',
                'LALR merges CLR states with identical cores, keeping compact table size with strong coverage.',
              ],
              hinglishPoints: ['Power order: LL(1) < SLR(1) < LALR(1) < CLR(1).'],
              sortOrder: 2,
            },
          ])
          .returning({ id: questions.id });

        if (q1) {
          await db.orm.insert(diagrams).values({
            subjectId: cs701.id,
            questionId: q1.id,
            title: 'Phases of a Compiler',
            caption: 'Six sequential compilation phases transforming source code into target code.',
            alt: 'Flowchart showing lexical, syntax, semantic, intermediate code, optimizer, and target code generator phases',
            svgMarkup: COMPILER_PHASES_SVG,
            renderMode: 'themed-svg',
            aspectRatio: '6/1',
            sortOrder: 1,
          });
        }
      }

      await db.orm
        .insert(pyqPapers)
        .values({
          subjectId: cs701.id,
          sessionSlug: 'dec-2024',
          sessionLabel: 'Dec 2024',
          year: 2024,
          paperCode: 'CS-701 (GS)',
          pageImages: [{ pageNumber: 1, alt: 'CS-701 Dec 2024 question paper page 1' }],
          status: 'published',
        })
        .onConflictDoNothing();

      const [dec2024] = await db.orm
        .select({ id: pyqPapers.id })
        .from(pyqPapers)
        .where(eq(pyqPapers.subjectId, cs701.id))
        .limit(1);

      if (dec2024) {
        const existingSolved = await db.orm
          .select({ id: pyqSolvedItems.id })
          .from(pyqSolvedItems)
          .where(eq(pyqSolvedItems.paperId, dec2024.id))
          .limit(1);

        if (existingSolved.length === 0) {
          await db.orm.insert(pyqSolvedItems).values({
            paperId: dec2024.id,
            qNo: 'Q1 (a)',
            unitNumber: 1,
            marks: 7,
            questionText: 'Define bootstrapping and cross-compiler with a T-diagram.',
            solutionSteps: [
              'Bootstrapping writes a compiler for language L using a subset of L itself.',
              'A cross-compiler runs on host machine H and generates code for target machine T.',
              'Illustrate both using standard T-diagram notation (source, target, implementation language).',
            ],
            examTip: 'Always label all three arms of the T-diagram.',
            sortOrder: 1,
          });
        }
      }

      await db.orm
        .insert(featuredListings)
        .values({
          slot: 'popular_now',
          subjectId: cs701.id,
          customBadge: '90% repeat',
          sortOrder: 1,
          isActive: true,
        })
        .onConflictDoNothing();
    }

    // 4. Seed BT-102 Mathematics I (canonical first-year, linked across branches)
    await db.orm
      .insert(subjects)
      .values({
        slug: 'bt-102',
        code: 'BT-102',
        title: 'Mathematics I',
        canonicalBranchSlug: 'first-year',
        canonicalSemester: 1,
        groupTag: 'A',
        credits: 4,
        schemeTheoryMarks: 70,
        schemeMidSemMarks: 20,
        schemeQuizMarks: 10,
        status: 'published',
        papersChecked: 10,
        repeatRatePercent: 92,
        entitySummary:
          'BT-102 Mathematics I is a common RGPV B.Tech 1st Year subject covering calculus, matrices, sequences and series, and multivariable calculus.',
        lastVerifiedAt: now,
        publishedAt: now,
      })
      .onConflictDoNothing({ target: subjects.slug });

    const [bt102] = await db.orm
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.slug, 'bt-102'))
      .limit(1);

    if (bt102) {
      const offeringBranches = ['first-year', 'cse', 'it', 'ece', 'me', 'ce'];
      for (const branchSlug of offeringBranches) {
        await db.orm
          .insert(subjectOfferings)
          .values({
            subjectId: bt102.id,
            branchSlug,
            semester: 1,
            isCanonical: branchSlug === 'first-year',
          })
          .onConflictDoNothing();
      }

      const bt102Units = [
        {
          subjectId: bt102.id,
          unitNumber: 1,
          title: 'Calculus (Single Variable)',
          marksAsked: 28,
          weightPercent: 25,
          repeatPercent: 88,
          estStudyMinutes: 50,
          mstTag: 'MST-1' as const,
          syllabusTopics: [
            "Rolle's & Mean Value Theorem",
            "Taylor's & Maclaurin's series",
            'Curvature',
          ],
          highRepeatTopics: ["Maclaurin's series", 'Radius of curvature'],
        },
        {
          subjectId: bt102.id,
          unitNumber: 2,
          title: 'Matrices & Linear Systems',
          marksAsked: 26,
          weightPercent: 24,
          repeatPercent: 92,
          estStudyMinutes: 55,
          mstTag: 'MST-1' as const,
          syllabusTopics: [
            'Rank of matrix',
            'Cayley-Hamilton theorem',
            'Eigenvalues & eigenvectors',
          ],
          highRepeatTopics: ['Cayley-Hamilton theorem', 'Diagonalization'],
        },
        {
          subjectId: bt102.id,
          unitNumber: 3,
          title: 'Sequences & Series',
          marksAsked: 20,
          weightPercent: 18,
          repeatPercent: 74,
          estStudyMinutes: 45,
          mstTag: 'MST-2' as const,
          syllabusTopics: ['Convergence tests', 'Power series', 'Fourier series'],
          highRepeatTopics: ['Fourier series half-range'],
        },
        {
          subjectId: bt102.id,
          unitNumber: 4,
          title: 'Multivariable Calculus (Differentiation)',
          marksAsked: 18,
          weightPercent: 16,
          repeatPercent: 78,
          estStudyMinutes: 45,
          mstTag: 'MST-2' as const,
          syllabusTopics: [
            'Partial derivatives',
            "Euler's theorem",
            'Maxima & minima',
            'Jacobians',
          ],
          highRepeatTopics: ["Euler's theorem", 'Lagrange multipliers'],
        },
        {
          subjectId: bt102.id,
          unitNumber: 5,
          title: 'Multivariable Calculus (Integration)',
          marksAsked: 18,
          weightPercent: 17,
          repeatPercent: 76,
          estStudyMinutes: 50,
          mstTag: 'End-Sem' as const,
          syllabusTopics: [
            'Double & triple integrals',
            'Change of order',
            'Beta & Gamma functions',
          ],
          highRepeatTopics: ['Change of order of integration', 'Beta-Gamma relation'],
        },
      ];

      for (const unit of bt102Units) {
        await db.orm.insert(unitWeightages).values(unit).onConflictDoNothing();
      }

      await db.orm
        .insert(featuredListings)
        .values({
          slot: 'popular_now',
          subjectId: bt102.id,
          customBadge: '92% repeat',
          sortOrder: 2,
          isActive: true,
        })
        .onConflictDoNothing();
    }

    const defaultTeam = [
      {
        slug: 'saurabh',
        name: 'Saurabh',
        role: 'Founder · Lead Architect & Full-Stack Developer',
        craft: 'Founder',
        ownership:
          'Owns product architecture, the repeat-rank engine, and the full study workspace.',
        bio: 'Started LastOption after watching the same night-before exam panic repeat every semester.',
        photoUrl: null,
        initials: 'S',
        tier: 'core',
        links: {
          github: 'https://github.com/saurabh19304',
          linkedin: null,
          x: null,
          website: null,
        },
        sortOrder: 0,
        isActive: true,
      },
      {
        slug: 'design-lead',
        name: 'Aarav Mehta',
        role: 'Co-founder · Design & Frontend Systems',
        craft: 'Design',
        ownership: 'Owns interface design, typography, motion, and the halftone brand system.',
        bio: 'Turns dense question banks into pages you can actually read at 2 AM.',
        photoUrl: null,
        initials: 'AM',
        tier: 'core',
        links: { github: null, linkedin: null, x: null, website: null },
        sortOrder: 1,
        isActive: true,
      },
      {
        slug: 'content-lead',
        name: 'Riya Verma',
        role: 'Content, Social & Data Manager',
        craft: 'Content',
        ownership: 'Owns PYQ indexing, syllabus mapping, and the social calendar.',
        bio: 'Cross-checks every uploaded paper against the official RGPV pattern.',
        photoUrl: null,
        initials: 'RV',
        tier: 'operations',
        links: { github: null, linkedin: null, x: null, website: null },
        sortOrder: 2,
        isActive: true,
      },
      {
        slug: 'academics-advisor',
        name: 'Kunal Rao',
        role: 'Advisor · Academics & Exam Patterns',
        craft: 'Academics',
        ownership: 'Reviews marking schemes and flags repeat counts that look off.',
        bio: 'Keeps the question tags honest across semesters and branches.',
        photoUrl: null,
        initials: 'KR',
        tier: 'operations',
        links: { github: null, linkedin: null, x: null, website: null },
        sortOrder: 3,
        isActive: true,
      },
      {
        slug: 'community-advisor',
        name: 'Neha Tiwari',
        role: 'Advisor · Student Community & Suggestions',
        craft: 'Community',
        ownership: 'Collects campus feedback and prioritises missing papers and subjects.',
        bio: 'The reason student reports turn into fixes instead of inbox dust.',
        photoUrl: null,
        initials: 'NT',
        tier: 'operations',
        links: { github: null, linkedin: null, x: null, website: null },
        sortOrder: 4,
        isActive: true,
      },
    ];

    for (const member of defaultTeam) {
      await db.orm.insert(teamMembers).values(member).onConflictDoNothing();
    }

    console.log(
      'Seed completed cleanly (10 branches, founder admin, cs-701, bt-102, 5 team members).',
    );
  } finally {
    await db.closeDb();
  }
}

void main();
