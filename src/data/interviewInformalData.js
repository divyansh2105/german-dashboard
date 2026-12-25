export const INTERVIEW_INFORMAL_CATEGORIES = [
  {
    "id": "explain_simply",
    "icon": "🧠",
    "label": "Explain It Simply (Tech & Architecture)",
    "shortLabel": "Explain It Simply",
    "goal": "Explain a technical concept, tool, or past project clearly without getting lost in grammar."
  },
  {
    "id": "hypothetical",
    "icon": "🤔",
    "label": "Hypothetical \"What Would You Do?\" (Konjunktiv II)",
    "shortLabel": "Hypothetical (Konjunktiv II)",
    "goal": "Think on your feet under pressure using würde, wäre, hätte, and könnte naturally."
  },
  {
    "id": "opinion_tradeoff",
    "icon": "⚖️",
    "label": "Opinion & Trade-Off Questions",
    "shortLabel": "Opinion & Trade-Offs",
    "goal": "Weigh pros and cons smoothly using B2 connectors (einerseits … andererseits, obwohl, während)."
  },
  {
    "id": "motivation_fit",
    "icon": "🎯",
    "label": "Motivation, Role Fit & Career Transition",
    "shortLabel": "Motivation & Role Fit",
    "goal": "Connect your background, Master’s studies, and career goals to this company without sounding scripted."
  },
  {
    "id": "warmup_reverse",
    "icon": "☕",
    "label": "Warm-Up Small Talk & Reverse Questions",
    "shortLabel": "Small Talk & Questions",
    "goal": "Sound natural, friendly, and relaxed before and after the hard technical questions."
  }
];

export const INTERVIEW_INFORMAL_QUESTIONS = [
  {
    "id": "es_1",
    "categoryId": "explain_simply",
    "questionDe": "Wie würden Sie einem nicht-technischen Projektmanager erklären, was eine API oder ein Docker-Container macht?",
    "questionEn": "How would you explain to a non-technical project manager what an API or a Docker container does?",
    "focusHint": "Use simple everyday analogies (e.g., waiter/menu for API, shipping container for Docker) and short main clauses.",
    "starterChunks": [
      "Stellen Sie sich vor, dass …",
      "Im Grunde genommen ist …",
      "Das sorgt dafür, dass …"
    ],
    "starHooks": [
      "MTree: Docker onboarding 5–6h → 30 min",
      "MogoTrade / Upland: REST vs SNS/SQS APIs"
    ]
  },
  {
    "id": "es_2",
    "categoryId": "explain_simply",
    "questionDe": "Warum haben Sie in Ihrem letzten Projekt genau diesen Tech-Stack gewählt?",
    "questionEn": "Why did you choose that exact tech stack in your last project?",
    "focusHint": "Connect requirements to concrete benefits (speed, maintainability, team familiarity) using weil / deshalb.",
    "starterChunks": [
      "Wir haben uns für … entschieden, weil …",
      "Aus technischer Sicht war … sinnvoll.",
      "Ein großer Vorteil war, dass …"
    ],
    "starHooks": [
      "P&G AskArchie: LangChain + Gemini Vision + Python",
      "Upland: TypeScript, Node.js, AWS SNS/SQS, Next.js"
    ]
  },
  {
    "id": "es_3",
    "categoryId": "explain_simply",
    "questionDe": "Was ist der Unterschied zwischen REST und GraphQL – und wann würden Sie was einsetzen?",
    "questionEn": "What is the difference between REST and GraphQL – and when would you use which?",
    "focusHint": "Contrast both clearly with während or im Gegensatz zu, and give a real use case.",
    "starterChunks": [
      "Der Hauptunterschied liegt darin, dass …",
      "Während REST …, bietet GraphQL …",
      "Ich würde … einsetzen, wenn …"
    ],
    "starHooks": [
      "MTree: GraphQL + DataLoader → -60% payload, -$12K/yr egress",
      "Upland: Multi-product GraphQL co-residency"
    ]
  },
  {
    "id": "es_4",
    "categoryId": "explain_simply",
    "questionDe": "Wie funktioniert Caching mit Redis, und welche Risiken muss man dabei beachten?",
    "questionEn": "How does caching with Redis work, and what risks do you have to watch out for?",
    "focusHint": "Explain fast in-memory lookup vs. database, then mention stale data or invalidation.",
    "starterChunks": [
      "Kurz gesagt speichert Redis …",
      "Dadurch wird die Datenbank entlastet.",
      "Man muss jedoch darauf achten, dass …"
    ],
    "starHooks": [
      "MogoTrade: QuoteMedia outage → Redis fallback (isStale: true) before 9:30 open",
      "MogoTrade: Redis Redlock ~2–3ms overhead"
    ]
  },
  {
    "id": "es_5",
    "categoryId": "explain_simply",
    "questionDe": "Was bedeutet „asynchron“ oder „ereignisgesteuert“ in einer Backend-Architektur – ganz einfach erklärt?",
    "questionEn": "What does \"asynchronous\" or \"event-driven\" mean in a backend architecture – explained simply?",
    "focusHint": "Contrast waiting on the phone (synchronous) vs. dropping a letter in a queue (asynchronous).",
    "starterChunks": [
      "Bei einer synchronen Anfrage muss …",
      "Im Gegensatz dazu legt eine Queue …",
      "Das verhindert, dass das System …"
    ],
    "starHooks": [
      "Upland: SNS/SQS PoC (500–1000 reqs, 5s delay + 500s) → 202 Accepted vs REST crash",
      "MogoTrade: 6x active user scale via Lambda + SQS"
    ]
  },
  {
    "id": "es_6",
    "categoryId": "explain_simply",
    "questionDe": "Können Sie einem Kollegen aus dem Produktteam erklären, was Idempotenz bei Zahlungen oder Buchungen bedeutet?",
    "questionEn": "Can you explain to a product teammate what idempotency means for payments or ledger postings?",
    "focusHint": "Explain the double-click / re-upload problem and how one key prevents duplicate effects.",
    "starterChunks": [
      "Idempotenz bedeutet einfach, dass …",
      "Selbst wenn jemand zweimal klickt, …",
      "Auf diese Weise verhindern wir …"
    ],
    "starHooks": [
      "MogoTrade Transfer-Ins: idempotency key (account_id + clearing_date + batch_id)",
      "PostgreSQL unique constraint averted duplicate FinOps upload"
    ]
  },
  {
    "id": "es_7",
    "categoryId": "explain_simply",
    "questionDe": "Was ist der Unterschied zwischen Server-Side Rendering (SSR) und Client-Side Rendering (CSR) im Alltag für den Nutzer?",
    "questionEn": "What is the difference between SSR and CSR in everyday terms for the user?",
    "focusHint": "Focus on who builds the HTML and how fast the user sees content on screen.",
    "starterChunks": [
      "Bei CSR lädt zuerst der Browser …",
      "Bei SSR bereitet der Server … vor.",
      "Für den Nutzer bedeutet das …"
    ],
    "starHooks": [
      "Upland Admin Dashboard: CSR → Next.js SSR cut First Contentful Paint by 50%",
      "SAP C4C: React lazy loading -45% load time, -30% bundle"
    ]
  },
  {
    "id": "es_8",
    "categoryId": "explain_simply",
    "questionDe": "Was macht eigentlich ein Agentic-AI-System anders als ein normaler Chatbot?",
    "questionEn": "What does an Agentic AI system actually do differently from a normal chatbot?",
    "focusHint": "Highlight tool use, reasoning steps, and autonomous actions vs. simple Q&A.",
    "starterChunks": [
      "Ein normaler Chatbot antwortet nur …",
      "Ein Agent hingegen kann selbst …",
      "Zum Beispiel greift er auf … zu."
    ],
    "starHooks": [
      "P&G AskArchie: ReAct loops + python-pptx/Gemini Vision vs static RAG",
      "+40% retrieval accuracy, -25% architect overhead"
    ]
  },
  {
    "id": "es_9",
    "categoryId": "explain_simply",
    "questionDe": "Warum ist eine gute Datenbank-Indizierung manchmal wichtiger als schnellere Server-Hardware?",
    "questionEn": "Why is good database indexing sometimes more important than faster server hardware?",
    "focusHint": "Use a book index analogy vs. reading every page (full table scan).",
    "starterChunks": [
      "Ohne Index muss die Datenbank …",
      "Das ist wie ein Buch ohne …",
      "Mit einem passenden Index findet man …"
    ],
    "starHooks": [
      "MogoTrade: PostgreSQL indexing + Node.js data layer → +30% faster endpoints",
      "MogoTrade: Redlock avoided heavy DB row-lock contention"
    ]
  },
  {
    "id": "es_10",
    "categoryId": "explain_simply",
    "questionDe": "Was genau macht eine CI/CD-Pipeline, und warum spart sie einem Team so viel Zeit?",
    "questionEn": "What exactly does a CI/CD pipeline do, and why does it save a team so much time?",
    "focusHint": "Walk through commit → automated test → build → deploy in 3 clear steps.",
    "starterChunks": [
      "Sobald jemand Code hochlädt, …",
      "Automatisch werden dann … ausgeführt.",
      "Dadurch vermeiden wir manuelle Fehler."
    ],
    "starHooks": [
      "Upland: Deployment time cut from 45 → 5 minutes",
      "Upland: Standardized PR code review guidelines"
    ]
  },
  {
    "id": "hyp_1",
    "categoryId": "hypothetical",
    "questionDe": "Stellen Sie sich vor, kurz vor dem Release taucht ein kritischer Bug auf. Wie gehen Sie vor?",
    "questionEn": "Imagine a critical bug shows up right before a release. How do you proceed?",
    "focusHint": "Use Konjunktiv II (würde, könnte, müsste) + clear triage steps: reproduce, assess impact, communicate, fix or rollback.",
    "starterChunks": [
      "Als Erstes würde ich prüfen, …",
      "Wenn der Bug kritisch wäre, müsste man …",
      "Parallel dazu würde ich das Team informieren."
    ],
    "starHooks": [
      "MogoTrade: 9:00 AM QuoteMedia 504s → Redis fallback live by 9:18 AM (before 9:30 bell)",
      "MTree: Binary-search + conditional breakpoint isolated segfault at line 742"
    ]
  },
  {
    "id": "hyp_2",
    "categoryId": "hypothetical",
    "questionDe": "Was würden Sie tun, wenn die Anforderungen im Ticket unklar sind und der Product Owner im Urlaub ist?",
    "questionEn": "What would you do if the ticket requirements are unclear and the Product Owner is on vacation?",
    "focusHint": "Show proactivity: check existing docs/PRs, ask teammates/designers, propose assumptions, start on unblocked parts.",
    "starterChunks": [
      "Zuerst würde ich nachsehen, ob …",
      "Falls niemand Bescheid wüsste, würde ich …",
      "So könnte ich trotzdem schon …"
    ],
    "starHooks": [
      "P&G AskArchie: 3-week SharePoint block → mock Graph API contracts + GitHub integration first",
      "P&G: Telemetry flywheel (thumbs up/down) turned vague requests into roadmap"
    ]
  },
  {
    "id": "hyp_3",
    "categoryId": "hypothetical",
    "questionDe": "Wie würden Sie reagieren, wenn ein Kollege im Code Review Ihren Ansatz komplett kritisiert?",
    "questionEn": "How would you react if a colleague completely criticized your approach in a code review?",
    "focusHint": "Stay calm and objective: ask for specific reasons, separate ego from code, compare with data/PoC if needed.",
    "starterChunks": [
      "Ich würde versuchen, ruhig zu bleiben und …",
      "Ich würde konkret nachfragen, warum …",
      "Wenn sein Argument besser wäre, würde ich …"
    ],
    "starHooks": [
      "Upland: Built weekend SNS/SQS PoC with latency/error charts to resolve disagreement objectively",
      "MTree: Convinced lead on adm-zip streaming via memory proof"
    ]
  },
  {
    "id": "hyp_4",
    "categoryId": "hypothetical",
    "questionDe": "Was würden Sie machen, wenn ein externer API-Anbieter montags um 9 Uhr plötzlich nur noch Timeouts liefert?",
    "questionEn": "What would you do if an external API provider suddenly only returned timeouts on Monday at 9 a.m.?",
    "focusHint": "Mention checking logs/status, graceful degradation / cache fallback, circuit breaker, and communicating status.",
    "starterChunks": [
      "Ich würde zuerst in den Logs prüfen, …",
      "Um die Nutzer zu schützen, würde ich …",
      "Langfristig bräuchten wir dafür einen …"
    ],
    "starHooks": [
      "MogoTrade: QuoteMedia daily 9:00–9:15 re-index outage → permanent Redis circuit breaker"
    ]
  },
  {
    "id": "hyp_5",
    "categoryId": "hypothetical",
    "questionDe": "Angenommen, Sie merken am Freitagabend, dass Sie zwei Tage lang in eine falsche Richtung programmiert haben. Was wäre Ihr nächster Schritt?",
    "questionEn": "Suppose you realize on Friday evening that you coded in the wrong direction for two days. What would be your next step?",
    "focusHint": "Practice honest escalation and sunk-cost awareness with hätte/wäre/würde.",
    "starterChunks": [
      "Auch wenn es ärgerlich wäre, würde ich …",
      "Ich würde sofort transparent machen, dass …",
      "Besser wäre es, früh gegenzusteuern."
    ],
    "starHooks": [
      "MTree: 3 days solo on CentOS CMake → 24-Hour Escalation Rule + Verify-First checklist"
    ]
  },
  {
    "id": "hyp_6",
    "categoryId": "hypothetical",
    "questionDe": "Wie würden Sie vorgehen, wenn eine Datenbankabfrage in Produktion plötzlich zehn Sekunden dauert?",
    "questionEn": "How would you proceed if a database query in production suddenly took ten seconds?",
    "focusHint": "Mention EXPLAIN ANALYZE, checking indexes, lock contention, or caching.",
    "starterChunks": [
      "Ich würde mir zuerst den Ausführungsplan ansehen.",
      "Es könnte daran liegen, dass …",
      "Danach würde ich testen, ob ein Index …"
    ],
    "starHooks": [
      "MogoTrade: +30% endpoint speedup via PostgreSQL indexing + backend stock graph caching"
    ]
  },
  {
    "id": "hyp_7",
    "categoryId": "hypothetical",
    "questionDe": "Was würden Sie tun, wenn ein neues KI-Tool Ihnen Code vorschlägt, der zwar funktioniert, aber schwer lesbar ist?",
    "questionEn": "What would you do if an AI tool suggested code that works, but is hard to read?",
    "focusHint": "Emphasize ownership: never ship unreviewed AI code; refactor and add tests.",
    "starterChunks": [
      "Ich würde den Code auf keinen Fall einfach …",
      "Stattdessen würde ich ihn erst …",
      "Am Ende trage ich die Verantwortung dafür."
    ],
    "starHooks": [
      "Daily AI workflow: Copilot/Cursor for boilerplate & edge-case tests, LLM as 2nd reviewer, manual check for race conditions"
    ]
  },
  {
    "id": "hyp_8",
    "categoryId": "hypothetical",
    "questionDe": "Stellen Sie sich vor, ein neuer Junior-Entwickler kommt ins Team und traut sich kaum, Fragen zu stellen. Wie würden Sie helfen?",
    "questionEn": "Imagine a new junior developer joins the team and barely dares to ask questions. How would you help?",
    "focusHint": "Describe psychological safety, short pairing sessions, and encouraging docs updates.",
    "starterChunks": [
      "Ich würde aktiv auf ihn zugehen und …",
      "Durch regelmäßiges Pair Programming würde …",
      "Wichtig wäre mir, dass er merkt, …"
    ],
    "starHooks": [
      "Upland: 1-month Watch → Pair → Lead mentoring + CloudWatch logs + wiki updates"
    ]
  },
  {
    "id": "hyp_9",
    "categoryId": "hypothetical",
    "questionDe": "Was würden Sie vorschlagen, wenn das Management ein Feature in einer Woche will, aber die saubere Lösung drei Wochen bräuchte?",
    "questionEn": "What would you propose if management wanted a feature in one week, but the clean solution needed three weeks?",
    "focusHint": "Propose MVP / phased scope while protecting non-negotiables (security, data integrity).",
    "starterChunks": [
      "Ich würde ehrlich erklären, welche Risiken …",
      "Ein guter Kompromiss wäre, zunächst …",
      "Bei Datenintegrität dürfte man aber nicht …"
    ],
    "starHooks": [
      "MogoTrade Transfer-Ins: Kept manual CSV UI, negotiated 3-day buffer for idempotency & atomic batching"
    ]
  },
  {
    "id": "hyp_10",
    "categoryId": "hypothetical",
    "questionDe": "Wenn Sie ein älteres Legacy-System übernehmen müssten, womit würden Sie in der ersten Woche anfangen?",
    "questionEn": "If you had to take over an older legacy system, what would you start with in the first week?",
    "focusHint": "Mention reading logs/monitoring, mapping critical flows, writing smoke tests before refactoring.",
    "starterChunks": [
      "In der ersten Woche würde ich nichts sofort …",
      "Zuerst würde ich verstehen wollen, wie …",
      "Bevor ich etwas ändere, bräuchte ich …"
    ],
    "starHooks": [
      "MTree: Refactored 1,000+ line monolithic Python parser into SRP helpers + unit tests"
    ]
  },
  {
    "id": "op_1",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Wie stehen Sie zu KI-Tools wie GitHub Copilot im Arbeitsalltag – eher Chance oder Risiko?",
    "questionEn": "What is your view on AI tools like GitHub Copilot in daily work – more of an opportunity or a risk?",
    "focusHint": "Use einerseits … andererseits: faster boilerplate/tests vs. blind trust, security, and subtle bugs.",
    "starterChunks": [
      "Einerseits sparen solche Tools enorm viel Zeit, …",
      "Andererseits besteht das Risiko, dass …",
      "Deshalb nutze ich KI vor allem für …"
    ],
    "starHooks": [
      "Copilot/Cursor for tests & regex + manual check for unclosed listeners / race conditions"
    ]
  },
  {
    "id": "op_2",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Was ist Ihnen wichtiger: schneller Code oder 100 % Testabdeckung – und warum?",
    "questionEn": "What is more important to you: fast code or 100% test coverage – and why?",
    "focusHint": "Aim for a balanced engineering answer: pragmatic speed for prototypes, high coverage for critical paths.",
    "starterChunks": [
      "Meiner Meinung nach kommt es darauf an, …",
      "Obwohl Tests Zeit kosten, schützen sie …",
      "Bei kritischen Finanz- oder Auth-Flows …"
    ],
    "starHooks": [
      "Zero compromise on financial idempotency/security; pragmatic speed on UI/prototypes"
    ]
  },
  {
    "id": "op_3",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Arbeiten Sie lieber im Büro, hybrid oder komplett remote?",
    "questionEn": "Do you prefer working in the office, hybrid, or fully remote?",
    "focusHint": "Weigh deep focus at home vs. spontaneous collaboration/onboarding in the office.",
    "starterChunks": [
      "Für mich funktioniert ein hybrides Modell am besten, …",
      "Im Homeoffice kann ich …",
      "Gleichzeitig schätze ich im Büro den direkten Austausch."
    ],
    "starHooks": []
  },
  {
    "id": "op_4",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Monolith oder Microservices – was würden Sie für ein mittelgroßes Team bevorzugen?",
    "questionEn": "Monolith or microservices – what would you prefer for a medium-sized team?",
    "focusHint": "Discuss operational complexity vs. independent scaling using während / allerdings.",
    "starterChunks": [
      "Viele Teams starten zu früh mit Microservices, …",
      "Ein modularer Monolith hat den Vorteil, dass …",
      "Microservices lohnen sich erst, wenn …"
    ],
    "starHooks": [
      "MogoTrade: Event-driven Lambda/SQS microservices for 6x scale vs Upland multi-product co-residency"
    ]
  },
  {
    "id": "op_5",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Wie viel Dokumentation ist in einem agilen Team wirklich sinnvoll?",
    "questionEn": "How much documentation is actually sensible in an agile team?",
    "focusHint": "Focus on \"why\" decisions (ADRs) and onboarding guides rather than commenting obvious code.",
    "starterChunks": [
      "Zu viel Dokumentation veraltet schnell, während …",
      "Besonders wertvoll finde ich …",
      "Wichtig ist, dass neue Kollegen …"
    ],
    "starHooks": [
      "MTree: Automated Docker + onboarding guide (5h→30m) & VR-Forces checklist"
    ]
  },
  {
    "id": "op_6",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Sollte ein Entwickler eher Generalist (Full-Stack) oder Spezialist (nur Backend/Frontend) sein?",
    "questionEn": "Should a developer be more of a generalist (full-stack) or a specialist (backend/frontend only)?",
    "focusHint": "Mention T-shaped skills: deep expertise in one area + ability to help across the stack.",
    "starterChunks": [
      "Ich halte eine Mischung für ideal: …",
      "Wenn man den ganzen Stack versteht, …",
      "Trotzdem braucht jedes Team auch …"
    ],
    "starHooks": []
  },
  {
    "id": "op_7",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Wann ist technische Schuld (Technical Debt) in Ordnung, und wann wird sie gefährlich?",
    "questionEn": "When is technical debt okay, and when does it become dangerous?",
    "focusHint": "Use the financial debt metaphor: deliberate short-term trade-off vs. ignoring core data integrity.",
    "starterChunks": [
      "Technische Schuld ist wie ein Kredit: …",
      "Für ein schnelles Experiment ist das okay, …",
      "Gefährlich wird es erst, wenn …"
    ],
    "starHooks": [
      "MogoTrade: Technical debt = financial debt; 3-day idempotency guardrail saved manual reversals"
    ]
  },
  {
    "id": "op_8",
    "categoryId": "opinion_tradeoff",
    "questionDe": "TypeScript oder reines JavaScript – lohnt sich der zusätzliche Aufwand bei kleinen Projekten?",
    "questionEn": "TypeScript or plain JavaScript – is the extra effort worth it for small projects?",
    "focusHint": "Highlight compile-time safety, IDE autocomplete, and refactoring confidence.",
    "starterChunks": [
      "Selbst bei kleineren Projekten bevorzuge ich TypeScript, …",
      "Zwar braucht man am Anfang etwas mehr Setup, …",
      "Spätestens beim Refactoring merkt man, …"
    ],
    "starHooks": []
  },
  {
    "id": "op_9",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Was macht ein wirklich gutes Code Review aus – und was nervt Sie bei Reviews?",
    "questionEn": "What makes a really good code review – and what annoys you in reviews?",
    "focusHint": "Contrast constructive architectural feedback vs. nitpicking formatting that a linter should handle.",
    "starterChunks": [
      "Ein gutes Code Review konzentriert sich auf …",
      "Stilfragen sollte lieber ein Linter klären, …",
      "Wichtig finde ich außerdem einen respektvollen Ton."
    ],
    "starHooks": [
      "Upland: Led code review standards initiative; MTree: cleared PR backlog before release"
    ]
  },
  {
    "id": "op_10",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Wie wichtig ist Ihnen eine strenge Trennung zwischen Arbeit und Privatleben (Work-Life-Balance)?",
    "questionEn": "How important is a strict separation between work and private life (work-life balance) to you?",
    "focusHint": "Connect sustainable productivity and avoiding burnout to German work culture.",
    "starterChunks": [
      "Mir ist eine gesunde Work-Life-Balance sehr wichtig, …",
      "Wenn man sich gut erholt, arbeitet man …",
      "Natürlich gibt es vor Releases Ausnahmen, aber …"
    ],
    "starHooks": [
      "SAP: Appreciated German colleagues’ diligence & respect for work-life balance"
    ]
  },
  {
    "id": "mot_1",
    "categoryId": "motivation_fit",
    "questionDe": "Warum möchten Sie genau bei uns arbeiten und nicht bei einem großen Konzern oder einem reinen Start-up?",
    "questionEn": "Why do you want to work specifically with us rather than a huge enterprise or a pure start-up?",
    "focusHint": "Compare your SAP enterprise experience vs. fast-paced start-ups, and bridge to what this company offers.",
    "starterChunks": [
      "Ich habe sowohl bei SAP als auch in Start-ups gearbeitet.",
      "Bei Ihnen reizt mich besonders die Kombination aus …",
      "Hier kann ich direkt Wirkung zeigen und …"
    ],
    "starHooks": [
      "Enterprise: SAP (C4C) | Fast-paced: MogoTrade, MTree, Upland (Top 15/1000+ award) | P&G internship"
    ]
  },
  {
    "id": "mot_2",
    "categoryId": "motivation_fit",
    "questionDe": "Was hat Sie an unserer Stellenanzeige besonders angesprochen?",
    "questionEn": "What particularly appealed to you about our job posting?",
    "focusHint": "Pick 2 concrete things: tech stack (TypeScript/Node/React/Cloud/AI) + product impact or team culture.",
    "starterChunks": [
      "Besonders angesprochen hat mich, dass Sie …",
      "Das passt sehr gut zu meiner Erfahrung mit …",
      "Außerdem finde ich Ihr Produkt spannend, weil …"
    ],
    "starHooks": [
      "4+ yrs TypeScript, Node.js, React, Java, AWS + Agentic AI (LangChain/Gemini)"
    ]
  },
  {
    "id": "mot_3",
    "categoryId": "motivation_fit",
    "questionDe": "Wo sehen Sie aktuell noch Ihre größte Lernkurve für diese Position?",
    "questionEn": "Where do you currently see your biggest learning curve for this position?",
    "focusHint": "Be honest without underselling yourself (e.g., deeper German business communication or specific domain/infra scale).",
    "starterChunks": [
      "Technisch fühle ich mich im Stack sehr sicher, aber …",
      "Gleichzeitig möchte ich mich noch tiefer in … einarbeiten.",
      "Ich lerne sehr schnell, indem ich …"
    ],
    "starHooks": []
  },
  {
    "id": "mot_4",
    "categoryId": "motivation_fit",
    "questionDe": "Warum haben Sie sich entschieden, für Ihren Master nach Deutschland zu kommen?",
    "questionEn": "Why did you decide to come to Germany for your Master’s degree?",
    "focusHint": "Mention practical university education, positive SAP colleague experience, and Germany’s tech ecosystem.",
    "starterChunks": [
      "Der Hauptgrund war die praxisnahe Ausbildung …",
      "Schon bei SAP habe ich gerne mit deutschen Kollegen …",
      "Deutschland bietet langfristig tolle Perspektiven in …"
    ],
    "starHooks": [
      "Hochschule Fulda practical Master’s + thesis on AI-agent vs human cyberattacks + SAP experience"
    ]
  },
  {
    "id": "mot_5",
    "categoryId": "motivation_fit",
    "questionDe": "Erzählen Sie kurz in zwei Minuten über sich und Ihren bisherigen Werdegang.",
    "questionEn": "Tell us briefly in two minutes about yourself and your career path so far.",
    "focusHint": "Keep it crisp: 4+ yrs experience → Upland/Mogo/SAP → P&G AI internship → Hochschule Fulda Master’s.",
    "starterChunks": [
      "Ich bin Softwareentwickler mit über vier Jahren Erfahrung …",
      "Vor meinem Master habe ich …",
      "Zuletzt habe ich bei P&G … und schließe jetzt …"
    ],
    "starHooks": [
      "4+ yrs SWE → Upland (45→5m, Top Performer) → SAP → MogoTrade → P&G (-25% overhead) → Fulda MSc"
    ]
  },
  {
    "id": "mot_6",
    "categoryId": "motivation_fit",
    "questionDe": "Wie wichtig ist Ihnen die Arbeitssprache im Team – fühlen Sie sich auch auf Deutsch im Alltag wohl?",
    "questionEn": "How important is the team working language to you – do you also feel comfortable in German day-to-day?",
    "focusHint": "Be authentic: strong technical English, actively improving B1/B2 German every day and eager to use it.",
    "starterChunks": [
      "Im technischen Bereich kommuniziere ich sehr sicher auf Englisch.",
      "Gleichzeitig verbessere ich mein Deutsch aktiv jeden Tag.",
      "Ich freue mich über Teams, in denen ich …"
    ],
    "starHooks": []
  },
  {
    "id": "mot_7",
    "categoryId": "motivation_fit",
    "questionDe": "Was motiviert Sie als Entwickler am meisten an einem neuen Projekt?",
    "questionEn": "What motivates you most as a developer about a new project?",
    "focusHint": "Focus on measurable user impact, solving tricky architectural bottlenecks, and learning new tools.",
    "starterChunks": [
      "Mich motiviert am meisten, wenn meine Arbeit …",
      "Besonders spannend finde ich es, wenn …",
      "Es gibt mir Energie, konkrete Zahlen wie … zu verbessern."
    ],
    "starHooks": []
  },
  {
    "id": "mot_8",
    "categoryId": "motivation_fit",
    "questionDe": "Welche Rolle übernehmen Sie normalerweise in einem Entwicklerteam?",
    "questionEn": "What role do you usually take in a development team?",
    "focusHint": "Highlight ownership, bridging frontend/backend, mentoring, and data-driven discussions.",
    "starterChunks": [
      "Ich sehe mich als zuverlässigen Full-Stack-Ansprechpartner.",
      "Ich übernehme gerne Verantwortung für …",
      "Außerdem unterstütze ich neue Kollegen gern beim …"
    ],
    "starHooks": [
      "Full-stack ownership, cross-functional FinOps collaboration, Watch-Pair-Lead mentoring"
    ]
  },
  {
    "id": "mot_9",
    "categoryId": "motivation_fit",
    "questionDe": "Wo sehen Sie sich beruflich in den nächsten zwei bis drei Jahren?",
    "questionEn": "Where do you see yourself professionally in the next two to three years?",
    "focusHint": "Show steady growth: Senior Engineer, deeper system architecture / AI engineering, mentoring juniors.",
    "starterChunks": [
      "In den nächsten Jahren möchte ich mich zu … entwickeln.",
      "Ich würde gern mehr Verantwortung für Architektur …",
      "Wichtig ist mir, langfristig in einem Team zu wachsen."
    ],
    "starHooks": []
  },
  {
    "id": "mot_10",
    "categoryId": "motivation_fit",
    "questionDe": "Warum wechseln Sie jetzt nach dem Praktikum und der Masterarbeit in eine Festanstellung?",
    "questionEn": "Why are you transitioning now into a permanent full-time role after your internship and thesis?",
    "focusHint": "Connect wrapping up the Fulda thesis with wanting long-term product ownership.",
    "starterChunks": [
      "Meine Masterarbeit steht kurz vor dem Abschluss.",
      "Nach dem Praktikum bei P&G möchte ich wieder …",
      "Ich freue mich darauf, ein Produkt langfristig mitzugestalten."
    ],
    "starHooks": []
  },
  {
    "id": "wu_1",
    "categoryId": "warmup_reverse",
    "questionDe": "Hallo! Schön, dass es geklappt hat – wie war Ihre Anreise heute, oder wie läuft Ihre Woche bisher?",
    "questionEn": "Hello! Glad it worked out – how was your commute today, or how is your week going so far?",
    "focusHint": "Keep it warm, natural, and brief (2–3 sentences), then bounce a friendly question back.",
    "starterChunks": [
      "Danke, die Anreise lief zum Glück ganz entspannt!",
      "Meine Woche war bisher ziemlich produktiv, weil …",
      "Wie läuft die Woche bei Ihnen im Team?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_2",
    "categoryId": "warmup_reverse",
    "questionDe": "Haben Sie sich schon ein bisschen über unser Unternehmen informiert – was war Ihr erster Eindruck?",
    "questionEn": "Have you already read a bit about our company – what was your first impression?",
    "focusHint": "Sound genuinely curious and mention one concrete thing you noticed (product, engineering blog, mission).",
    "starterChunks": [
      "Ja, ich habe mir Ihre Website und … angesehen.",
      "Mein erster Eindruck war sehr positiv, vor allem …",
      "Ich bin gespannt zu hören, wie … intern läuft."
    ],
    "starHooks": []
  },
  {
    "id": "wu_3",
    "categoryId": "warmup_reverse",
    "questionDe": "Wie genießen Sie eigentlich das Leben hier in Deutschland – was machen Sie gern außerhalb der Arbeit?",
    "questionEn": "How are you enjoying life here in Germany – what do you like doing outside of work?",
    "focusHint": "Keep it relatable and relaxed (sports, cooking, exploring cities, learning German).",
    "starterChunks": [
      "Mir gefällt es hier sehr gut, besonders …",
      "In meiner Freizeit versuche ich oft …",
      "Am Wochenende erkunde ich gern …"
    ],
    "starHooks": []
  },
  {
    "id": "wu_4",
    "categoryId": "warmup_reverse",
    "questionDe": "Wir sind fast am Ende – haben Sie noch Fragen an uns?",
    "questionEn": "We are almost at the end – do you still have questions for us?",
    "focusHint": "Practice asking 2–3 sharp reverse questions about team structure, deployment/CI, or onboarding.",
    "starterChunks": [
      "Ja, sehr gern! Mich würde interessieren, wie …",
      "Wie sieht bei Ihnen ein typischer Deployment-Prozess aus?",
      "Was wäre in den ersten 90 Tagen mein wichtigstes Ziel?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_5",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Wie sieht bei Ihnen die Einarbeitung (Onboarding) in den ersten Monaten aus?",
    "questionEn": "Ask the interviewer: What does onboarding look like in the first few months on your team?",
    "focusHint": "Phrase a polite, confident reverse question using könnten / würde / wie läuft.",
    "starterChunks": [
      "Mich würde interessieren, wie das Onboarding … abläuft.",
      "Gibt es bei Ihnen einen festen Buddy oder …?",
      "Wann übernimmt man typischerweise das erste eigene Ticket?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_6",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Wie sieht der Tech-Alltag zwischen Frontend, Backend und Code Reviews bei Ihnen aus?",
    "questionEn": "Ask the interviewer: What does day-to-day tech work look like across frontend, backend, and code reviews?",
    "focusHint": "Sound collaborative and interested in engineering culture.",
    "starterChunks": [
      "Wie ist die Zusammenarbeit zwischen Frontend und Backend organisiert?",
      "Wie gehen Sie im Team mit Code Reviews und Testing um?",
      "Nutzen Sie KI-Tools bereits aktiv im Workflow?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_7",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Was ist aktuell die größte technische Herausforderung für das Team in den nächsten 6 Monaten?",
    "questionEn": "Ask the interviewer: What is currently the biggest technical challenge for the team over the next 6 months?",
    "focusHint": "Great senior-sounding reverse question that shows you care about impact.",
    "starterChunks": [
      "Was ist aktuell die größte technische Herausforderung für Ihr Team?",
      "Woran arbeitet das Team in den nächsten Monaten besonders?",
      "Wo könnte ich Ihrer Meinung nach am schnellsten helfen?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_8",
    "categoryId": "warmup_reverse",
    "questionDe": "Der Interviewer fragt zwischendurch: „Können Sie mich gut hören und sehen, oder hakt die Verbindung?“",
    "questionEn": "The interviewer asks mid-call: \"Can you hear and see me clearly, or is the connection lagging?\"",
    "focusHint": "Quick, natural video-call small talk response.",
    "starterChunks": [
      "Ja, ich kann Sie laut und deutlich verstehen!",
      "Das Bild ist klar, alles funktioniert einwandfrei.",
      "Falls es gleich kurz hakt, schalte ich kurz …"
    ],
    "starHooks": []
  },
  {
    "id": "wu_9",
    "categoryId": "warmup_reverse",
    "questionDe": "Wie verabschieden Sie sich professionell und freundlich nach einem guten Gespräch?",
    "questionEn": "How do you say goodbye professionally and warmly after a good conversation?",
    "focusHint": "Thank them for their time, express enthusiasm, and mention looking forward to next steps.",
    "starterChunks": [
      "Vielen Dank für das angenehme Gespräch und Ihre Zeit!",
      "Das hat mein Interesse an der Stelle noch verstärkt.",
      "Ich freue mich auf Ihre Rückmeldung – einen schönen Tag noch!"
    ],
    "starHooks": []
  },
  {
    "id": "wu_10",
    "categoryId": "warmup_reverse",
    "questionDe": "Der Interviewer fragt: „Wann könnten Sie frühestens starten, und wie sieht es mit Ihrem Visum bzw. der Arbeitserlaubnis aus?“",
    "questionEn": "The interviewer asks: \"What is your earliest possible start date, and what is your visa/work permit status?\"",
    "focusHint": "Answer clearly, concisely, and reassuringly in 2–3 sentences.",
    "starterChunks": [
      "Ich schließe meine Masterarbeit bald ab und könnte ab … starten.",
      "Mit meiner Arbeitserlaubnis ist alles geregelt, …",
      "Bei Bedarf bin ich beim Startdatum auch flexibel."
    ],
    "starHooks": []
  },
  {
    "id": "es_11",
    "categoryId": "explain_simply",
    "questionDe": "Wie würden Sie jemandem ohne Tech-Hintergrund den Unterschied zwischen Session-Login und JWT-Tokens erklären?",
    "questionEn": "How would you explain to someone without a tech background the difference between session login and JWT tokens?",
    "focusHint": "Use an analogy (coat-check ticket vs stamped wristband/passport) and keep sentences short.",
    "starterChunks": [
      "Der einfachste Vergleich ist …",
      "Bei einer Session speichert der Server …, während …",
      "Das hat den Vorteil, dass …"
    ],
    "starHooks": []
  },
  {
    "id": "es_12",
    "categoryId": "explain_simply",
    "questionDe": "Was ist Rate Limiting, und warum braucht eine öffentliche API das unbedingt?",
    "questionEn": "What is rate limiting, and why does a public API definitely need it?",
    "focusHint": "Explain both abuse protection and keeping the service fair and stable for everyone.",
    "starterChunks": [
      "Rate Limiting sorgt dafür, dass …",
      "Ohne diese Grenze könnte …",
      "So bleibt das System auch bei hoher Last stabil."
    ],
    "starHooks": [
      "MogoTrade: 6x active user scale & API stability"
    ]
  },
  {
    "id": "es_13",
    "categoryId": "explain_simply",
    "questionDe": "Wie funktionieren Feature Flags, und warum machen sie Releases entspannter?",
    "questionEn": "How do feature flags work, and why do they make releases less stressful?",
    "focusHint": "Describe a light switch you can flip without redeploying, plus fast rollback.",
    "starterChunks": [
      "Stellen Sie sich ein Feature Flag wie einen Schalter vor.",
      "Damit können wir eine Funktion schrittweise ausrollen.",
      "Falls etwas schiefgeht, schalten wir sie sofort wieder ab."
    ],
    "starHooks": []
  },
  {
    "id": "es_14",
    "categoryId": "explain_simply",
    "questionDe": "Was ist der Unterschied zwischen Logs, Metriken und Tracing – und wofür braucht man alle drei?",
    "questionEn": "What is the difference between logs, metrics, and tracing – and why do you need all three?",
    "focusHint": "One short line each: metrics show something is wrong, logs show details, traces show where.",
    "starterChunks": [
      "Metriken zeigen uns zuerst, dass …",
      "In den Logs sehen wir dann genau, was passiert ist.",
      "Mit Tracing können wir nachvollziehen, wo die Anfrage langsam wird."
    ],
    "starHooks": []
  },
  {
    "id": "es_15",
    "categoryId": "explain_simply",
    "questionDe": "Wie würden Sie horizontale und vertikale Skalierung einfach erklären – mit einem Beispiel?",
    "questionEn": "How would you simply explain horizontal and vertical scaling – with an example?",
    "focusHint": "One bigger server vs. multiple smaller servers, plus why horizontal scales better.",
    "starterChunks": [
      "Bei vertikaler Skalierung macht man … größer.",
      "Bei horizontaler Skalierung fügt man einfach … hinzu.",
      "Deshalb skalieren wir in der Praxis meistens …"
    ],
    "starHooks": [
      "MogoTrade: 6x active user scale via Lambda + SQS"
    ]
  },
  {
    "id": "hyp_11",
    "categoryId": "hypothetical",
    "questionDe": "Ein Deployment am Freitagnachmittag schlägt in Production fehl: Würden Sie sofort einen Rollback machen oder schnell einen Hotfix bauen?",
    "questionEn": "A deployment on Friday afternoon fails in production: would you roll back immediately or quickly build a hotfix?",
    "focusHint": "Use würde / wäre: stabilize users first, then debug calmly.",
    "starterChunks": [
      "In so einem Fall würde ich zuerst …",
      "Ein Hotfix unter Zeitdruck wäre mir zu riskant, weil …",
      "Danach würde ich den Fehler in Ruhe analysieren."
    ],
    "starHooks": []
  },
  {
    "id": "hyp_12",
    "categoryId": "hypothetical",
    "questionDe": "Zwei Kollegen sind sich in einem Meeting bei einer Architektur-Entscheidung überhaupt nicht einig. Wie würden Sie helfen, das aufzulösen?",
    "questionEn": "Two colleagues strongly disagree on an architecture decision in a meeting. How would you help resolve it?",
    "focusHint": "Focus on neutral criteria, trade-offs, and suggesting a small PoC or timeboxed test.",
    "starterChunks": [
      "Ich würde erst einmal beide Perspektiven kurz zusammenfassen.",
      "Statt über Meinungen zu diskutieren, sollten wir …",
      "Zur Not könnten wir einen kleinen PoC bauen."
    ],
    "starHooks": [
      "Upland: SNS/SQS PoC to prove approach with real load"
    ]
  },
  {
    "id": "hyp_13",
    "categoryId": "hypothetical",
    "questionDe": "Was würden Sie tun, wenn eine wichtige Open-Source-Bibliothek in Ihrem Projekt plötzlich nicht mehr gepflegt wird?",
    "questionEn": "What would you do if an important open-source library in your project suddenly stopped being maintained?",
    "focusHint": "Check security risk first, plan an abstraction/replacement, avoid panic rewrites.",
    "starterChunks": [
      "Zuerst würde ich prüfen, wie kritisch das Risiko wirklich ist.",
      "Kurzfristig könnten wir …, mittelfristig würde ich …",
      "Wichtig wäre, die Schnittstelle sauber zu kapseln."
    ],
    "starHooks": []
  },
  {
    "id": "hyp_14",
    "categoryId": "hypothetical",
    "questionDe": "Sie entdecken beim Lesen von Code zufällig eine Sicherheitslücke, die gar nicht zu Ihrem Ticket gehört. Wie reagieren Sie?",
    "questionEn": "While reading code you accidentally notice a security vulnerability that isn't part of your ticket. How do you react?",
    "focusHint": "Flag immediately, assess severity, coordinate with the team/owner before changing things.",
    "starterChunks": [
      "Ich würde das auf keinen Fall ignorieren.",
      "Zuerst würde ich kurz einschätzen, wie akut das Problem ist.",
      "Dann würde ich sofort dem Team Bescheid geben und ein Ticket anlegen."
    ],
    "starHooks": []
  },
  {
    "id": "hyp_15",
    "categoryId": "hypothetical",
    "questionDe": "Ihr Feature läuft lokal und im Staging perfekt, aber in Production verhält es sich anders. Wie gehen Sie systematisch vor?",
    "questionEn": "Your feature works perfectly locally and in staging, but behaves differently in production. How do you proceed systematically?",
    "focusHint": "Compare config/env vars, data volume, logs, and recent changes.",
    "starterChunks": [
      "Zuerst würde ich prüfen, was zwischen Staging und Production anders ist.",
      "Oft liegt es an Umgebungsvariablen, Datenmengen oder …",
      "Parallel würde ich in den Logs und Metriken nach Auffälligkeiten suchen."
    ],
    "starHooks": []
  },
  {
    "id": "op_11",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Selbst bauen oder einen bestehenden Service einkaufen (Build vs. Buy) – wie treffen Sie diese Entscheidung?",
    "questionEn": "Build it yourself or buy an existing service (Build vs. Buy) – how do you make that decision?",
    "focusHint": "Contrast core business logic vs. commodity problems (auth, payments, email) using einerseits … andererseits.",
    "starterChunks": [
      "Wenn es nicht unser Kerngeschäft ist, würde ich eher …",
      "Einerseits spart ein fertiger Dienst viel Zeit, andererseits …",
      "Am Ende schaue ich auf Wartungsaufwand und Kosten."
    ],
    "starHooks": []
  },
  {
    "id": "op_12",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Relationale Datenbank (SQL) oder NoSQL – wonach entscheiden Sie sich am Anfang eines Projekts?",
    "questionEn": "Relational database (SQL) or NoSQL – how do you decide at the start of a project?",
    "focusHint": "Mention structured relations/transactions vs. flexible schema/scale.",
    "starterChunks": [
      "In den meisten Fällen starte ich lieber mit SQL, weil …",
      "NoSQL ergibt für mich erst Sinn, wenn …",
      "Wichtig ist vor allem, wie die Daten später abgefragt werden."
    ],
    "starHooks": []
  },
  {
    "id": "op_13",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Pair Programming oder alleine konzentriert arbeiten – was funktioniert für Sie besser?",
    "questionEn": "Pair programming or focused solo work – what works better for you?",
    "focusHint": "Give a balanced answer: solo for deep implementation, pairing for tricky bugs or onboarding.",
    "starterChunks": [
      "Ich mag eine Mischung aus beidem.",
      "Für komplexe Probleme oder Onboarding ist Pair Programming super, weil …",
      "Für Standard-Tasks arbeite ich aber lieber erst allein."
    ],
    "starHooks": []
  },
  {
    "id": "op_14",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Viele kleine Pull Requests oder ein großer Feature-PR – was bevorzugen Sie im Alltag?",
    "questionEn": "Many small pull requests or one large feature PR – what do you prefer day-to-day?",
    "focusHint": "Explain why small PRs get faster, better reviews and lower merge-conflict risk.",
    "starterChunks": [
      "Ich bin ein großer Fan von kleinen Pull Requests.",
      "So können Kollegen den Code schneller und gründlicher prüfen.",
      "Außerdem verringert das das Risiko von großen Konflikten."
    ],
    "starHooks": []
  },
  {
    "id": "op_15",
    "categoryId": "opinion_tradeoff",
    "questionDe": "Sollte man laufend nebenbei refaktorieren oder eigene Tech-Debt-Sprints einplanen?",
    "questionEn": "Should you refactor continuously as you go or schedule dedicated tech-debt sprints?",
    "focusHint": "Boy-scout rule for small cleanups, planned tickets for bigger architectural fixes.",
    "starterChunks": [
      "Kleine Verbesserungen mache ich am liebsten direkt nebenbei.",
      "Bei größeren Umbauten brauchen wir aber bewusst eingeplante Zeit.",
      "Sonst bleiben die wichtigen Refactorings immer liegen."
    ],
    "starHooks": []
  },
  {
    "id": "mot_11",
    "categoryId": "motivation_fit",
    "questionDe": "Können Sie von einem technischen Fehler erzählen, der Ihre Arbeitsweise wirklich verändert hat?",
    "questionEn": "Can you tell us about a technical mistake that really changed how you work?",
    "focusHint": "Own the mistake briefly in Perfekt, then focus on the concrete habit you built afterward.",
    "starterChunks": [
      "Früher habe ich einmal …, und dabei gelernt, dass …",
      "Seitdem mache ich immer zuerst …, bevor ich …",
      "Das hat mir schon mehrfach viel Zeit gespart."
    ],
    "starHooks": []
  },
  {
    "id": "mot_12",
    "categoryId": "motivation_fit",
    "questionDe": "Wie geben und empfangen Sie ehrliches Feedback im Entwicklerteam?",
    "questionEn": "How do you give and receive honest feedback in a development team?",
    "focusHint": "Keep it factual, respectful, and focused on the code/solution rather than the person.",
    "starterChunks": [
      "Mir ist wichtig, dass Feedback konkret und sachlich bleibt.",
      "Es geht immer um den Code oder die Lösung, nie um die Person.",
      "Wenn ich selbst Feedback bekomme, frage ich gern kurz nach, um es richtig zu verstehen."
    ],
    "starHooks": []
  },
  {
    "id": "mot_13",
    "categoryId": "motivation_fit",
    "questionDe": "In welcher Teamkultur können Sie persönlich am besten arbeiten?",
    "questionEn": "In what kind of team culture do you personally do your best work?",
    "focusHint": "Name 2–3 concrete traits (open questions, ownership, pragmatic decisions) with a short why.",
    "starterChunks": [
      "Am besten arbeite ich in einem Team, in dem …",
      "Mir gefällt es, wenn man offen Fragen stellen darf.",
      "Außerdem schätze ich es, wenn wir pragmatisch entscheiden und Verantwortung übernehmen."
    ],
    "starHooks": []
  },
  {
    "id": "mot_14",
    "categoryId": "motivation_fit",
    "questionDe": "Wie bleiben Sie technisch auf dem Laufenden, ohne sich von den ganzen neuen Tools erschlagen zu fühlen?",
    "questionEn": "How do you stay technically up-to-date without feeling overwhelmed by all the new tools?",
    "focusHint": "Show selective curiosity: learn deeply when a real problem needs it.",
    "starterChunks": [
      "Ich probiere nicht jeden Hype sofort aus.",
      "Stattdessen schaue ich mir neue Tools gezielt an, wenn wir ein konkretes Problem haben.",
      "So lerne ich nachhaltiger und mit echtem Bezug zur Praxis."
    ],
    "starHooks": []
  },
  {
    "id": "mot_15",
    "categoryId": "motivation_fit",
    "questionDe": "Auf welches Projekt oder welchen Erfolg sind Sie bis jetzt am meisten stolz?",
    "questionEn": "Which project or achievement are you most proud of so far?",
    "focusHint": "Lead with the impact/number, then briefly describe your personal contribution.",
    "starterChunks": [
      "Besonders stolz bin ich auf …, weil …",
      "Meine Aufgabe war dabei vor allem, …",
      "Am Ende hat das konkret dazu geführt, dass …"
    ],
    "starHooks": [
      "P&G AskArchie: AI/Vision automation",
      "MogoTrade: 6x active user scale & Redlock"
    ]
  },
  {
    "id": "wu_11",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Wie läuft die Zusammenarbeit zwischen Engineering, Produkt und Design bei Ihnen ab?",
    "questionEn": "Ask the interviewer: How does collaboration between engineering, product, and design work at your company?",
    "focusHint": "Ask warmly and naturally — show you care about product context, not just tickets.",
    "starterChunks": [
      "Wie eng arbeitet das Entwicklerteam im Alltag mit Produkt und Design zusammen?",
      "Sind Entwickler schon früh in die Planung eingebunden?",
      "Ich arbeite gern nah am Produkt, deshalb interessiert mich das sehr."
    ],
    "starHooks": []
  },
  {
    "id": "wu_12",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Woran würden Sie nach den ersten sechs Monaten merken, dass die Person in dieser Rolle wirklich erfolgreich ist?",
    "questionEn": "Ask the interviewer: How would you tell after the first six months that the person in this role is truly successful?",
    "focusHint": "Classic high-signal reverse question that shows ownership and clarity.",
    "starterChunks": [
      "Woran würden Sie nach den ersten sechs Monaten merken, dass ich hier einen guten Job mache?",
      "Gibt es konkrete Ziele oder Themen, die am Anfang besonders wichtig sind?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_13",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Wie gehen Sie im Team mit Incidents, Bereitschaft oder Post-Mortems um?",
    "questionEn": "Ask the interviewer: How does the team handle incidents, on-call, or post-mortems?",
    "focusHint": "Keep the tone curious and constructive, not anxious.",
    "starterChunks": [
      "Wie sind Incidents und Bereitschaftsdienst bei Ihnen organisiert?",
      "Machen Sie nach größeren Störungen gemeinsame Post-Mortems, um daraus zu lernen?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_14",
    "categoryId": "warmup_reverse",
    "questionDe": "Fragen Sie den Interviewer: Was gefällt Ihnen persönlich am meisten an der Arbeit in diesem Team?",
    "questionEn": "Ask the interviewer: What do you personally enjoy most about working on this team?",
    "focusHint": "Short, genuine, great way to end an interview on a warm human note.",
    "starterChunks": [
      "Eine letzte Frage noch an Sie persönlich: Was gefällt Ihnen hier im Team am besten?",
      "Was hat Sie selbst dazu gebracht, hier zu bleiben?"
    ],
    "starHooks": []
  },
  {
    "id": "wu_15",
    "categoryId": "warmup_reverse",
    "questionDe": "Lockerer Einstieg: Wie schalten Sie nach einem intensiven Tag vor dem Bildschirm am liebsten ab?",
    "questionEn": "Casual warm-up: How do you like to switch off after an intense day in front of the screen?",
    "focusHint": "Keep it friendly, brief, and natural (2–3 sentences).",
    "starterChunks": [
      "Nach der Arbeit versuche ich meistens, erst einmal kurz rauszugehen.",
      "Ich mache gern Sport oder koche einfach in Ruhe etwas.",
      "So bekomme ich den Kopf schnell wieder frei."
    ],
    "starHooks": []
  }
];
