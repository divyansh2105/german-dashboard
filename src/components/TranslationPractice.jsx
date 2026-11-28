import React, { useState, useEffect, useRef } from 'react';
import { queryGemini, fetchAvailableModels, DEFAULT_GEMINI_MODELS } from '../utils/geminiApi';

// Predefined B1 curriculum topics for translation exercises
const TRANSLATION_TOPICS = [
  { id: 'mixed', label: '🎲 Mixed B1', desc: 'Random mix of essential B1 grammar and vocabulary' },
  { id: 'past', label: '⏳ Past Tenses', desc: 'Perfekt & Präteritum (haben/sein + Partizip II, unregelmäßige Verben)' },
  { id: 'future', label: '🚀 Future Tense', desc: 'Futur I (werden + Infinitiv) and expressing plans' },
  { id: 'prepositions', label: '📍 Prepositions & Cases', desc: 'Wechselpräpositionen, two-way prepositions, Dativ & Akkusativ' },
  { id: 'subordinate', label: '🔗 Subordinate Clauses', desc: 'Nebensätze (weil, dass, obwohl, wenn, als, da - Verb at end)' },
  { id: 'zu_infinitive', label: '🎯 Zu + Infinitive', desc: 'Infinitivsätze (um...zu, ohne...zu, anstatt...zu, Lust/Zeit haben zu, vorhaben zu)' },
  { id: 'modal', label: '🛠️ Modal Verbs', desc: 'Modalverben (können, müssen, dürfen, sollen, wollen, möchten)' },
  { id: 'passive', label: '⚙️ Passive Voice', desc: 'Vorgangspassiv (werden + Partizip II)' },
  { id: 'relative', label: '👥 Relative Clauses', desc: 'Relativsätze (der, die, das, welcher, dessen, denen)' },
  { id: 'konjunktiv2', label: '💭 Konjunktiv II', desc: 'Wishes and polite requests (hätte, wäre, würde + Infinitiv)' },
  { id: 'everyday', label: '☕ Everyday & Work', desc: 'B1 exam scenarios (work, appointments, doctor, housing, travel)' }
];

// The 10 core B1 grammar topics covered systematically in Mixed B1 mode
const SYLLABUS_TOPICS = TRANSLATION_TOPICS.filter(t => t.id !== 'mixed');

// Default quotas for weighted translation topic deck (sum = 50 questions)
const DEFAULT_TOPIC_WEIGHTS = {
  past: 5,
  future: 5,
  prepositions: 5,
  subordinate: 5,
  zu_infinitive: 5,
  modal: 5,
  passive: 5,
  relative: 5,
  konjunktiv2: 5,
  everyday: 5
};

// Sentence length configurations
const SENTENCE_LENGTHS = [
  { id: 'auto', label: '⚡ Auto', desc: 'Natural balanced B1 length (~10-18 words)', wordRange: '10 to 18 words' },
  { id: 'small', label: '🔹 Small', desc: 'Short, direct sentences (5-9 words)', wordRange: '5 to 9 words' },
  { id: 'medium', label: '🔸 Medium', desc: 'Compound sentences (10-16 words) focusing on grammar with common nouns', wordRange: '10 to 16 words' },
  { id: 'long', label: '🔺 Long', desc: 'Longer multi-clause sentences (17-26 words) focusing on grammar with common nouns', wordRange: '17 to 26 words' }
];

// Diverse real-world scenarios to prevent repetitive generations
const SCENARIO_DOMAINS = [
  { domain: "Workplace & Technology", details: "team meetings, deadlines, IT troubleshooting, remote work, client communication, software rollout, job interviews" },
  { domain: "Housing, Landlords & Repairs", details: "rental contracts, heating malfunction, noise complaints, neighbors, kitchen renovation, waste separation" },
  { domain: "Travel & Public Transportation", details: "railway delays, platform changes, flight delay compensation, booking compartments, luggage, road trips" },
  { domain: "Official Bureaucracy & Admin", details: "residence permit, municipal registration (Bürgeramt), tax office inquiries, banking opening hours, post office returns" },
  { domain: "Health, Doctor & Pharmacy", details: "prescriptions, dentist appointments, allergic reactions, physiotherapy recommendations, medical checkups" },
  { domain: "Social Gatherings & Friendships", details: "dinner invitations, birthday surprise gifts, resolving arguments, concert tickets, mutual favors, weekend trips" },
  { domain: "Shopping, Consumer & Services", details: "defective electronics warranty, returning clothing, organic supermarket choices, customer support hotlines" },
  { domain: "University, Language & Study", details: "library group sessions, exam preparation, German presentation rehearsals, professor office hours" },
  { domain: "Leisure, Outdoors & Nature", details: "hiking in the Black Forest, camping in unpredictable weather, bicycle repair, community sports clubs" },
  { domain: "Culture, Media & City Life", details: "art museum exhibitions, attending the local theater, neighborhood street festivals, cinema debates" }
];

// Diverse sentence perspectives & rhetorical types
const PERSPECTIVE_STYLES = [
  "First-person singular/plural explaining an important personal decision, plan, or lesson learned",
  "Polite professional inquiry or favor request (using formal 'Sie' or polite indirect phrasing)",
  "Third-person situational account (narrating actions of a colleague, landlord, doctor, customer, or technician)",
  "Cause and consequence (describing an obstacle, unforeseen change, and how it was tackled)",
  "Contrast or concessive realization (highlighting an unexpected twist or contradiction with 'although / even though')",
  "Hypothetical advice or constructive suggestion (using conditional advice or recommendations)",
  "Sequential chronology (action that had to be done prior to another event or future milestone)"
];

// Topic-specific grammatical sub-nuances for deep variety
const TOPIC_SUB_FOCUSES = {
  past: [
    "Präteritum of common irregular core verbs (gab, stand, lag, saß, ging, kam, wusste, dachte, nannte) in formal written or narrative context",
    "Präteritum of modal verbs (musste, konnte, durfte, wollte, sollte) combined with infinitive clauses in workplace or travel excuses",
    "Perfekt with 'sein' for change of location, motion, or state change (z.B. umgezogen, eingeschlafen, aufgewacht, angekommen, verschwunden)",
    "Perfekt with reflexive verbs (z.B. sich beschwert, sich entschieden, sich erkundigt, sich gefreut) with correct reflexive pronoun placement",
    "Perfekt with separable verbs (z.B. hat angerufen, hat vorbereitet, ist ausgestiegen, hat mitgebracht, ist abgefahren)",
    "Perfekt with inseparable verbs without 'ge-' (z.B. hat bezahlt, hat empfohlen, hat verstanden, hat zerstört, hat wiederholt)",
    "Plusquamperfekt combined with 'nachdem' for completed prior past actions (z.B. 'Nachdem wir den Vertrag unterschrieben hatten, ...')",
    "Double infinitive in the past with modal verbs (Ersatzinfinitiv: 'hat machen müssen / hat reparieren lassen')",
    "Past narrative with temporal connectors (damals, früher, vor zwei Jahren, als vs. wenn in the past)",
    "Mixed narrative: reporting a past incident and explaining its lingering consequences in the present",
    "Contrasting past assumptions (hatte gedacht / war davon ausgegangen) with present reality"
  ],
  future: [
    "Futur I (werden + Infinitiv) expressing a firm personal resolution, promise, or long-term plan",
    "Futur I expressing an official corporate, legal, or municipal administrative announcement",
    "Futur I expressing an assumption / subjective speculation about the present (z.B. 'Er wird wohl noch im Stau stehen')",
    "Alternative future using temporal adverbs (übermorgen, nächste Woche, im kommenden Monat) + Präsens with clear time markers",
    "Conditional future outcome (Wenn-Satz + Futur I): what will happen if a specific condition is fulfilled",
    "Futur I combined with modal verbs: werden + Infinitiv + Infinitiv (z.B. 'Wir werden die Richtlinien anpassen müssen')",
    "Future intentions with 'vorhaben / planen zu + Infinitiv' (z.B. 'Die Geschäftsführung hat vor, die Filiale im Sommer zu modernisieren')",
    "Futur I combined with passive voice (Futur I Passiv: 'wird ... werden')",
    "Expressing doubts or questions about future timing with 'ob' or 'wann' (z.B. 'Es ist noch unklar, wann die Reparatur abgeschlossen sein wird')",
    "Future milestones and goals with temporal prepositions (bis zum, ab dem, innerhalb der nächsten drei Monate)"
  ],
  prepositions: [
    "Two-way prepositions (Wechselpräpositionen) with Dativ for stationary position (in, an, auf, unter, vor, hinter, neben, zwischen)",
    "Two-way prepositions with Akkusativ for motion, placement, and direction (stellen, legen, hängen, setzen)",
    "Fixed Dativ prepositions (aus, bei, mit, nach, seit, von, zu, gegenüber) in professional and daily communication",
    "Fixed Akkusativ prepositions (durch, für, gegen, ohne, um, bis, entlang) in everyday directives",
    "High-frequency B1 Genitiv prepositions (während, trotz, wegen, innerhalb, außerhalb) with correct Genitiv endings",
    "Verbs with fixed Dativ prepositions (teilnehmen an, abhängen von, gehören zu, gratulieren zu, sich beschäftigen mit)",
    "Verbs with fixed Akkusativ prepositions (warten auf, sich freuen auf/über, sich interessieren für, bitten um, denken an)",
    "Temporal prepositions with Dativ and Genitiv (vor, nach, bei, seit, ab, während, bis zu) with time spans and events",
    "Pronominal adverbs (da(r)- / wo(r)-) combined with prepositions (z.B. 'Wir freuen uns sehr darauf', 'Woran denkst du?')",
    "Adjectives with fixed prepositions (zufrieden mit, stolz auf, verantwortlich für, interessiert an, wütend über)",
    "Local prepositions distinguishing 'nach' vs 'zu' vs 'in' (cities/countries vs persons/institutions vs enclosed buildings)"
  ],
  subordinate: [
    "Causal clauses with 'weil' and 'da' with strict verb-final word order and inversion in the main clause",
    "Concessive clauses with 'obwohl' / 'obgleich' followed by main clause subject-verb inversion",
    "Conditional clauses with 'wenn' and 'falls' contrasting realistic conditions vs official requirements",
    "Temporal clauses with 'während' (simultaneity) and 'bevor / ehe' (prior action) with distinct tenses",
    "Temporal clauses with 'nachdem' (requiring Plusquamperfekt/Perfekt sequence) (z.B. 'Nachdem sie die E-Mail gelesen hatte, ...')",
    "Temporal clauses with 'seit / seitdem' expressing actions continuing from the past into the present",
    "Temporal clauses with 'bis' expressing an endpoint of an action",
    "Indirect questions using 'ob' (yes/no) and 'W-Fragen' (wann, wie, warum, wer) nested inside a main sentence",
    "Object clauses with 'dass' expressing opinions, announcements, or perceptions",
    "Two-part connectors: 'nicht nur ... sondern auch' (addition) in complex workplace statements",
    "Two-part connectors: 'sowohl ... als auch' (inclusion) and 'weder ... noch' (double negation)",
    "Two-part connectors: 'zwar ... aber' (concession) and 'entweder ... oder' (alternatives)",
    "Proportional clauses with 'je ... desto / umso' (z.B. 'Je früher wir den Antrag einreichen, desto schneller wird er bearbeitet')"
  ],
  zu_infinitive: [
    "Final clauses with 'um ... zu + Infinitiv' expressing conscious purpose or goal (same subject as main clause)",
    "Negative clauses with 'ohne ... zu + Infinitiv' expressing an omitted expected action (z.B. 'Er verließ das Meeting, ohne etwas zu sagen')",
    "Alternative clauses with 'anstatt / statt ... zu + Infinitiv' (z.B. 'Statt den Vertrag zu kündigen, bat sie um ein Gespräch')",
    "Separable verbs in infinitive clauses (prefix + -zu- + stem: anzurufen, mitzubringen, einzukaufen, auszuschalten, vorzubereiten)",
    "Common B1 verbs governing 'zu + Infinitiv' (planen, vorhaben, versuchen, beschließen, vergessen, aufhören, versprechen, bitten)",
    "Impersonal expressions with 'es ist' (es ist wichtig / verboten / ratsam / notwendig / schwer / möglich, ... zu + Infinitiv)",
    "Noun + haben expressions governing 'zu + Infinitiv' (Zeit / Lust / die Absicht / die Gelegenheit / die Möglichkeit / Angst haben, ... zu)",
    "Infinitivkonstruktionen with reflexive verbs (sich weigern zu, sich bemühen zu, sich freuen ... zu)",
    "'Brauchen nicht ... zu + Infinitiv' replacing 'nicht müssen' (z.B. 'Sie brauchen das Dokument nicht persönlich vorbeizubringen')",
    "'Scheinen ... zu + Infinitiv' expressing appearance or impression (z.B. 'Die Verhandlungen scheinen erfolgreich zu verlaufen')"
  ],
  modal: [
    "Objective obligation vs prohibition: 'müssen' (must) vs 'nicht dürfen' (must not / forbidden) in official regulations",
    "Polite requests, favors, and permissions using Konjunktiv II of modal verbs: 'könnte, dürfte, müsste'",
    "Modal verbs in Präteritum (musste, konnte, durfte, wollte, sollte) in workplace explanations, sick notes, and schedule clashes",
    "Modal verbs inside subordinate clauses (verb cluster at the end: '... weil er die Frist unbedingt einhalten muss')",
    "Modal verbs with Perfect tense / Ersatzinfinitiv (z.B. 'Ich habe gestern lange arbeiten müssen')",
    "Giving recommendations with 'sollte' vs reporting instructions/orders from a doctor or supervisor with 'soll'",
    "Subjective meaning of 'wollen' (claiming something) vs firm desire (z.B. 'Er will davon nichts gewusst haben')",
    "Expressing capability vs opportunity vs authorization: 'können' (ability) vs 'dürfen' (permission)",
    "Subjective assumptions with 'müsste' and 'dürfte' (z.B. 'Die Kollegin müsste gleich da sein')",
    "Modal verbs combined with passive voice (z.B. 'Der Bericht muss bis Freitag fertiggestellt werden')"
  ],
  passive: [
    "Vorgangspassiv in Präsens (werden + Partizip II) describing ongoing procedures, instructions, or official workflows",
    "Vorgangspassiv in Präteritum (wurde + Partizip II) reporting completed past actions in news, reports, or incident logs",
    "Vorgangspassiv in Perfekt (ist ... worden + Partizip II) in conversation about completed processes",
    "Passive with modal verbs in Präsens: muss / kann / soll / darf ... Partizip II + werden",
    "Passive with modal verbs in Präteritum: musste / konnte / durfte ... Partizip II + werden",
    "Passive with agent/cause: distinguishing 'von + Dativ' (acting person) vs 'durch + Akkusativ' (means, tool, cause)",
    "Passive inside subordinate clauses (verb cluster order: '... weil die Straße gesperrt werden muss')",
    "Zustandspassiv with 'sein' (sein + Partizip II) describing a completed result or state (z.B. 'Die Akte ist bereits archiviert')",
    "Impersonal passive without subject (Passiv mit 'es' / ohne Subjekt: 'Hier wird gearbeitet', 'Es wurde intensiv diskutiert')",
    "Passive alternatives at B1 (Passiversatzformen: 'lässt sich + Infinitiv' or 'ist zu + Infinitiv')"
  ],
  relative: [
    "Relative clauses with Nominativ (der, die, das, die - subject of the relative clause) describing a person, object, or concept",
    "Relative clauses with Akkusativ (den, die, das, die - direct object of the relative clause)",
    "Relative clauses with Dativ (dem, der, dem, denen - indirect object or verb governing Dativ)",
    "Relative clauses with Genitiv (dessen, deren) expressing possession or relationship (z.B. 'der Kollege, dessen Vorschlag angenommen wurde')",
    "Relative clauses with Preposition + Dativ (mit dem, zu der, bei denen, nach welchem)",
    "Relative clauses with Preposition + Akkusativ (auf die, für das, über den, um welche)",
    "Relative clauses with two-way prepositions (in dem / im, an der, auf dem, unter denen)",
    "Indefinite relative clauses with 'was' referring back to neuter pronouns (alles, nichts, etwas, das, was)",
    "Relative clauses referring to a whole preceding clause with 'was' (z.B. 'Er hat die Prüfung bestanden, was uns alle sehr gefreut hat')",
    "Local relative clauses with 'wo' referring to cities, institutions, or locations",
    "Nested relative clauses inserted directly into the middle of the main clause between subject and verb"
  ],
  konjunktiv2: [
    "Polite requests, favors, and administrative inquiries using 'könnten' or 'dürfte' (z.B. 'Könnten Sie mir bitte die Bestätigung zusenden?', 'Dürfte ich kurz Ihr Telefon benutzen?')",
    "Unreal conditional sentences in the present with 'wenn' (z.B. 'Wenn das Team mehr Zeit hätte, würden wir das Projekt früher abschließen')",
    "Unreal conditional clauses with Verb-First Inversion (without 'wenn') (z.B. 'Hätte ich deine Nummer gehabt, hätte ich angerufen' / 'Wäre das Wetter schöner, könnten wir draußen arbeiten')",
    "Past Unreal Conditions / Regrets (Konjunktiv II der Vergangenheit: 'hätte/wäre + Partizip II') (z.B. 'Wenn der Zug pünktlich gewesen wäre, hätten wir den Flug nicht verpasst')",
    "Constructive recommendations and polite advice using 'sollte' / 'müsste' (z.B. 'An deiner Stelle sollte man den Mietvertrag vor der Unterschrift genau prüfen')",
    "Unreal comparisons using 'als ob' or 'als wenn' + Konjunktiv II (z.B. 'Er tut so, als ob er der Abteilungsleiter wäre / als wüsste er alles')",
    "Unreal wishes and nostalgic regrets using 'doch bloß' or 'doch nur' (z.B. 'Wenn ich doch bloß früher Feierabend gemacht hätte!')",
    "Hesitant opinions, polite suggestions, or negotiation compromises (z.B. 'Ich fände es besser, wenn wir den Termin verschieben würden', 'Es wäre ratsam, vorher nachzufragen')",
    "Hypothetical alternatives or consequences with 'sonst' / 'andernfalls' (z.B. 'Wir müssen den Antrag heute einreichen, sonst würden wir die Frist versäumen')",
    "Subjective assumptions or high probabilities with 'dürfte' or 'müsste' (z.B. 'Das Paket müsste eigentlich heute Vormittag eintreffen')",
    "Commercial or formal polite proposals and offers (z.B. 'Wir wären gern bereit, Ihnen bei einer Verlängerung einen Rabatt einzuräumen')",
    "Expressions of near-accidents or close calls ('fast / beinahe + Konjunktiv II der Vergangenheit') (z.B. 'Beinahe hätte ich den wichtigen Termin vergessen')"
  ],
  everyday: [
    "Formal workplace and team communication (project updates, deadlines, delegating tasks, proposing meeting agenda points)",
    "Apartment, landlord and tenancy issues (heating/hot water breakdown, utility bill disputes, technician scheduling, apartment handover)",
    "Doctor, pharmacy and healthcare navigation (symptoms description, specialist appointments, prescription dosages, physiotherapy follow-up)",
    "Public administration and official bureaucracy (Bürgeramt registration, residence permit renewal, tax number inquiries, certificate verification)",
    "Travel, train delays and transport inquiries (train cancellations, seat reservations, platform changes, delay compensation claims)",
    "Consumer complaints and warranty claims (defective electronics, demanding repair/replacement under warranty, polite support disputes)",
    "Job search, cover letter and interview inquiries (contract terms clarification, probation period questions, notice periods, remote work policy)",
    "Banking, contracts and subscriptions (opening bank accounts, canceling memberships within notice period, banking app issues)",
    "Resolving neighborhood and community conflicts (quiet hours, waste sorting disputes, package delivery etiquette)",
    "Education, university and language courses (enrollment requirements, exam registration deadlines, presentation rehearsals, recommendation requests)"
  ]
};

// Offline backup bank of curated B1 translation exercises
const OFFLINE_EXERCISES = [
  // Short exercises (5-9 words)
  {
    english: "I will call you tomorrow right after work.",
    topic: "future",
    topicName: "Future Tense",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Temporale Angaben und Futur mit 'werden' oder Präsens.",
    hints: [
      { english: "to call", german: "anrufen (ruft an, hat angerufen)" },
      { english: "after work", german: "nach der Arbeit (Dativ)" }
    ],
    referenceTranslations: [
      "Ich werde dich morgen direkt nach der Arbeit anrufen.",
      "Ich rufe dich morgen gleich nach der Arbeit an."
    ]
  },
  {
    english: "The technician repaired the radiator in our office.",
    topic: "past",
    topicName: "Past Tenses",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Perfekt / Präteritum mit Akkusativobjekt und lokaler Präposition.",
    hints: [
      { english: "technician", german: "der Techniker (-)" },
      { english: "radiator / heater", german: "der Heizkörper (-)" },
      { english: "to repair", german: "reparieren (hat repariert)" }
    ],
    referenceTranslations: [
      "Der Techniker hat den Heizkörper in unserem Büro repariert.",
      "Der Techniker reparierte die Heizung in unserem Büro."
    ]
  },
  {
    english: "The keys are lying under the morning newspaper.",
    topic: "prepositions",
    topicName: "Prepositions (Wechselpräpositionen)",
    scenarioDomain: "Housing, Landlords & Repairs",
    grammarFocus: "Wechselpräposition 'unter' + Dativ bei Ortsangabe (keine Bewegung).",
    hints: [
      { english: "to lie / rest", german: "liegen (liegt, hat gelegen)" },
      { english: "newspaper", german: "die Zeitung (-en)" }
    ],
    referenceTranslations: [
      "Die Schlüssel liegen unter der Morgenzeitung.",
      "Die Schlüssel befinden sich unter der Zeitung."
    ]
  },
  {
    english: "The package was delivered to our neighbor yesterday.",
    topic: "passive",
    topicName: "Passive Voice (Vorgangspassiv Präteritum)",
    scenarioDomain: "Official Bureaucracy & Admin",
    grammarFocus: "Vorgangspassiv im Präteritum: 'wurde' + Partizip II ('geliefert').",
    hints: [
      { english: "package", german: "das Paket (-e)" },
      { english: "to deliver", german: "liefern (hat geliefert) / zustellen" },
      { english: "neighbor", german: "der Nachbar (-n, n-Deklination)" }
    ],
    referenceTranslations: [
      "Das Paket wurde gestern bei unserem Nachbarn abgegeben.",
      "Das Paket wurde gestern an unseren Nachbarn geliefert."
    ]
  },
  {
    english: "Could you please open the conference room window?",
    topic: "konjunktiv2",
    topicName: "Konjunktiv II (Polite Request)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Höfliche Bitte mit Konjunktiv II ('Könnten Sie ... öffnen?').",
    hints: [
      { english: "conference room", german: "der Konferenzraum (-räume)" },
      { english: "to open", german: "öffnen / aufmachen" }
    ],
    referenceTranslations: [
      "Könnten Sie bitte das Fenster im Konferenzraum öffnen?",
      "Würden Sie bitte das Konferenzraumfenster öffnen?"
    ]
  },
  {
    english: "We must submit the financial report today.",
    topic: "modal",
    topicName: "Modal Verbs",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Modalverb 'müssen' im Präsens + Infinitiv am Satzende ('einreichen').",
    hints: [
      { english: "to submit", german: "einreichen (hat eingereicht)" },
      { english: "financial report", german: "der Finanzbericht (-e)" }
    ],
    referenceTranslations: [
      "Wir müssen den Finanzbericht heute einreichen.",
      "Wir müssen heute den Finanzbericht abgeben."
    ]
  },
  {
    english: "It is important to learn German every day.",
    topic: "zu_infinitive",
    topicName: "Zu + Infinitive (es ist wichtig ... zu)",
    scenarioDomain: "University, Language & Study",
    grammarFocus: "Infinitivsatz mit 'zu': Unpersönlicher Ausdruck 'es ist wichtig' verlangt 'zu + Infinitiv' am Satzende.",
    hints: [
      { english: "important", german: "wichtig" },
      { english: "every day", german: "jeden Tag (Akkusativ)" }
    ],
    referenceTranslations: [
      "Es ist wichtig, jeden Tag Deutsch zu lernen.",
      "Es ist von Bedeutung, täglich Deutsch zu üben."
    ]
  },
  {
    english: "I plan to visit my parents this weekend.",
    topic: "zu_infinitive",
    topicName: "Zu + Infinitive (vorhaben / planen)",
    scenarioDomain: "Social Gatherings & Friendships",
    grammarFocus: "Verb 'vorhaben' / 'planen' mit Infinitivgruppe ('zu besuchen').",
    hints: [
      { english: "to plan / intend", german: "vorhaben (hat vorgehabt) / planen" },
      { english: "this weekend", german: "dieses Wochenende (Akkusativ)" }
    ],
    referenceTranslations: [
      "Ich habe vor, meine Eltern dieses Wochenende zu besuchen.",
      "Ich plane, dieses Wochenende zu meinen Eltern zu fahren."
    ]
  },
  {
    english: "Although it was raining, we walked home.",
    topic: "subordinate",
    topicName: "Subordinate Clauses (obwohl)",
    scenarioDomain: "Leisure, Outdoors & Nature",
    grammarFocus: "Konzessivsatz mit 'obwohl' (Verb am Satzende im Nebensatz) und Inversion im Hauptsatz.",
    hints: [
      { english: "although", german: "obwohl (Konnektor Nebensatz)" },
      { english: "to walk home", german: "zu Fuß nach Hause gehen" }
    ],
    referenceTranslations: [
      "Obwohl es regnete, gingen wir zu Fuß nach Hause.",
      "Obwohl es geregnet hat, sind wir zu Fuß nach Hause gegangen."
    ]
  },
  {
    english: "Here is the doctor who treated my knee.",
    topic: "relative",
    topicName: "Relative Clauses (der / die / das)",
    scenarioDomain: "Health, Doctor & Pharmacy",
    grammarFocus: "Relativsatz im Nominativ Maskulinum ('der ... behandelt hat') mit Verbletztstellung.",
    hints: [
      { english: "to treat", german: "behandeln (hat behandelt)" },
      { english: "knee", german: "das Knie (-)" }
    ],
    referenceTranslations: [
      "Hier ist der Arzt, der mein Knie behandelt hat.",
      "Das ist der Arzt, welcher mein Knie behandelt hat."
    ]
  },
  {
    english: "Could we postpone our appointment until Friday afternoon?",
    topic: "everyday",
    topicName: "Everyday & Appointments",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Höfliche Terminanfrage mit Konjunktiv II ('Könnten wir ... verschieben auf').",
    hints: [
      { english: "to postpone", german: "verschieben auf (hat verschoben)" },
      { english: "appointment", german: "der Termin (-e)" }
    ],
    referenceTranslations: [
      "Könnten wir unseren Termin auf Freitagnachmittag verschieben?",
      "Können wir den Termin auf Freitagnachmittag verlegen?"
    ]
  },
  // Medium exercises (10-16 words)
  {
    english: "Yesterday I had to cancel the doctor's appointment because my train was delayed.",
    topic: "past",
    topicName: "Past Tenses & Modal Verbs",
    scenarioDomain: "Health, Doctor & Pharmacy",
    grammarFocus: "Modalverb im Präteritum ('musste') und Kausalsatz mit 'weil' (Verb am Ende).",
    hints: [
      { english: "to cancel", german: "absagen (hat abgesagt)" },
      { english: "doctor's appointment", german: "der Arzttermin (-e)" },
      { english: "delayed", german: "verspätet sein" }
    ],
    referenceTranslations: [
      "Gestern musste ich den Arzttermin absagen, weil mein Zug verspätet war.",
      "Gestern habe ich den Arzttermin absagen müssen, weil mein Zug Verspätung hatte."
    ]
  },
  {
    english: "After we arrived at the university library, we reserved a quiet study room.",
    topic: "past",
    topicName: "Past Tenses (Perfekt & Präteritum)",
    scenarioDomain: "University, Language & Study",
    grammarFocus: "Temporalsatz mit 'nachdem' (Perfekt/Plusquamperfekt) und Präteritum im Hauptsatz.",
    hints: [
      { english: "to arrive", german: "ankommen (ist angekommen)" },
      { english: "library", german: "die Bibliothek (-en)" },
      { english: "to reserve", german: "reservieren (hat reserviert)" }
    ],
    referenceTranslations: [
      "Nachdem wir in der Universitätsbibliothek angekommen waren, reservierten wir einen ruhigen Lernraum.",
      "Nachdem wir an der Universitätsbibliothek angekommen sind, haben wir einen ruhigen Arbeitsraum reserviert."
    ]
  },
  {
    english: "Next month our company will introduce a new project management software for all teams.",
    topic: "future",
    topicName: "Future Tense (Futur I)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Futur I: werden + Infinitiv ('einführen') am Ende des Satzes.",
    hints: [
      { english: "to introduce / roll out", german: "einführen (hat eingeführt)" },
      { english: "next month", german: "nächsten Monat (Akkusativ)" }
    ],
    referenceTranslations: [
      "Nächsten Monat wird unser Unternehmen eine neue Projektmanagement-Software für alle Teams einführen.",
      "Im nächsten Monat führt unsere Firma eine neue Projektmanagement-Software für alle Teams ein."
    ]
  },
  {
    english: "He placed the keys on the kitchen table before he left the house.",
    topic: "prepositions",
    topicName: "Prepositions (Wechselpräpositionen & Cases)",
    scenarioDomain: "Housing, Landlords & Repairs",
    grammarFocus: "Wechselpräposition 'auf' + Akkusativ bei Bewegung ('legen auf den Tisch'), gefolgt von Temporalsatz mit 'bevor'.",
    hints: [
      { english: "to place / put", german: "legen (hat gelegt)" },
      { english: "kitchen table", german: "der Küchentisch (-e)" },
      { english: "to leave", german: "verlassen (verlässt, hat verlassen)" }
    ],
    referenceTranslations: [
      "Er hat die Schlüssel auf den Küchentisch gelegt, bevor er das Haus verlassen hat.",
      "Er legte die Schlüssel auf den Küchentisch, bevor er das Haus verließ."
    ]
  },
  {
    english: "The broken washing machine cannot be repaired until the spare parts arrive tomorrow.",
    topic: "passive",
    topicName: "Passive Voice with Modal Verb",
    scenarioDomain: "Housing, Landlords & Repairs",
    grammarFocus: "Passiv mit Modalverb ('kann nicht repariert werden') und Temporalsatz ('bis ... ankommen').",
    hints: [
      { english: "washing machine", german: "die Waschmaschine (-n)" },
      { english: "spare part", german: "das Ersatzteil (-e)" },
      { english: "to repair", german: "reparieren (hat repariert)" }
    ],
    referenceTranslations: [
      "Die kaputte Waschmaschine kann nicht repariert werden, bis die Ersatzteile morgen ankommen.",
      "Die defekte Waschmaschine lässt sich erst reparieren, wenn die Ersatzteile morgen eintreffen."
    ]
  },
  {
    english: "If we had reserved the flight earlier, we would have saved a lot of money.",
    topic: "konjunktiv2",
    topicName: "Konjunktiv II (Past Unreal Condition)",
    scenarioDomain: "Travel & Public Transportation",
    grammarFocus: "Irrealer Konditionalsatz der Vergangenheit: 'hätten ... reserviert', 'hätten ... gespart'.",
    hints: [
      { english: "to reserve", german: "reservieren / buchen" },
      { english: "to save money", german: "Geld sparen (hat gespart)" }
    ],
    referenceTranslations: [
      "Wenn wir den Flug früher gebucht hätten, hätten wir eine Menge Geld gespart.",
      "Hätten wir den Flug eher reserviert, hätten wir viel Geld gespart."
    ]
  },
  {
    english: "I am looking for a colleague who has solid experience with international contract negotiations.",
    topic: "relative",
    topicName: "Relative Clauses",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Relativsatz im Nominativ Maskulinum ('der ... hat') mit Verbletztstellung.",
    hints: [
      { english: "colleague", german: "der Kollege (-n, n-Deklination)" },
      { english: "contract negotiations", german: "die Vertragsverhandlungen (Plural)" },
      { english: "solid experience", german: "solide Erfahrung (-en)" }
    ],
    referenceTranslations: [
      "Ich suche einen Kollegen, der solide Erfahrung mit internationalen Vertragsverhandlungen hat.",
      "Ich suche nach einer Kollegin, die fundierte Erfahrungen mit internationalen Vertragsverhandlungen besitzt."
    ]
  },
  {
    english: "She went to the supermarket without writing a shopping list beforehand.",
    topic: "zu_infinitive",
    topicName: "Zu + Infinitive (ohne ... zu)",
    scenarioDomain: "Shopping, Consumer & Services",
    grammarFocus: "Infinitivsatz mit 'ohne ... zu' drückt das Fehlen einer begleitenden Handlung aus.",
    hints: [
      { english: "shopping list", german: "der Einkaufszettel (-)" },
      { english: "beforehand", german: "vorher / im Voraus" }
    ],
    referenceTranslations: [
      "Sie ging zum Supermarkt, ohne vorher einen Einkaufszettel zu schreiben.",
      "Sie ist in den Supermarkt gegangen, ohne sich vorher eine Einkaufsliste zu machen."
    ]
  },
  {
    english: "We need more time to carefully check all technical details of the contract.",
    topic: "zu_infinitive",
    topicName: "Zu + Infinitive (um ... zu / Zeit brauchen zu)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Infinitivsatz mit 'um ... zu' (Finalsatz / Zweck) mit einfachem oder trennbarem Verb.",
    hints: [
      { english: "to check / examine", german: "prüfen / überprüfen" },
      { english: "carefully", german: "sorgfältig / gründlich" },
      { english: "contract", german: "der Vertrag (-träge)" }
    ],
    referenceTranslations: [
      "Wir brauchen mehr Zeit, um alle technischen Details des Vertrags sorgfältig zu prüfen.",
      "Wir benötigen mehr Zeit, um die technischen Einzelheiten des Vertrages genau zu überprüfen."
    ]
  },
  {
    english: "You are not allowed to park here because this area is reserved for delivery vehicles.",
    topic: "modal",
    topicName: "Modal Verbs & Rules (nicht dürfen)",
    scenarioDomain: "Official Bureaucracy & Admin",
    grammarFocus: "Verbot mit Modalverb 'dürfen' ('Sie dürfen nicht') und Kausalsatz mit 'weil' (Passiv am Ende).",
    hints: [
      { english: "to be allowed to", german: "dürfen (darf, durfte, hat gedurft)" },
      { english: "delivery vehicle", german: "das Lieferfahrzeug (-e)" },
      { english: "reserved", german: "reserviert sein" }
    ],
    referenceTranslations: [
      "Sie dürfen hier nicht parken, weil dieser Bereich für Lieferfahrzeuge reserviert ist.",
      "Hier darf man nicht parken, da diese Fläche für Lieferfahrzeuge freigehalten werden muss."
    ]
  },
  {
    english: "We decided to stay in the office until the critical software update was completed.",
    topic: "subordinate",
    topicName: "Subordinate Clauses (bis ...)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Temporalsatz mit 'bis' (Verb-Endstellung) und Passiv im Nebensatz ('abgeschlossen war').",
    hints: [
      { english: "to decide", german: "beschließen (beschloss, hat beschlossen)" },
      { english: "until", german: "bis (temporale Konjunktion)" },
      { english: "completed", german: "abgeschlossen / fertiggestellt" }
    ],
    referenceTranslations: [
      "Wir haben beschlossen, im Büro zu bleiben, bis das wichtige Software-Update abgeschlossen war.",
      "Wir blieben im Büro, bis die Aktualisierung der Software fertiggestellt war."
    ]
  },
  {
    english: "I would like to apply for the advertised position in your customer service department.",
    topic: "everyday",
    topicName: "Everyday & Job Application",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Bewerbungsschreiben mit 'möchte sich bewerben um/auf' + Akkusativ.",
    hints: [
      { english: "to apply for", german: "sich bewerben um/auf (bewirbt sich, hat sich beworben)" },
      { english: "advertised position", german: "die ausgeschriebene Stelle (-n)" },
      { english: "customer service", german: "der Kundenservice" }
    ],
    referenceTranslations: [
      "Ich möchte mich für die ausgeschriebene Stelle in Ihrer Kundenserviceabteilung bewerben.",
      "Hiermit bewerbe ich mich auf die ausgeschriebene Position im Kundendienst."
    ]
  },
  // Long exercises (17-26 words)
  {
    english: "Since I have lived in Germany for two years, I can understand most conversations at work without any major difficulties.",
    topic: "subordinate",
    topicName: "Subordinate Clauses (Kausalsatz)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Nebensatz mit 'da / weil' oder 'seit', gefolgt von Hauptsatz mit Inversion.",
    hints: [
      { english: "conversation", german: "das Gespräch (-e) / die Unterhaltung" },
      { english: "difficulty", german: "die Schwierigkeit (-en)" },
      { english: "at work", german: "bei der Arbeit (Dativ)" }
    ],
    referenceTranslations: [
      "Da ich seit zwei Jahren in Deutschland lebe, kann ich die meisten Gespräche bei der Arbeit ohne große Schwierigkeiten verstehen.",
      "Weil ich schon zwei Jahre in Deutschland wohne, verstehe ich die meisten Unterhaltungen am Arbeitsplatz problemlos."
    ]
  },
  {
    english: "Although the weather was rather cold, many colleagues went for a long walk during the lunch break because they needed fresh air.",
    topic: "subordinate",
    topicName: "Subordinate Clauses (obwohl & weil)",
    scenarioDomain: "Leisure, Outdoors & Nature",
    grammarFocus: "Mehrere Nebensätze mit 'obwohl' und 'weil' mit Verbletztstellung.",
    hints: [
      { english: "rather cold", german: "ziemlich kalt" },
      { english: "colleague", german: "der Kollege (-n) / die Kollegin (-nen)" },
      { english: "fresh air", german: "frische Luft" }
    ],
    referenceTranslations: [
      "Obwohl das Wetter ziemlich kalt war, machten viele Kollegen in der Mittagspause einen langen Spaziergang, weil sie frische Luft brauchten.",
      "Obwohl es recht kalt war, sind viele Kollegen in der Mittagspause spazieren gegangen, da sie frische Luft benötigten."
    ]
  },
  {
    english: "Because our landlord decided to renovate the heating system, we had to find temporary accommodation in another neighborhood for two weeks.",
    topic: "subordinate",
    topicName: "Subordinate Clauses (Kausal & Temporal)",
    scenarioDomain: "Housing, Landlords & Repairs",
    grammarFocus: "Kausalsatz mit 'weil/da', gefolgt von Präteritum mit Modalverb ('mussten') und lokaler Präposition.",
    hints: [
      { english: "landlord", german: "der Vermieter (-)" },
      { english: "temporary accommodation", german: "eine vorübergehende Unterkunft" },
      { english: "heating system", german: "die Heizanlage / das Heizungssystem" }
    ],
    referenceTranslations: [
      "Weil unser Vermieter beschlossen hat, die Heizung zu renovieren, mussten wir für zwei Wochen eine vorübergehende Unterkunft in einem anderen Viertel finden.",
      "Da unser Vermieter das Heizungssystem sanieren ließ, mussten wir für zwei Wochen in einen anderen Stadtteil ausweichen."
    ]
  },
  {
    english: "Before you officially sign the employment contract, you should discuss all essential conditions concerning overtime and remote work with your team leader.",
    topic: "everyday",
    topicName: "Workplace & Modal Advice",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Temporalsatz mit 'bevor' und Ratschlag im Hauptsatz mit Konjunktiv II ('sollten Sie besprechen').",
    hints: [
      { english: "employment contract", german: "der Arbeitsvertrag (-träge)" },
      { english: "overtime", german: "die Überstunden (Plural)" },
      { english: "remote work", german: "das Homeoffice / das mobile Arbeiten" }
    ],
    referenceTranslations: [
      "Bevor Sie den Arbeitsvertrag offiziell unterschreiben, sollten Sie alle wichtigen Bedingungen bezüglich Überstunden und Homeoffice mit Ihrem Teamleiter besprechen.",
      "Ehe Sie den Vertrag unterzeichnen, sollten Sie alle wesentlichen Regelungen über Überstunden und Remotearbeit mit der Teamleitung klären."
    ]
  },
  {
    english: "Instead of calling the customer support hotline right away, he tried to fix the internet router by himself by reading the online instructions.",
    topic: "zu_infinitive",
    topicName: "Zu + Infinitive (anstatt ... zu & versuchen zu)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Infinitivkonstruktionen mit 'anstatt ... zu' (Gegensatz) und 'versuchen, ... zu reparieren'.",
    hints: [
      { english: "instead of", german: "anstatt ... zu / statt ... zu" },
      { english: "customer support", german: "der Kundenservice / die Hotline" },
      { english: "by himself", german: "selbst / alleine" },
      { english: "instructions", german: "die Anleitung (-en)" }
    ],
    referenceTranslations: [
      "Anstatt sofort die Kundenhotline anzurufen, versuchte er, den Internet-Router selbst zu reparieren, indem er die Online-Anleitung las.",
      "Statt direkt beim Kundendienst anzurufen, hat er versucht, den WLAN-Router eigenständig mithilfe der Online-Bedienungsanleitung einzurichten."
    ]
  },
  {
    english: "When we lived in Berlin three years ago, we frequently took part in language meetups and met people from many different countries.",
    topic: "past",
    topicName: "Past Tenses (Perfekt & Präteritum)",
    scenarioDomain: "Social Gatherings & Friendships",
    grammarFocus: "Temporalsatz mit 'als' für abgeschlossene Vergangenheit sowie Perfekt mit 'haben'.",
    hints: [
      { english: "to take part in", german: "teilnehmen an (nimmt teil, hat teilgenommen + Dativ)" },
      { english: "frequently", german: "häufig / regelmäßig" },
      { english: "to meet / get to know", german: "kennenlernen (hat kennengelernt)" }
    ],
    referenceTranslations: [
      "Als wir vor drei Jahren in Berlin lebten, haben wir regelmäßig an Sprachtreffen teilgenommen und Menschen aus vielen verschiedenen Ländern kennengelernt.",
      "Als wir vor drei Jahren in Berlin wohnten, nahmen wir oft an Sprachtreffen teil und lernten viele internationale Leute kennen."
    ]
  },
  {
    english: "As soon as the city council approves the construction plan next month, the engineers will begin modernizing the regional railway network.",
    topic: "future",
    topicName: "Future Tense (Futur I & Temporalsatz)",
    scenarioDomain: "Travel & Public Transportation",
    grammarFocus: "Temporalsatz mit 'sobald' (Präsens mit Zukunftsbedeutung) und Futur I mit 'werden + Infinitiv'.",
    hints: [
      { english: "as soon as", german: "sobald (Nebensatz-Konnektor)" },
      { english: "city council", german: "der Stadtrat (-räte)" },
      { english: "to approve", german: "genehmigen (hat genehmigt)" },
      { english: "railway network", german: "das Bahnnetz (-e)" }
    ],
    referenceTranslations: [
      "Sobald der Stadtrat nächsten Monat den Bauplan genehmigt, werden die Ingenieure mit der Modernisierung des regionalen Bahnnetzes beginnen.",
      "Sobald der Stadtrat den Bauplan im kommenden Monat bewilligt, wird das Ingenieurteam mit dem Umbau des Bahnnetzes anfangen."
    ]
  },
  {
    english: "Despite the heavy morning rain, my colleagues waited patiently at the bus stop in front of the municipal registration office.",
    topic: "prepositions",
    topicName: "Prepositions & Cases (trotz + Genitiv, vor + Dativ)",
    scenarioDomain: "Official Bureaucracy & Admin",
    grammarFocus: "Genitiv-Präposition 'trotz' und lokale Wechselpräposition 'vor' mit Dativ.",
    hints: [
      { english: "despite", german: "trotz (+ Genitiv)" },
      { english: "patiently", german: "geduldig" },
      { english: "bus stop", german: "die Bushaltestelle (-n)" },
      { english: "registration office", german: "das Bürgeramt / das Einwohnermeldeamt" }
    ],
    referenceTranslations: [
      "Trotz des starken Morgenregens warteten meine Kollegen geduldig an der Bushaltestelle vor dem Bürgeramt.",
      "Trotz des heftigen Regens am Morgen haben meine Kollegen geduldig an der Haltestelle vor dem Meldeamt gewartet."
    ]
  },
  {
    english: "Because all participants must bring their identity cards to the exam room, you should remind everyone about this requirement beforehand.",
    topic: "modal",
    topicName: "Modal Verbs (müssen & sollen)",
    scenarioDomain: "University, Language & Study",
    grammarFocus: "Modalverb 'müssen' am Ende des Kausalsatzes ('mitbringen müssen') und Empfehlung mit Konjunktiv II ('sollten').",
    hints: [
      { english: "identity card", german: "der Personalausweis (-e) / der Ausweis" },
      { english: "exam room", german: "der Prüfungsraum (-räume)" },
      { english: "to remind of", german: "erinnern an (+ Akkusativ)" }
    ],
    referenceTranslations: [
      "Weil alle Teilnehmer ihren Ausweis in den Prüfungsraum mitbringen müssen, sollten Sie jeden vorher an diese Vorgabe erinnern.",
      "Da alle Prüflinge ihren Personalausweis dabeihaben müssen, solltest du alle rechtzeitig daran erinnern."
    ]
  },
  {
    english: "All safety regulations at the factory must be carefully inspected every month so that potential work accidents can be prevented.",
    topic: "passive",
    topicName: "Passive Voice with Modals (Passiv + Modalverb)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Passiv mit Modalverb im Hauptsatz ('müssen überprüft werden') und Finalsatz mit 'damit' ('verhindert werden können').",
    hints: [
      { english: "safety regulation", german: "die Sicherheitsvorschrift (-en)" },
      { english: "carefully", german: "sorgfältig / gründlich" },
      { english: "to prevent", german: "verhindern (hat verhindert)" },
      { english: "accident", german: "der Arbeitsunfall (-unfälle)" }
    ],
    referenceTranslations: [
      "Alle Sicherheitsvorschriften in der Fabrik müssen jeden Monat sorgfältig überprüft werden, damit mögliche Arbeitsunfälle verhindert werden können.",
      "Sämtliche Sicherheitsregeln im Werk müssen monatlich genau kontrolliert werden, sodass Betriebsunfälle vermieden werden können."
    ]
  },
  {
    english: "The project manager with whom we discussed the new schedule yesterday has sent an updated summary to all team members.",
    topic: "relative",
    topicName: "Relative Clauses (Präposition + Dativ)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Relativsatz mit Präposition + Dativ ('mit dem wir ... besprochen haben') mit Verbletztstellung.",
    hints: [
      { english: "with whom", german: "mit dem / mit welcher (Dativ)" },
      { english: "schedule", german: "der Zeitplan (-pläne) / der Terminplan" },
      { english: "updated summary", german: "die aktualisierte Zusammenfassung (-en)" }
    ],
    referenceTranslations: [
      "Der Projektleiter, mit dem wir gestern den neuen Zeitplan besprochen haben, hat eine aktualisierte Zusammenfassung an alle Teammitglieder geschickt.",
      "Die Projektleiterin, mit der wir gestern den Ablaufplan besprochen haben, hat allen Mitarbeitern eine Zusammenfassung gesendet."
    ]
  },
  {
    english: "If our team had received all necessary project files earlier, we would have finished the quarterly financial presentation without any overtime.",
    topic: "konjunktiv2",
    topicName: "Konjunktiv II (Vergangenheit / Irrealer Konditionalsatz)",
    scenarioDomain: "Workplace & Technology",
    grammarFocus: "Konjunktiv II der Vergangenheit: 'erhalten hätte' im Wenn-Satz und 'hätten abgeschlossen' im Hauptsatz.",
    hints: [
      { english: "project files / documents", german: "die Projektunterlagen (Plural)" },
      { english: "quarterly presentation", german: "die Quartalspräsentation (-en)" },
      { english: "overtime", german: "die Überstunden (Plural)" }
    ],
    referenceTranslations: [
      "Wenn unser Team alle notwendigen Projektunterlagen früher erhalten hätte, hätten wir die Quartalspräsentation ohne Überstunden abgeschlossen.",
      "Hätte unsere Gruppe alle erforderlichen Projektdaten rechtzeitig bekommen, hätten wir den Bericht ohne Überstunden fertiggestellt."
    ]
  }
];

export default function TranslationPractice() {
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('b1_gemini_api_key') || '');
  const [showKeyInput, setShowKeyInput] = useState(!apiKey);
  const [tempKey, setTempKey] = useState('');

  const [selectedModel, setSelectedModel] = useState(() => {
    const saved = localStorage.getItem('b1_gemini_selected_model');
    if (!saved || saved === 'gemini-1.5-flash') {
      return 'gemini-3.6-flash';
    }
    return saved;
  });

  const [availableModels, setAvailableModels] = useState(() => {
    const saved = localStorage.getItem('b1_gemini_available_models');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return Array.from(new Set([...DEFAULT_GEMINI_MODELS, ...parsed]));
        }
      } catch (e) {}
    }
    return DEFAULT_GEMINI_MODELS;
  });

  const [selectedTopic, setSelectedTopic] = useState('mixed');
  const [selectedLength, setSelectedLength] = useState(() => {
    return localStorage.getItem('b1_translation_length') || 'auto';
  });
  const [currentExercise, setCurrentExercise] = useState(null);
  const [userTranslation, setUserTranslation] = useState('');
  const [showHints, setShowHints] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState(null);
  const [fallbackNotice, setFallbackNotice] = useState('');

  const getQueueSignature = (topic = selectedTopic, len = selectedLength) =>
    `${topic}::${len}`;

  const [exerciseQueue, setExerciseQueue] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_exercise_queue');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed &&
          parsed.signature === getQueueSignature(selectedTopic, selectedLength) &&
          Array.isArray(parsed.items)
        ) {
          return parsed.items;
        }
      }
    } catch (e) {}
    return [];
  });
  const [isPrefetching, setIsPrefetching] = useState(false);

  const exerciseQueueRef = useRef(exerciseQueue);
  const queueSignatureRef = useRef(getQueueSignature(selectedTopic, selectedLength));
  const isPrefetchingRef = useRef(false);

  const saveExerciseQueue = (items, signatureOverride) => {
    const sig = signatureOverride || queueSignatureRef.current;
    exerciseQueueRef.current = items;
    setExerciseQueue(items);
    try {
      localStorage.setItem('b1_translation_exercise_queue', JSON.stringify({ signature: sig, items }));
    } catch (e) {}
  };

  useEffect(() => {
    const nextSig = getQueueSignature(selectedTopic, selectedLength);
    if (nextSig !== queueSignatureRef.current) {
      queueSignatureRef.current = nextSig;
      saveExerciseQueue([], nextSig);
    }
  }, [selectedTopic, selectedLength]);

  // Weighted Topic Deck & Anti-Repetition States
  const [topicWeights, setTopicWeights] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_topic_weights');
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...DEFAULT_TOPIC_WEIGHTS, ...parsed };
      }
    } catch (e) {}
    return DEFAULT_TOPIC_WEIGHTS;
  });

  const [deckRemaining, setDeckRemaining] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_deck_remaining');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed;
      }
    } catch (e) {}
    return DEFAULT_TOPIC_WEIGHTS;
  });

  const [recentHistory, setRecentHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 10);
      }
    } catch (e) {}
    return [];
  });

  // Track the last 10 questions individually per topic
  const [topicHistory, setTopicHistory] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_topic_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  });

  const [showDeckModal, setShowDeckModal] = useState(false);

  const deckRemainingRef = useRef(deckRemaining);
  const topicWeightsRef = useRef(topicWeights);
  const topicHistoryRef = useRef(topicHistory);
  const recentHistoryRef = useRef(recentHistory);

  useEffect(() => { exerciseQueueRef.current = exerciseQueue; }, [exerciseQueue]);
  useEffect(() => { deckRemainingRef.current = deckRemaining; }, [deckRemaining]);
  useEffect(() => { topicWeightsRef.current = topicWeights; }, [topicWeights]);
  useEffect(() => { topicHistoryRef.current = topicHistory; }, [topicHistory]);
  useEffect(() => { recentHistoryRef.current = recentHistory; }, [recentHistory]);

  // Deck Management Helpers
  const handleRefillDeck = (customWeights = topicWeights) => {
    const refilled = { ...customWeights };
    deckRemainingRef.current = refilled;
    setDeckRemaining(refilled);
    localStorage.setItem('b1_translation_deck_remaining', JSON.stringify(refilled));
    saveExerciseQueue([]);
  };

  const [tempTopicWeights, setTempTopicWeights] = useState({ ...DEFAULT_TOPIC_WEIGHTS });
  const [setAllTopicVal, setSetAllTopicVal] = useState('5');

  const handleOpenWeightsModal = () => {
    setTempTopicWeights({ ...topicWeights });
    setShowDeckModal(true);
  };

  const handleTempTopicWeightChange = (topicId, valStr) => {
    const val = valStr === '' ? 0 : parseInt(valStr, 10);
    setTempTopicWeights(prev => ({
      ...prev,
      [topicId]: isNaN(val) ? 0 : Math.max(0, val)
    }));
  };

  const handleTempTopicWeightDelta = (topicId, delta) => {
    setTempTopicWeights(prev => ({
      ...prev,
      [topicId]: Math.max(0, (prev[topicId] ?? 0) + delta)
    }));
  };

  const handleApplySetAllTopics = () => {
    const val = parseInt(setAllTopicVal, 10);
    if (!isNaN(val) && val >= 0) {
      const next = Object.fromEntries(SYLLABUS_TOPICS.map(t => [t.id, val]));
      setTempTopicWeights(next);
    }
  };

  const handleTopicPresetInDialog = (presetType) => {
    let newWeights = {};
    if (presetType === 'equal_5') {
      newWeights = Object.fromEntries(SYLLABUS_TOPICS.map(t => [t.id, 5]));
    } else if (presetType === 'equal_10') {
      newWeights = Object.fromEntries(SYLLABUS_TOPICS.map(t => [t.id, 10]));
    } else if (presetType === 'equal_3') {
      newWeights = Object.fromEntries(SYLLABUS_TOPICS.map(t => [t.id, 3]));
    } else if (presetType === 'clauses_focus') {
      newWeights = {
        relative: 10,
        subordinate: 10,
        zu_infinitive: 8,
        konjunktiv2: 6,
        past: 3,
        future: 3,
        prepositions: 4,
        modal: 3,
        passive: 4,
        everyday: 3
      };
    } else if (presetType === 'verbs_tenses_focus') {
      newWeights = {
        past: 10,
        modal: 10,
        passive: 10,
        future: 8,
        relative: 3,
        subordinate: 3,
        zu_infinitive: 4,
        konjunktiv2: 4,
        prepositions: 4,
        everyday: 3
      };
    }
    setTempTopicWeights(newWeights);
  };

  const handleSaveTopicWeightsModal = (shouldRefill = false) => {
    topicWeightsRef.current = tempTopicWeights;
    setTopicWeights(tempTopicWeights);
    localStorage.setItem('b1_translation_topic_weights', JSON.stringify(tempTopicWeights));

    if (shouldRefill) {
      handleRefillDeck(tempTopicWeights);
    } else {
      setDeckRemaining(prev => {
        const next = { ...prev };
        Object.keys(tempTopicWeights).forEach(tId => {
          next[tId] = Math.min(tempTopicWeights[tId] ?? 0, next[tId] ?? (tempTopicWeights[tId] ?? 0));
        });
        deckRemainingRef.current = next;
        localStorage.setItem('b1_translation_deck_remaining', JSON.stringify(next));
        return next;
      });
      saveExerciseQueue([]);
    }
    setShowDeckModal(false);
  };

  // Voice-to-Text Recognition states
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);
  const sessionBaseTextRef = useRef('');

  // Custom English sentence practice states
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customSentenceText, setCustomSentenceText] = useState('');
  const [isCustomListening, setIsCustomListening] = useState(false);
  const customRecRef = useRef(null);

  // Stats / streak
  const [stats, setStats] = useState(() => {
    try {
      const saved = localStorage.getItem('b1_translation_stats');
      return saved ? JSON.parse(saved) : { totalSolved: 0, correct: 0, streak: 0 };
    } catch (e) {
      return { totalSolved: 0, correct: 0, streak: 0 };
    }
  });

  // Sync available models
  useEffect(() => {
    if (apiKey) {
      fetchAvailableModels(apiKey).then(models => {
        if (models && models.length > 0) {
          setAvailableModels(models);
          localStorage.setItem('b1_gemini_available_models', JSON.stringify(models));
        }
      });
    }
  }, [apiKey]);

  // Persist stats
  useEffect(() => {
    localStorage.setItem('b1_translation_stats', JSON.stringify(stats));
  }, [stats]);

  // Initialize Web Speech Recognition
  useEffect(() => {
// Helper to capitalize the first letter of a sentence and after sentence-ending punctuation (. ? !)
const capitalizeSentenceStart = (text) => {
  if (!text) return '';
  let res = text.replace(/^(\s*)(\p{L})/u, (_, space, char) => space + char.toUpperCase());
  res = res.replace(/([.?!]\s+)(\p{L})/gu, (_, punc, char) => punc + char.toUpperCase());
  return res;
};

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.lang = 'de-DE';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        isListeningRef.current = true;
      };

      rec.onresult = (event) => {
        let sessionTranscript = '';
        for (let i = 0; i < event.results.length; ++i) {
          if (event.results[i][0]) {
            sessionTranscript += event.results[i][0].transcript;
          }
        }
        const cleanedSession = sessionTranscript.trim();
        const base = sessionBaseTextRef.current;
        const combined = base ? (base + ' ' + cleanedSession) : cleanedSession;
        setUserTranslation(capitalizeSentenceStart(combined));
      };

      rec.onerror = (event) => {
        console.error('Speech recognition error in Translations:', event.error);
        if (event.error === 'aborted') return;
      };

      rec.onend = () => {
        setIsListening(false);
        isListeningRef.current = false;
      };

      recognitionRef.current = rec;
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    };
  }, []);

  const toggleSpeech = () => {
    if (!recognitionRef.current) {
      alert("Speech recognition is not supported in this browser. Please try Google Chrome or Safari.");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      sessionBaseTextRef.current = userTranslation ? userTranslation.trim() : '';
      recognitionRef.current.start();
    }
  };

  // English Voice-to-Text for dictating custom English sentences
  const toggleCustomSpeech = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Please try Google Chrome or Safari.");
      return;
    }

    if (isCustomListening && customRecRef.current) {
      customRecRef.current.stop();
      setIsCustomListening(false);
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = 'en-US';
      rec.continuous = false;
      rec.interimResults = true;

      rec.onstart = () => {
        setIsCustomListening(true);
      };

      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          if (event.results[i][0]) {
            transcript += event.results[i][0].transcript;
          }
        }
        setCustomSentenceText(capitalizeSentenceStart(transcript.trim()));
      };

      rec.onerror = (event) => {
        console.error('Speech recognition error in Custom Sentence:', event.error);
        setIsCustomListening(false);
      };

      rec.onend = () => {
        setIsCustomListening(false);
      };

      customRecRef.current = rec;
      rec.start();
    } catch (err) {
      console.warn("Could not start English speech recognition:", err);
      setIsCustomListening(false);
    }
  };

  // Systematic sub-focus rotation helper (guarantees covering all nuances without early repeats)
  const getNextSubFocus = (targetTopicId) => {
    const subFocusList = TOPIC_SUB_FOCUSES[targetTopicId] || [];
    if (subFocusList.length === 0) return null;
    const storageKey = `b1_trans_subfocus_pool_${targetTopicId}`;
    let pool = [];
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(saved) && saved.length > 0) pool = saved;
    } catch (e) {}

    if (pool.length === 0) {
      pool = subFocusList.map((_, i) => i);
    }

    const poolIdx = Math.floor(Math.random() * pool.length);
    const chosenIdx = pool[poolIdx];
    const nextPool = pool.filter((_, idx) => idx !== poolIdx);
    localStorage.setItem(storageKey, JSON.stringify(nextPool));

    return subFocusList[chosenIdx];
  };

  // Generate a new translation exercise
  const generateNewExercise = async (topicId = selectedTopic, lengthId = selectedLength) => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }

    setUserTranslation('');
    setEvaluation(null);
    setFallbackNotice('');

    const isMixed = topicId === 'mixed';

    // Curated offline selection helper that respects topic rotation and length filtering
    const pickOfflineExercise = (targetTopicId, isMixedMode = false) => {
      let filtered = OFFLINE_EXERCISES.filter(ex => ex.topic === targetTopicId);
      if (filtered.length === 0) {
        filtered = OFFLINE_EXERCISES;
      }

      if (lengthId !== 'auto') {
        const lengthFiltered = filtered.filter(ex => {
          const count = ex.english.trim().split(/\s+/).length;
          if (lengthId === 'small') return count <= 9;
          if (lengthId === 'medium') return count >= 10 && count <= 16;
          if (lengthId === 'long') return count >= 17;
          return true;
        });
        if (lengthFiltered.length > 0) {
          filtered = lengthFiltered;
        }
      }

      const targetTopicList = topicHistoryRef.current[targetTopicId] || [];
      const unvisited = filtered.filter(ex => 
        !targetTopicList.some(h => (typeof h === 'string' ? h : h.english || '').startsWith(ex.english)) &&
        !recentHistoryRef.current.some(h => (typeof h === 'string' ? h : h.english || '').startsWith(ex.english))
      );
      const pool = unvisited.length > 0 ? unvisited : filtered;
      const selected = pool[Math.floor(Math.random() * pool.length)];
      if (selected) {
        const historyEntry = selected.grammarFocus 
          ? `${selected.english} [Grammar: ${selected.grammarFocus}]`
          : selected.english;

        const updatedTopicList = [
          historyEntry,
          ...targetTopicList.filter(s => {
            const sText = typeof s === 'string' ? s : (s.english || '');
            return !sText.startsWith(selected.english);
          })
        ].slice(0, 10);
        const nextTopicHistory = {
          ...topicHistoryRef.current,
          [targetTopicId]: updatedTopicList
        };
        topicHistoryRef.current = nextTopicHistory;
        setTopicHistory(nextTopicHistory);
        localStorage.setItem('b1_translation_topic_history', JSON.stringify(nextTopicHistory));

        const nextHist = [
          historyEntry,
          ...recentHistoryRef.current.filter(s => {
            const sText = typeof s === 'string' ? s : (s.english || '');
            return !sText.startsWith(selected.english);
          })
        ].slice(0, 10);
        recentHistoryRef.current = nextHist;
        setRecentHistory(nextHist);
        localStorage.setItem('b1_translation_history', JSON.stringify(nextHist));

        if (isMixedMode) {
          const topicObj = SYLLABUS_TOPICS.find(t => t.id === selected.topic);
          return {
            ...selected,
            topicName: `🎲 Mixed B1 • ${topicObj ? topicObj.label : selected.topicName}`
          };
        }
      }
      return selected;
    };

    // If no API key is provided, choose from curated offline collection
    if (!apiKey) {
      let offlineTopicId = topicId;
      if (isMixed) {
        let activeDeck = { ...deckRemainingRef.current };
        let eligible = SYLLABUS_TOPICS.filter(t => (activeDeck[t.id] || 0) > 0);
        if (eligible.length === 0) {
          activeDeck = { ...topicWeightsRef.current };
          eligible = SYLLABUS_TOPICS.filter(t => (activeDeck[t.id] || 0) > 0);
          if (eligible.length === 0) eligible = SYLLABUS_TOPICS;
        }
        const picked = eligible[Math.floor(Math.random() * eligible.length)];
        offlineTopicId = picked.id;
        activeDeck[offlineTopicId] = Math.max(0, (activeDeck[offlineTopicId] || 1) - 1);
        deckRemainingRef.current = activeDeck;
        setDeckRemaining(activeDeck);
        localStorage.setItem('b1_translation_deck_remaining', JSON.stringify(activeDeck));
      }
      const pick = pickOfflineExercise(offlineTopicId, isMixed);
      setCurrentExercise(pick);
      setIsGenerating(false);
      return;
    }

    const targetSig = getQueueSignature(topicId, lengthId);
    if (targetSig !== queueSignatureRef.current) {
      queueSignatureRef.current = targetSig;
      saveExerciseQueue([], targetSig);
    }

    // Instant 0ms swap from localStorage backlog when >= 1 exercise is buffered
    if (exerciseQueueRef.current.length >= 1) {
      const nextEx = exerciseQueueRef.current[0];
      const rest = exerciseQueueRef.current.slice(1);
      saveExerciseQueue(rest, targetSig);
      setCurrentExercise(nextEx);
      setIsGenerating(false);

      if (rest.length < 4) {
        prefetchExercisesInBackground(3, topicId, lengthId);
      }
      return;
    }

    // Cold start (queue empty): generate 6 exercises at once (show 1, buffer 5)
    setIsGenerating(true);
    try {
      const batch = await fetchExerciseBatch(6, topicId, lengthId, false);
      const nextEx = batch[0];
      const rest = batch.slice(1);
      if (queueSignatureRef.current === targetSig) {
        saveExerciseQueue(rest, targetSig);
      }
      setCurrentExercise(nextEx);
    } catch (err) {
      console.error("Failed to generate exercise with Gemini:", err);
      const pick = pickOfflineExercise(isMixed ? SYLLABUS_TOPICS[0].id : topicId, isMixed);
      setCurrentExercise(pick);
      setFallbackNotice("⚠️ Offline-Übung geladen, da keine Verbindung zu Gemini möglich war.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Batch generator for Translation exercises (used for 6-exercise cold start and 3-exercise background refills)
  const fetchExerciseBatch = async (count = 6, topicId = selectedTopic, lengthId = selectedLength, isBackground = false) => {
    const targetTopicObj = TRANSLATION_TOPICS.find(t => t.id === topicId) || TRANSLATION_TOPICS[0];
    const targetLengthObj = SENTENCE_LENGTHS.find(l => l.id === lengthId) || SENTENCE_LENGTHS[0];
    const isMixed = topicId === 'mixed';

    let activeDeck = { ...deckRemainingRef.current };
    const weights = topicWeightsRef.current;

    const usedScenarioDomains = new Set();
    const usedPerspectives = new Set();
    const itemsMeta = [];

    for (let i = 0; i < count; i++) {
      let effectiveTopicObj = targetTopicObj;
      if (isMixed) {
        let eligible = SYLLABUS_TOPICS.filter(t => (activeDeck[t.id] || 0) > 0);
        if (eligible.length === 0) {
          activeDeck = { ...weights };
          eligible = SYLLABUS_TOPICS.filter(t => (activeDeck[t.id] || 0) > 0);
          if (eligible.length === 0) eligible = SYLLABUS_TOPICS;
        }
        let totalWeight = 0;
        eligible.forEach(t => {
          totalWeight += Math.max(1, activeDeck[t.id] || 1);
        });
        let rand = Math.random() * totalWeight;
        effectiveTopicObj = eligible[0];
        for (const t of eligible) {
          const w = Math.max(1, activeDeck[t.id] || 1);
          if (rand < w) {
            effectiveTopicObj = t;
            break;
          }
          rand -= w;
        }
        activeDeck[effectiveTopicObj.id] = Math.max(0, (activeDeck[effectiveTopicObj.id] || 1) - 1);
      } else {
        if ((activeDeck[topicId] || 0) > 0) {
          activeDeck[topicId] = Math.max(0, activeDeck[topicId] - 1);
        }
      }

      const subFocus = getNextSubFocus(effectiveTopicObj.id);
      const availDomains = SCENARIO_DOMAINS.filter(d => !usedScenarioDomains.has(d.domain));
      const domainPool = availDomains.length > 0 ? availDomains : SCENARIO_DOMAINS;
      const scenario = domainPool[Math.floor(Math.random() * domainPool.length)];
      usedScenarioDomains.add(scenario.domain);

      const availPersp = PERSPECTIVE_STYLES.filter(p => !usedPerspectives.has(p));
      const perspPool = availPersp.length > 0 ? availPersp : PERSPECTIVE_STYLES;
      const perspective = perspPool[Math.floor(Math.random() * perspPool.length)];
      usedPerspectives.add(perspective);

      itemsMeta.push({
        effectiveTopicObj,
        subFocus,
        scenario,
        perspective,
        displayTopicName: isMixed ? `🎲 Mixed B1 • ${effectiveTopicObj.label}` : effectiveTopicObj.label
      });
    }

    deckRemainingRef.current = activeDeck;
    setDeckRemaining(activeDeck);
    localStorage.setItem('b1_translation_deck_remaining', JSON.stringify(activeDeck));

    const lengthInstruction = lengthId === 'auto'
      ? "Sentence Length: Natural B1 length (approx. 10 to 18 words). Keep nouns familiar and everyday; ensure challenge comes from grammatical structure."
      : `Sentence Length Requirement: Strictly ${targetLengthObj.label.toUpperCase()} (${targetLengthObj.wordRange}). ${
          lengthId === 'small'
            ? 'Must be a concise, short sentence between 5 and 9 words long using simple everyday nouns.'
            : lengthId === 'medium'
            ? 'Must be a medium-length sentence between 10 and 16 words long with compound grammar. CRITICAL: Use strictly common, everyday nouns; the complexity MUST come from grammatical structures (connectors, subclauses, prepositions, word order), NOT difficult or uncommon nouns!'
            : 'Must be a longer multi-clause sentence between 17 and 26 words long. CRITICAL: Sentence length MUST come purely from grammatical complexity (such as multi-clause subordination, relative clauses, connectors, infinitive clauses with "um...zu"), NEVER from uncommon, difficult, or specialized nouns!'
        }`;

    const uniqueTopicIds = Array.from(new Set(itemsMeta.map(m => m.effectiveTopicObj.id)));
    const currentTopicList = Array.from(new Set(
      uniqueTopicIds.flatMap(tid => (topicHistoryRef.current[tid] || []).slice(0, 5))
    )).slice(0, 10);

    const otherRecentList = recentHistoryRef.current
      .filter(s => {
        const sText = typeof s === 'string' ? s : (s.english || '');
        return !currentTopicList.some(ts => {
          const tsText = typeof ts === 'string' ? ts : (ts.english || '');
          return sText === tsText || sText.startsWith(tsText) || tsText.startsWith(sText);
        });
      })
      .slice(0, Math.max(0, 10 - currentTopicList.length));

    const recentAvoidBlock = (currentTopicList.length > 0 || otherRecentList.length > 0)
      ? `\nCRITICAL ANTI-REPETITION CONSTRAINT:
${currentTopicList.length > 0 ? `PREVIOUS EXERCISES FOR THESE TOPICS:
${currentTopicList.map((s, idx) => {
  const str = typeof s === 'string' ? s : (s.english || JSON.stringify(s));
  return `  ${idx + 1}. "${str}"`;
}).join('\n')}` : ''}
${otherRecentList.length > 0 ? `\nOTHER RECENTLY PRACTICED EXERCISES (DO NOT REUSE THE SAME VOCABULARY/THEMES):
${otherRecentList.map((s, idx) => {
  const str = typeof s === 'string' ? s : (s.english || JSON.stringify(s));
  return `  • "${str}"`;
}).join('\n')}` : ''}
MANDATORY DIVERSITY RULE: Choose entirely DIFFERENT scenarios, subjects, and verbs from all above, AND ensure all ${count} exercises in this batch are distinct from each other!\n`
      : '';

    const exerciseSpecs = itemsMeta.map((m, idx) => `EXERCISE ${idx + 1}:
- Primary Topic: "${m.effectiveTopicObj.label}" (${m.effectiveTopicObj.desc})
- topicName: "${m.displayTopicName}"
${m.subFocus ? `- Mandatory Grammar Nuance: "${m.subFocus}"` : ''}
- Scenario Domain: "${m.scenario.domain}" (Aspects: ${m.scenario.details})
- Perspective: "${m.perspective}"`).join('\n\n');

    const schemaItems = itemsMeta.map((m, idx) => `    {
      "english": "English sentence ${idx + 1} here",
      "topicName": "${m.displayTopicName}",
      "lengthType": "${lengthId}",
      "scenarioDomain": "${m.scenario.domain}",
      "grammarFocus": "Brief German explanation of what grammar pattern is being tested in exercise ${idx + 1}",
      "hints": [
        { "english": "difficult word or verb", "german": "der/die/das ... or verb (mit Präposition)" }
      ],
      "referenceTranslations": [
        "Ideal German translation 1",
        "Alternative valid German translation 2"
      ]
    }`).join(',\n');

    const systemInstruction = `You are an expert German teacher creating ${count} varied, dynamic B1 Goethe/Telc certification translation exercises in one batch.
The user wants to practice translating English sentences into natural, grammatically correct German at B1 level.

CRITICAL VOCABULARY & GRAMMAR EMPHASIS (APPLIES TO ALL TOPICS, ESPECIALLY FOR MEDIUM & LONG SENTENCES):
1. NO DIFFICULT OR UNCOMMON NOUNS:
   - Absolutely DO NOT use rare, obscure, technical, bureaucratic, academic, or uncommon compound nouns.
   - All nouns MUST be common, everyday, and familiar to any B1 learner (e.g., friend, colleague, neighbor, doctor, apartment, train, letter, car, office, kitchen, key, ticket, meeting, dinner, phone).
2. GRAMMAR IS THE SOLE DRIVER OF COMPLEXITY:
   - Length and challenge must come 100% from GRAMMATICAL STRUCTURE (subordinate clauses, relative clauses, infinitive clauses with "zu", connectors, prepositions, modal verbs, Konjunktiv II, Passive).
3. CRITICAL VARIETY & DIVERSITY RULES:
   - NEVER produce generic textbook clichés.
   - Use diverse grammatical subjects and persons across the ${count} exercises.
${recentAvoidBlock}
${lengthInstruction}

Instructions:
1. For each of the ${count} exercises, provide a realistic, natural English sentence matching its assigned topic, grammar nuance, and scenario domain.
2. Provide German hints for any verbs (with preposition/auxiliary) or prepositions tested, plus tricky everyday noun genders.
3. Provide 2 natural German reference translations per exercise (favoring natural spoken Perfekt for past actions, reserving Präteritum for modal verbs, war, hatte, es gab).
4. Explain the key grammar focus tested in German.

You MUST respond strictly with a valid JSON object matching this schema:
{
  "exercises": [
${schemaItems}
  ]
}

Respond ONLY with raw JSON. No markdown ticks, no preamble.`;

    const randomSeed = Math.floor(Math.random() * 1000000);
    const userPrompt = `Generate ${count} distinct B1 German translation challenges matching these exact specifications:

${exerciseSpecs}

TARGET LENGTH FOR ALL ${count} EXERCISES: ${targetLengthObj.label} (${targetLengthObj.wordRange})
${recentAvoidBlock}
CRITICAL MANDATES:
1. NO DIFFICULT OR UNCOMMON NOUNS: Use strictly everyday, familiar B1 vocabulary.
2. GRAMMAR-DRIVEN COMPLEXITY: Achieve sentence depth via grammar, not obscure nouns.
3. All ${count} exercises MUST be completely different from each other and from previous exercises.
Seed: ${randomSeed}`;

    const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
      apiKey,
      preferredModel: selectedModel,
      availableModels,
      prompt: userPrompt,
      systemInstruction,
      generationConfig: {
        temperature: 0.92,
        topP: 0.95
      },
      jsonMode: true,
      onFallback: ({ failedModel, nextModel }) => {
        if (!isBackground) {
          setFallbackNotice(`Modell ${failedModel} war ausgelastet. Wechsle zu ${nextModel}...`);
        }
      }
    });

    if (!isBackground && wasFallback) {
      setFallbackNotice(`⚡ Übungen über Backup-Modell (${usedModel}) generiert.`);
      setTimeout(() => setFallbackNotice(''), 6000);
    }

    const parsed = parsedJson || JSON.parse(rawJson);
    const rawList = Array.isArray(parsed?.exercises)
      ? parsed.exercises
      : (parsed?.english && parsed?.referenceTranslations ? [parsed] : []);

    const validExercises = rawList
      .filter(ex => ex?.english && Array.isArray(ex?.referenceTranslations) && ex.referenceTranslations.length > 0)
      .map((ex, idx) => {
        const meta = itemsMeta[idx];
        return {
          ...ex,
          topic: meta ? meta.effectiveTopicObj.id : topicId,
          topicName: (isMixed && meta && (!ex.topicName || !ex.topicName.includes('•')))
            ? meta.displayTopicName
            : (ex.topicName || (meta ? meta.displayTopicName : targetTopicObj.label))
        };
      });

    if (validExercises.length === 0) {
      throw new Error("Invalid exercise structure returned.");
    }

    // Record all generated exercises in history
    let nextTopicHistory = { ...topicHistoryRef.current };
    let nextRecentHistory = [...recentHistoryRef.current];

    validExercises.forEach((ex, idx) => {
      const tid = itemsMeta[idx]?.effectiveTopicObj.id || topicId;
      const historyEntry = ex.grammarFocus
        ? `${ex.english} [Grammar: ${ex.grammarFocus}]`
        : ex.english;

      const prevTopicList = nextTopicHistory[tid] || [];
      nextTopicHistory[tid] = [
        historyEntry,
        ...prevTopicList.filter(s => {
          const sText = typeof s === 'string' ? s : (s.english || '');
          return !sText.startsWith(ex.english);
        })
      ].slice(0, 10);

      nextRecentHistory = [
        historyEntry,
        ...nextRecentHistory.filter(s => {
          const sText = typeof s === 'string' ? s : (s.english || '');
          return !sText.startsWith(ex.english);
        })
      ].slice(0, 10);
    });

    topicHistoryRef.current = nextTopicHistory;
    setTopicHistory(nextTopicHistory);
    localStorage.setItem('b1_translation_topic_history', JSON.stringify(nextTopicHistory));
    recentHistoryRef.current = nextRecentHistory;
    setRecentHistory(nextRecentHistory);
    localStorage.setItem('b1_translation_history', JSON.stringify(nextRecentHistory));

    return validExercises;
  };

  const prefetchExercisesInBackground = async (count = 3, topicId = selectedTopic, lengthId = selectedLength) => {
    if (isPrefetchingRef.current || !apiKey) return;
    if (exerciseQueueRef.current.length >= 4) return;

    const reqSig = getQueueSignature(topicId, lengthId);
    isPrefetchingRef.current = true;
    setIsPrefetching(true);
    try {
      const batch = await fetchExerciseBatch(count, topicId, lengthId, true);
      if (queueSignatureRef.current === reqSig && batch.length > 0) {
        saveExerciseQueue([...exerciseQueueRef.current, ...batch], reqSig);
      }
    } catch (err) {
      console.warn("Background translation prefetch error:", err);
    } finally {
      isPrefetchingRef.current = false;
      setIsPrefetching(false);
    }
  };

  // Analyze a custom English sentence provided by the user
  const handleAnalyzeCustomSentence = async (customSentence) => {
    const sentenceToUse = (customSentence || customSentenceText).trim();
    if (!sentenceToUse) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }
    if (isCustomListening && customRecRef.current) {
      customRecRef.current.stop();
      setIsCustomListening(false);
    }

    setIsGenerating(true);
    setFallbackNotice('');
    setUserTranslation('');
    setEvaluation(null);

    // If no API key is provided, prompt user to enter one
    if (!apiKey) {
      setShowKeyInput(true);
      setFallbackNotice('⚠️ Bitte gib deinen Gemini API-Schlüssel ein, um eigene Sätze zu analysieren.');
      setIsGenerating(false);
      return;
    }

    const systemInstruction = `You are an expert German teacher and linguist specializing in B1 Goethe/Telc exam preparation.
The user has provided a custom English sentence that they want to practice translating into German.

User's English Sentence: "${sentenceToUse}"

Your task is to:
1. Identify the primary B1/B2 German grammatical topic and structure needed to translate this sentence (e.g., "Subordinate Clauses (obwohl / weil)", "Zu + Infinitive (um...zu / ohne...zu / anstatt...zu)", "Passive Voice (Vorgangspassiv)", "Two-way Prepositions (Wechselpräpositionen)", "Konjunktiv II", "Modal Verbs", "Relative Clauses", etc.).
2. Extract key nouns, difficult verbs, and specialized prepositions/phrases from the sentence and provide high-quality vocabulary hints in German:
   - For nouns: include the definite article (der/die/das) and plural form (e.g., "das Flugzeug (-e)").
   - For verbs: include the infinitive and if irregular or takes a preposition/case, provide that (e.g., "buchen (hat gebucht)", "warten auf + Akk", "sich verspäten").
   - For idioms/prepositions: provide the natural German phrasing.
3. Provide 2-3 natural, idiomatic, and grammatically flawless German translations (at standard B1/B2 level).
4. Provide a clear explanation in German of the main grammar points tested (e.g., word order / Verbletztstellung, case government, tense selection).

You MUST respond strictly with a valid JSON object matching this schema:
{
  "english": "${sentenceToUse.replace(/"/g, '\\"')}",
  "topicName": "Custom: <Short Grammar Topic Identified>",
  "lengthType": "custom",
  "scenarioDomain": "Custom Sentence",
  "grammarFocus": "Explanation in German of key grammar rules and word order for this translation",
  "hints": [
    { "english": "noun/verb/phrase in English", "german": "der/die/das ... or verb with preposition" }
  ],
  "referenceTranslations": [
    "Most natural German translation 1",
    "Alternative natural German translation 2"
  ]
}

Respond ONLY with raw JSON. No markdown ticks, no preamble.`;

    try {
      const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: `Analyze this custom English sentence for German translation practice: "${sentenceToUse}"`,
        systemInstruction,
        generationConfig: {
          temperature: 0.25,
          topP: 0.95
        },
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          setFallbackNotice(`Modell ${failedModel} war ausgelastet. Wechsle zu ${nextModel}...`);
        }
      });

      if (wasFallback) {
        setFallbackNotice(`⚡ Übung über Backup-Modell (${usedModel}) generiert.`);
        setTimeout(() => setFallbackNotice(''), 6000);
      }

      const parsed = parsedJson || JSON.parse(rawJson);
      parsed.english = sentenceToUse;
      if (!parsed.referenceTranslations || parsed.referenceTranslations.length === 0) {
        throw new Error("Missing reference translations.");
      }
      setCurrentExercise(parsed);
      setShowCustomModal(false);
      setCustomSentenceText('');
    } catch (err) {
      console.error("Failed to analyze custom sentence with Gemini:", err);
      setFallbackNotice("⚠️ Fehler bei der Analyse des Satzes mit Gemini. Bitte versuche es erneut.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Evaluate the user's translation
  const handleCheckTranslation = async (e) => {
    if (e) e.preventDefault();
    if (!userTranslation.trim() || !currentExercise) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
    }

    setIsEvaluating(true);
    setFallbackNotice('');

    // Trigger background prefetch while evaluating so the next exercises are ready
    if (apiKey && exerciseQueueRef.current.length < 4) {
      prefetchExercisesInBackground(3, selectedTopic, selectedLength);
    }

    // If no API key, use client-side heuristic comparison
    if (!apiKey) {
      const cleanUser = userTranslation.trim().toLowerCase().replace(/[.,!?;:]/g, '');
      const matches = currentExercise.referenceTranslations.some(ref => {
        const cleanRef = ref.toLowerCase().replace(/[.,!?;:]/g, '');
        return cleanRef === cleanUser;
      });

      const fallbackEval = {
        isCorrect: matches,
        score: matches ? 100 : 70,
        rating: matches ? 'excellent' : 'good',
        bestTranslation: currentExercise.referenceTranslations[0],
        alternativeTranslations: currentExercise.referenceTranslations.slice(1),
        feedback: matches 
          ? "Perfect translation! Your formulation matches the reference solution exactly." 
          : "Good attempt! Compare your answer with the model solutions below.",
        corrections: matches ? [] : [
          {
            original: userTranslation,
            corrected: currentExercise.referenceTranslations[0],
            explanation: `Pay attention to the target focus: ${currentExercise.grammarFocus || 'Correct sentence structure and case'}.`
          }
        ],
        grammarNotes: currentExercise.grammarFocus || "Pay attention to word order and correct conjugation."
      };

      setEvaluation(fallbackEval);
      setStats(prev => ({
        totalSolved: prev.totalSolved + 1,
        correct: matches ? prev.correct + 1 : prev.correct,
        streak: matches ? prev.streak + 1 : 0
      }));
      setIsEvaluating(false);
      return;
    }

    const evalSystemInstruction = `You are a strict yet encouraging German language examiner evaluating an English-speaking B1 student's translation into German.
English Source Sentence: "${currentExercise.english}"
Target Grammar Focus: "${currentExercise.grammarFocus}"
Reference Translations: ${JSON.stringify(currentExercise.referenceTranslations)}

The user submitted this German translation:
"${userTranslation.trim()}"

CRITICAL LANGUAGE REQUIREMENT:
All feedback, evaluation remarks, correction explanations, and grammar notes MUST BE WRITTEN IN ENGLISH (not German) so the student clearly understands what was correct, where mistakes occurred, and how to improve.

Evaluation Guidelines:
1. Meaning & Accuracy: Does the German translation faithfully convey the meaning of the English source?
2. SPOKEN PAST TENSE DIRECTIVE (PERFEKT PREFERRED OVER PRÄTERITUM):
   - The student will almost always use Perfekt (haben/sein + Partizip II) instead of Präteritum for past actions.
   - NEVER penalize, deduct points, or mark Perfekt as an error when describing past actions (e.g. 'ich habe gearbeitet', 'wir sind gefahren', 'er hat angerufen'). Both are valid, and Perfekt is the authentic spoken German norm!
   - In all your corrections, recommendations, and 'bestTranslation' suggestions, ALWAYS respect and favor Perfekt rather than written/bookish Präteritum, as long as it continues sounding natural to speak.
   - Only recommend Präteritum where native German speakers truly prefer it in spoken German (specifically: 'war', 'hatte', 'konnte', 'musste', 'wollte', 'durfte', 'sollte', or 'es gab'). Full action verbs must remain in natural spoken Perfekt.
3. Grammatical Precision: Check verb position (V2 in main clauses, verb at end in subordinate clauses), auxiliary verbs, case inflections (Nominativ, Akkusativ, Dativ, Genitiv), adjective endings, and prepositions.
4. Scoring & Deduction:
   - Score >= 80: Mark "isCorrect": true. Minor punctuation or capitalization slips should deduct only 5-10 points.
   - Significant grammatical errors (wrong case, misplaced verb, wrong preposition): deduct accordingly and mark "isCorrect": false if score < 80.
5. Constructive Feedback: Write encouraging, pedagogical feedback IN ENGLISH explaining how well the student met the challenge and highlighting key grammar points.
6. Corrections Breakdown: If there are any mistakes or suboptimal word choices, list each one with:
   - "original": the exact German mistake from the student's translation
   - "corrected": the corrected German formulation
   - "explanation": a concise, clear explanation IN ENGLISH explaining the rule (e.g., "The verb must move to the end in a subordinate clause introduced by 'weil'", "The preposition 'mit' always requires Dative case", etc.)

Output ONLY a JSON object matching this schema:
{
  "isCorrect": boolean (true if score >= 80),
  "score": integer (0 to 100),
  "rating": "excellent" | "good" | "needs_work",
  "bestTranslation": "Best natural German sentence (favoring Perfekt for past actions)",
  "alternativeTranslations": ["Alternative valid German sentence"],
  "feedback": "Encouraging, clear explanation written strictly in English (2-3 sentences)",
  "corrections": [
    {
      "original": "part with mistake in German",
      "corrected": "corrected German version",
      "explanation": "Clear grammatical explanation written strictly in English"
    }
  ],
  "grammarNotes": "Quick rule reminder written strictly in English for future practice"
}
Output raw JSON only.`;

    try {
      const { parsedJson, text: rawJson, usedModel, wasFallback } = await queryGemini({
        apiKey,
        preferredModel: selectedModel,
        availableModels,
        prompt: `Evaluate this German translation attempt for the English sentence: "${currentExercise.english}".
Student's German translation: "${userTranslation.trim()}"

NOTE: The student will almost always be using Perfekt instead of Präteritum for past actions, so provide feedback and recommendations based on Perfekt, as long as it continues sounding natural to speak.
CRITICAL: Provide all feedback, explanations, and notes strictly in ENGLISH.`,
        systemInstruction: evalSystemInstruction,
        jsonMode: true,
        onFallback: ({ failedModel, nextModel }) => {
          setFallbackNotice(`Modell ${failedModel} war ausgelastet. Wechsle zu ${nextModel}...`);
        }
      });

      if (wasFallback) {
        setFallbackNotice(`⚡ Bewertung über Backup-Modell (${usedModel}) generiert.`);
        setTimeout(() => setFallbackNotice(''), 6000);
      }

      const evalData = parsedJson || JSON.parse(rawJson);
      setEvaluation(evalData);

      setStats(prev => ({
        totalSolved: prev.totalSolved + 1,
        correct: evalData.isCorrect ? prev.correct + 1 : prev.correct,
        streak: evalData.isCorrect ? prev.streak + 1 : 0
      }));
    } catch (err) {
      console.error("Evaluation error:", err);
      setFallbackNotice(`⚠️ Fehler bei der Bewertung: ${err.message}`);
    } finally {
      setIsEvaluating(false);
    }
  };

  // Do not auto-generate on mount; wait for user to click button like in Grammar
  useEffect(() => {
    // Keep empty mount effect for any one-time initializations if needed
  }, []);

  const handleSaveKey = (e) => {
    e.preventDefault();
    if (tempKey.trim()) {
      localStorage.setItem('b1_gemini_api_key', tempKey.trim());
      setApiKey(tempKey.trim());
      setShowKeyInput(false);
      setTempKey('');
    }
  };

  const handleRemoveKey = () => {
    if (window.confirm("Are you sure you want to remove the Gemini API Key from this browser?")) {
      localStorage.removeItem('b1_gemini_api_key');
      setApiKey('');
      setShowKeyInput(true);
    }
  };

  const speakText = (text) => {
    if (window.speakGerman) {
      window.speakGerman(text);
    }
  };

  const deckWeightsTotal = SYLLABUS_TOPICS.reduce((acc, t) => acc + (topicWeights[t.id] || 0), 0);
  const deckRemainingTotal = SYLLABUS_TOPICS.reduce((acc, t) => acc + (deckRemaining[t.id] || 0), 0);

  return (
    <div className="flashcard-layout animate-fade-in" style={{ maxWidth: '850px', width: '100%', gap: '20px' }}>
      
      {/* Top Header Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>🌐</span>
            <span>B1 Deutsch Übersetzer & Satz-Trainer</span>
          </div>
          {/* Quick Streak & Solved counter */}
          <div style={{ display: 'flex', gap: '8px', fontSize: '11px' }}>
            <span style={{ background: 'rgba(234, 179, 8, 0.15)', color: '#facc15', padding: '2px 8px', borderRadius: '12px', border: '1px solid rgba(234, 179, 8, 0.3)' }}>
              🔥 Streak: {stats.streak}
            </span>
            <span style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', padding: '2px 8px', borderRadius: '12px', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
              ✓ {stats.correct}/{stats.totalSolved}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <select
            value={selectedModel}
            onChange={(e) => {
              setSelectedModel(e.target.value);
              localStorage.setItem('b1_gemini_selected_model', e.target.value);
            }}
            style={{
              fontSize: '11px',
              padding: '2px 8px',
              height: '28px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid var(--border-color)',
              color: '#fff',
              borderRadius: '8px',
              cursor: 'pointer'
            }}
            title="Choose Gemini Model"
          >
            {availableModels.map(model => (
              <option key={model} value={model} style={{ background: '#090a0f', color: '#fff' }}>
                {model}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleRemoveKey}
            className="sound-btn"
            title="Manage Gemini API Key"
            style={{ fontSize: '12px', padding: '4px 10px', height: '28px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)', borderRadius: '8px' }}
          >
            ⚙️ Key
          </button>
        </div>
      </div>

      {/* Fallback notification indicator */}
      {fallbackNotice && (
        <div style={{
          width: '100%',
          padding: '8px 12px',
          background: 'rgba(234, 179, 8, 0.15)',
          border: '1px solid rgba(234, 179, 8, 0.35)',
          borderRadius: '10px',
          color: '#facc15',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span>🔄</span>
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* API Key Modal if requested */}
      {showKeyInput && (
        <div className="glass-card" style={{ width: '100%', padding: '20px', background: 'rgba(20, 22, 35, 0.95)', border: '1px solid var(--color-conn)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h4 style={{ margin: 0, fontSize: '15px', color: '#fff' }}>🔑 Gemini API-Schlüssel</h4>
            {apiKey && (
              <button type="button" onClick={() => setShowKeyInput(false)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '16px' }}>✕</button>
            )}
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '14px', lineHeight: 1.5 }}>
            Gib deinen kostenlosen Google Gemini API-Schlüssel ein, um unbegrenzte, abwechslungsreiche B1-Übungen und präzises Grammatik-Feedback zu erhalten.
          </p>
          <form onSubmit={handleSaveKey} style={{ display: 'flex', gap: '8px' }}>
            <input
              type="password"
              placeholder="AIzaSy..."
              value={tempKey}
              onChange={(e) => setTempKey(e.target.value)}
              style={{
                flexGrow: 1,
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'rgba(255, 255, 255, 0.05)',
                color: '#fff',
                fontSize: '13px'
              }}
            />
            <button type="submit" className="feedback-btn good" style={{ padding: '10px 20px', fontSize: '13px', width: 'auto', maxWidth: 'none', minHeight: 'auto' }}>
              Speichern
            </button>
          </form>
        </div>
      )}

      {/* Topic Selection Carousel / Pill Bar */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', fontWeight: '700' }}>
            Grammatik-Thema / Topic Focus
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleOpenWeightsModal}
              style={{
                padding: '5px 12px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: '600',
                background: 'rgba(139, 92, 246, 0.15)',
                border: '1px solid rgba(139, 92, 246, 0.4)',
                color: '#c084fc',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease'
              }}
              title="Themen-Gewichtung manuell bearbeiten"
            >
              <span>⚖️ Edit Weights</span>
              <span style={{ fontSize: '11px', opacity: 0.85 }}>({deckRemainingTotal}/{deckWeightsTotal} left)</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCustomModal(prev => !prev)}
              style={{
                background: showCustomModal 
                  ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(234, 88, 12, 0.3))' 
                  : 'rgba(245, 158, 11, 0.1)',
                border: showCustomModal ? '1px solid #fbbf24' : '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: '8px',
                padding: '5px 12px',
                color: '#fbbf24',
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.2s ease',
                boxShadow: showCustomModal ? '0 0 10px rgba(245, 158, 11, 0.2)' : 'none'
              }}
              title="Eigenen englischen Satz eingeben und analysieren lassen"
            >
              <span>✏️</span>
              <span>{showCustomModal ? 'Eingabe schließen' : 'Eigener Satz'}</span>
            </button>

            <button
              type="button"
              onClick={() => generateNewExercise(selectedTopic, selectedLength)}
              disabled={isGenerating}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--color-verb)',
                fontSize: '12px',
                fontWeight: '600',
                cursor: isGenerating ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <span>🔄</span>
              <span>{isGenerating ? 'Generiere...' : 'Neue Übung'}</span>
            </button>
          </div>
        </div>

        {/* Floating Modal Overlay for Editing Translation Weights */}
        {showDeckModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(5, 7, 15, 0.8)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px'
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowDeckModal(false);
            }}
          >
            <div
              className="glass-card animate-fade-in"
              style={{
                width: '100%',
                maxWidth: '720px',
                maxHeight: '90vh',
                overflowY: 'auto',
                background: 'rgba(20, 18, 35, 0.98)',
                border: '1px solid rgba(139, 92, 246, 0.45)',
                borderRadius: '16px',
                boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
                padding: '24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}
            >
              {/* Dialog Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '12px' }}>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: '800', color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>⚖️ Edit Translation Topic Weights</span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '4px 0 0 0', lineHeight: 1.4 }}>
                    Lege für jedes B1-Thema ein manuelles Kontingent fest. Du kannst <strong>beliebige Zahlen</strong> eingeben (sie müssen sich nicht zu 50 oder einer bestimmten Summe addieren). Im Mixed-Modus wird nach diesen Quoten trainiert.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeckModal(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}
                >
                  ✕
                </button>
              </div>

              {/* Quick controls: Set All + Presets */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'rgba(255,255,255,0.03)', padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: '600' }}>Alle Themen setzen auf:</span>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={setAllTopicVal}
                    onChange={(e) => setSetAllTopicVal(e.target.value)}
                    style={{
                      width: '60px',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: '1px solid var(--border-color)',
                      background: 'rgba(0,0,0,0.4)',
                      color: '#fff',
                      fontSize: '12px',
                      textAlign: 'center'
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleApplySetAllTopics}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      background: 'rgba(139, 92, 246, 0.25)',
                      border: '1px solid rgba(139, 92, 246, 0.4)',
                      color: '#c084fc',
                      fontSize: '11.5px',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    Auf alle anwenden
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>Vorlagen:</span>
                  {[
                    { id: 'equal_5', label: 'Ausgeglichen (je 5)' },
                    { id: 'equal_10', label: 'Groß (je 10)' },
                    { id: 'equal_3', label: 'Kompakt (je 3)' },
                    { id: 'clauses_focus', label: 'Relativ- & Nebensätze' },
                    { id: 'verbs_tenses_focus', label: 'Zeiten & Verben' }
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleTopicPresetInDialog(p.id)}
                      style={{
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '8px',
                        padding: '2px 8px',
                        fontSize: '11px',
                        color: '#e2e8f0',
                        cursor: 'pointer'
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Grid of 10 syllabus topics with manual input */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
                {SYLLABUS_TOPICS.map(topic => {
                  const val = tempTopicWeights[topic.id] ?? 0;
                  return (
                    <div key={topic.id} style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: val === 0 ? 'rgba(239, 68, 68, 0.06)' : 'rgba(0, 0, 0, 0.25)',
                      border: '1px solid rgba(255, 255, 255, 0.06)'
                    }}>
                      <div>
                        <div style={{ fontSize: '12.5px', fontWeight: '700', color: val === 0 ? 'var(--text-muted)' : '#fff' }}>
                          {topic.label}
                        </div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {topic.desc}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <button
                          type="button"
                          onClick={() => handleTempTopicWeightDelta(topic.id, -1)}
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '4px 0 0 4px',
                            border: '1px solid rgba(255,255,255,0.15)',
                            background: 'rgba(255,255,255,0.06)',
                            color: '#fff',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min="0"
                          max="999"
                          value={val}
                          onChange={(e) => handleTempTopicWeightChange(topic.id, e.target.value)}
                          style={{
                            width: '46px',
                            height: '24px',
                            padding: '0 2px',
                            textAlign: 'center',
                            borderRadius: 0,
                            border: '1px solid rgba(255,255,255,0.15)',
                            borderLeft: 'none',
                            borderRight: 'none',
                            background: 'rgba(0,0,0,0.5)',
                            color: '#fff',
                            fontSize: '12.5px',
                            fontWeight: '700'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleTempTopicWeightDelta(topic.id, 1)}
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '0 4px 4px 0',
                            border: '1px solid rgba(255,255,255,0.15)',
                            background: 'rgba(255,255,255,0.06)',
                            color: '#fff',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Dialog Footer */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Gesamte Deck-Summe: <strong style={{ color: '#fff' }}>{Object.values(tempTopicWeights).reduce((a, b) => a + (b || 0), 0)} Fragen</strong>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setShowDeckModal(false)}
                    className="nav-button"
                    style={{ padding: '8px 14px', fontSize: '12px' }}
                  >
                    Abbrechen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveTopicWeightsModal(true)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      background: 'rgba(139, 92, 246, 0.25)',
                      border: '1px solid rgba(139, 92, 246, 0.5)',
                      color: '#c084fc',
                      fontSize: '12px',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    🔄 Speichern & Deck auffüllen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveTopicWeightsModal(false)}
                    className="feedback-btn good"
                    style={{
                      padding: '8px 18px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: '700',
                      width: 'auto',
                      maxWidth: 'none',
                      minHeight: 'auto'
                    }}
                  >
                    💾 Speichern
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Custom English Sentence Input Card */}
        {showCustomModal && (
          <div className="glass-card" style={{
            width: '100%',
            padding: '18px 20px',
            background: 'rgba(26, 22, 40, 0.95)',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            borderRadius: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.35)',
            boxSizing: 'border-box'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>✍️</span>
                <span style={{ fontSize: '13px', fontWeight: '700', color: '#fff' }}>
                  Eigener englischer Satz / Custom Sentence Practice
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '16px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
              Gib einen beliebigen englischen Satz ein (oder diktiere ihn per Mikrofon). Gemini ermittelt automatisch die Grammatikstruktur, Wortschatz-Tipps (Nomen mit Artikeln, Verben) und Musterlösungen zum Üben.
            </p>

            <div style={{ position: 'relative', width: '100%' }}>
              <textarea
                value={customSentenceText}
                onChange={(e) => setCustomSentenceText(e.target.value)}
                placeholder="z.B. Although I had a lot of work today, I managed to finish the presentation before five o'clock..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '12px 48px 12px 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  background: 'rgba(0, 0, 0, 0.35)',
                  color: '#fff',
                  fontSize: '14px',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                  lineHeight: 1.5,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    handleAnalyzeCustomSentence(customSentenceText);
                  }
                }}
              />
              <button
                type="button"
                onClick={toggleCustomSpeech}
                title={isCustomListening ? "Aufnahme stoppen" : "Auf Englisch sprechen (Speech-to-Text)"}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '10px',
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: 'none',
                  background: isCustomListening ? '#ef4444' : 'rgba(255, 255, 255, 0.08)',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '14px',
                  transition: 'all 0.2s ease'
                }}
              >
                {isCustomListening ? '⏹️' : '🎙️'}
              </button>
            </div>

            {/* Quick Inspiration Chips */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                Beispiele / Quick Examples:
              </span>
              {[
                "Although the weather was bad, we enjoyed our weekend trip to Munich.",
                "Could you please explain how to register my new address at the city hall?",
                "If we had reserved the train tickets earlier, we would have saved a lot of money.",
                "The project manager asked all colleagues to submit their reports by Friday."
              ].map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCustomSentenceText(ex)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '12px',
                    padding: '3px 9px',
                    fontSize: '11px',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    maxWidth: '220px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                  title={ex}
                >
                  "{ex}"
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="nav-button"
                style={{ padding: '8px 16px', fontSize: '12px' }}
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => handleAnalyzeCustomSentence(customSentenceText)}
                disabled={!customSentenceText.trim() || isGenerating}
                className="feedback-btn good"
                style={{
                  padding: '9px 20px',
                  fontSize: '13px',
                  width: 'auto',
                  maxWidth: 'none',
                  minHeight: 'auto',
                  background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                  color: '#fff',
                  fontWeight: '700',
                  opacity: (!customSentenceText.trim() || isGenerating) ? 0.5 : 1,
                  cursor: (!customSentenceText.trim() || isGenerating) ? 'not-allowed' : 'pointer'
                }}
              >
                {isGenerating ? 'Analysiere Satz...' : '🚀 Satz analysieren & üben'}
              </button>
            </div>
          </div>
        )}

        <div style={{
          display: 'flex',
          gap: '8px',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
          paddingBottom: '6px',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none'
        }}>
          {TRANSLATION_TOPICS.map(topic => {
            const isSelected = selectedTopic === topic.id;
            const isMixed = topic.id === 'mixed';
            const remCount = isMixed
              ? deckRemainingTotal
              : (deckRemaining[topic.id] ?? (topicWeights[topic.id] || 5));

            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => {
                  setSelectedTopic(topic.id);
                  generateNewExercise(topic.id, selectedLength);
                }}
                disabled={isGenerating}
                style={{
                  flexShrink: 0,
                  padding: '7px 14px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: isSelected ? '700' : '500',
                  border: isSelected ? '1px solid var(--color-conn)' : '1px solid var(--border-color)',
                  background: isSelected 
                    ? 'linear-gradient(135deg, rgba(139, 92, 246, 0.3), rgba(59, 130, 246, 0.3))' 
                    : 'rgba(255, 255, 255, 0.03)',
                  color: isSelected ? '#fff' : (remCount === 0 && !isMixed ? 'var(--text-muted)' : 'var(--text-secondary)'),
                  cursor: isGenerating ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s ease',
                  boxShadow: isSelected ? '0 2px 8px rgba(139, 92, 246, 0.2)' : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
                title={topic.desc}
              >
                <span>{topic.label}</span>
                <span style={{
                  fontSize: '10px',
                  padding: '1px 5px',
                  borderRadius: '8px',
                  background: remCount === 0 && !isMixed 
                    ? 'rgba(239, 68, 68, 0.2)' 
                    : (isSelected ? 'rgba(255,255,255,0.2)' : 'rgba(255, 255, 255, 0.06)'),
                  color: remCount === 0 && !isMixed ? '#ef4444' : 'inherit'
                }}>
                  {remCount}
                </span>
              </button>
            );
          })}
        </div>

        {/* Sentence Length Selector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)', fontWeight: '700' }}>
              Satzlänge / Sentence Length
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              {SENTENCE_LENGTHS.find(l => l.id === selectedLength)?.desc}
            </span>
          </div>

          <div style={{
            display: 'flex',
            gap: '8px',
            overflowX: 'auto',
            whiteSpace: 'nowrap',
            paddingBottom: '4px',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none'
          }}>
            {SENTENCE_LENGTHS.map(len => {
              const isSelected = selectedLength === len.id;
              return (
                <button
                  key={len.id}
                  type="button"
                  onClick={() => {
                    setSelectedLength(len.id);
                    localStorage.setItem('b1_translation_length', len.id);
                    generateNewExercise(selectedTopic, len.id);
                  }}
                  disabled={isGenerating}
                  style={{
                    flexShrink: 0,
                    padding: '6px 14px',
                    borderRadius: '18px',
                    fontSize: '12px',
                    fontWeight: isSelected ? '700' : '500',
                    border: isSelected ? '1px solid var(--color-noun)' : '1px solid var(--border-color)',
                    background: isSelected 
                      ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.25), rgba(234, 88, 12, 0.25))' 
                      : 'rgba(255, 255, 255, 0.03)',
                    color: isSelected ? '#fff' : 'var(--text-secondary)',
                    cursor: isGenerating ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s ease',
                    boxShadow: isSelected ? '0 2px 8px rgba(245, 158, 11, 0.2)' : 'none'
                  }}
                  title={`${len.desc} (${len.wordRange})`}
                >
                  <span>{len.label}</span>
                  <span style={{ fontSize: '10px', opacity: 0.75, marginLeft: '6px' }}>
                    ({len.wordRange})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Exercise Card */}
      <div className="glass-card" style={{ width: '100%', padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', position: 'relative' }}>
        
        {isGenerating ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '50px 20px', gap: '16px' }}>
            <div className="voice-pulse" style={{ width: '48px', height: '48px', border: '3px solid var(--color-conn)', borderRadius: '50%', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
            <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0, textAlign: 'center' }}>
              Generiere 6 B1-Übersetzungsaufgaben (1 sofort + 5 im Puffer)...
            </p>
          </div>
        ) : currentExercise ? (
          <>
            {/* Exercise Source Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '3px 10px',
                    borderRadius: '12px',
                    background: currentExercise.lengthType === 'custom' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(139, 92, 246, 0.15)',
                    color: currentExercise.lengthType === 'custom' ? '#fbbf24' : 'var(--color-conn)',
                    border: currentExercise.lengthType === 'custom' ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(139, 92, 246, 0.3)'
                  }}>
                    {selectedTopic === 'mixed' && !evaluation
                      ? '🎲 Mixed B1'
                      : (currentExercise.topicName || 'B1 German Exercise')}
                  </span>
                  {currentExercise.scenarioDomain && (
                    <span style={{
                      fontSize: '11px',
                      fontWeight: '600',
                      padding: '3px 9px',
                      borderRadius: '12px',
                      background: currentExercise.lengthType === 'custom' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(59, 130, 246, 0.12)',
                      color: currentExercise.lengthType === 'custom' ? '#fbbf24' : 'var(--color-verb)',
                      border: currentExercise.lengthType === 'custom' ? '1px solid rgba(245, 158, 11, 0.25)' : '1px solid rgba(59, 130, 246, 0.25)'
                    }}>
                      Context: {currentExercise.scenarioDomain}
                    </span>
                  )}
                  {currentExercise.english && (
                    <span style={{
                      fontSize: '11px',
                      fontWeight: '600',
                      padding: '3px 9px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.04)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-color)'
                    }}>
                      {(() => {
                        const wordCount = currentExercise.english.trim().split(/\s+/).length;
                        const lenObj = SENTENCE_LENGTHS.find(l => l.id === selectedLength);
                        return currentExercise.lengthType === 'custom'
                          ? `✏️ Custom: ${wordCount} words`
                          : `${lenObj ? lenObj.label : 'Length'}: ${wordCount} words`;
                      })()}
                    </span>
                  )}
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Translate to German
                  </span>
                  {apiKey && (
                    <span style={{
                      fontSize: '10.5px',
                      fontWeight: '700',
                      padding: '2px 8px',
                      borderRadius: '10px',
                      background: 'rgba(16, 185, 129, 0.12)',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      color: '#6ee7b7'
                    }}>
                      ⚡ {exerciseQueue.length} im Puffer{isPrefetching ? ' · 🔄 +3...' : ''}
                    </span>
                  )}
                </div>

                {/* Hints Toggle */}
                {currentExercise.hints && currentExercise.hints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHints(prev => !prev)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: showHints ? 'var(--color-noun)' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>💡</span>
                    <span>{showHints ? 'Wortschatz-Tipps ausblenden' : 'Wortschatz-Tipps anzeigen'}</span>
                  </button>
                )}
              </div>

              {/* English Prompt Sentence */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid var(--border-color)',
                borderRadius: '14px',
                padding: '18px 20px',
                fontSize: '17px',
                fontWeight: '600',
                color: '#fff',
                lineHeight: 1.5,
                boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)'
              }}>
                "{currentExercise.english}"
              </div>

              {/* Vocabulary Hints Pill Box */}
              {showHints && currentExercise.hints && currentExercise.hints.length > 0 && (
                <div style={{
                  background: 'rgba(245, 158, 11, 0.05)',
                  border: '1px solid rgba(245, 158, 11, 0.2)',
                  borderRadius: '12px',
                  padding: '12px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>💡</span>
                    <span>Wortschatz-Tipps / Vocabulary Hints:</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {currentExercise.hints.map((hint, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: 'rgba(255, 255, 255, 0.04)',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          borderRadius: '8px',
                          padding: '4px 10px',
                          fontSize: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px'
                        }}
                      >
                        <span style={{ color: 'var(--text-secondary)' }}>{hint.english}:</span>
                        <strong style={{ color: '#fff' }}>{hint.german}</strong>
                        <button
                          type="button"
                          onClick={() => speakText(hint.german.replace(/\(.*?\)/g, ''))}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: '11px', color: 'var(--color-verb)' }}
                          title="Aussprache hören"
                        >
                          🔊
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Translation Input Area */}
            <form onSubmit={handleCheckTranslation} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ position: 'relative', width: '100%' }}>
                <textarea
                  value={userTranslation}
                  onChange={(e) => setUserTranslation(e.target.value)}
                  placeholder="✍️ Sprich oder tippe deine deutsche Übersetzung hier..."
                  rows={3}
                  disabled={isEvaluating}
                  style={{
                    width: '100%',
                    padding: '14px 48px 14px 16px',
                    borderRadius: '14px',
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: isListening ? '1.5px solid #ef4444' : '1px solid var(--border-color)',
                    color: '#fff',
                    fontSize: '15px',
                    lineHeight: 1.5,
                    resize: 'vertical',
                    boxSizing: 'border-box',
                    outline: 'none',
                    boxShadow: isListening ? '0 0 14px rgba(239, 68, 68, 0.3)' : 'none'
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      handleCheckTranslation(e);
                    }
                  }}
                />

                {/* Voice-to-Text Microphone Button inside input corner */}
                <button
                  type="button"
                  onClick={toggleSpeech}
                  title={isListening ? "Aufnahme stoppen" : "Auf Deutsch sprechen (Voice-to-Text)"}
                  style={{
                    position: 'absolute',
                    right: '12px',
                    top: '12px',
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    border: 'none',
                    background: isListening ? '#ef4444' : 'rgba(255, 255, 255, 0.08)',
                    color: '#fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '16px',
                    transition: 'all 0.2s ease',
                    boxShadow: isListening ? '0 0 10px rgba(239, 68, 68, 0.6)' : 'none'
                  }}
                >
                  {isListening ? '⏹️' : '🎙️'}
                </button>
              </div>

              {/* Listening Active Pulse Banner */}
              {isListening && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: '#ef4444',
                  fontWeight: '600',
                  animation: 'pulse 1.5s infinite'
                }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
                  <span>Zuhören aktiv... Sprich deinen deutschen Satz (z.B. "Gestern musste ich...")</span>
                </div>
              )}

              {/* Action Buttons Row */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {userTranslation && (
                    <button
                      type="button"
                      onClick={() => setUserTranslation('')}
                      style={{
                        padding: '8px 14px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        color: 'var(--text-secondary)',
                        fontSize: '12px',
                        cursor: 'pointer'
                      }}
                    >
                      Löschen
                    </button>
                  )}
                  {evaluation && (
                    <>
                      {currentExercise.lengthType === 'custom' && (
                        <button
                          type="button"
                          onClick={() => setShowCustomModal(true)}
                          className="nav-button"
                          style={{ padding: '8px 14px', fontSize: '13px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)' }}
                        >
                          ✏️ Neuer eigener Satz
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => generateNewExercise(selectedTopic, selectedLength)}
                        className="nav-button"
                        style={{ padding: '8px 16px', fontSize: '13px', background: 'rgba(255, 255, 255, 0.06)' }}
                      >
                        {exerciseQueue.length >= 1 ? 'Nächste Übung (Sofort) ⚡ ➔' : 'Nächste Übung ➔'}
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!userTranslation.trim() || isEvaluating}
                  className="feedback-btn good"
                  style={{
                    padding: '12px 24px',
                    fontSize: '14px',
                    fontWeight: '700',
                    width: 'auto',
                    maxWidth: 'none',
                    minHeight: 'auto',
                    opacity: (!userTranslation.trim() || isEvaluating) ? 0.5 : 1,
                    cursor: (!userTranslation.trim() || isEvaluating) ? 'not-allowed' : 'pointer'
                  }}
                >
                  {isEvaluating ? 'Überprüfe Übersetzung...' : 'Übersetzung prüfen ✨'}
                </button>
              </div>
            </form>

            {/* Evaluation Results Card */}
            {evaluation && (
              <div style={{
                marginTop: '10px',
                padding: '20px',
                borderRadius: '16px',
                background: evaluation.isCorrect ? 'rgba(34, 197, 94, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                border: evaluation.isCorrect ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}>
                {/* Result Status Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '20px' }}>
                      {evaluation.isCorrect ? '🎉' : '✍️'}
                    </span>
                    <span style={{
                      fontSize: '15px',
                      fontWeight: '800',
                      color: evaluation.isCorrect ? '#4ade80' : '#f87171'
                    }}>
                      {evaluation.score >= 90 ? 'Hervorragend! / Excellent' : (evaluation.isCorrect ? 'Sehr gut!' : 'Verbesserungswürdig')}
                    </span>
                    <span style={{
                      fontSize: '12px',
                      padding: '2px 8px',
                      borderRadius: '10px',
                      background: evaluation.isCorrect ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                      color: evaluation.isCorrect ? '#4ade80' : '#f87171',
                      fontWeight: '700'
                    }}>
                      {evaluation.score}/100
                    </span>
                    {selectedTopic === 'mixed' && currentExercise.topicName && (
                      <span style={{
                        fontSize: '11px',
                        padding: '2px 9px',
                        borderRadius: '10px',
                        background: 'rgba(139, 92, 246, 0.2)',
                        color: 'var(--color-conn)',
                        fontWeight: '700',
                        border: '1px solid rgba(139, 92, 246, 0.35)'
                      }}>
                        Thema: {currentExercise.topicName.replace('🎲 Mixed B1 • ', '')}
                      </span>
                    )}
                  </div>

                  {/* Audio button for best translation */}
                  <button
                    type="button"
                    onClick={() => speakText(evaluation.bestTranslation)}
                    className="sound-btn"
                    title="Musterlösung auf Deutsch anhören"
                    style={{ fontSize: '13px', padding: '6px 12px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '10px', color: '#fff', display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <span>🔊</span>
                    <span>Anhören</span>
                  </button>
                </div>

                {/* Explanation text */}
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-primary)', lineHeight: 1.6 }}>
                  {evaluation.feedback}
                </p>

                {/* Corrections breakdown if any */}
                {evaluation.corrections && evaluation.corrections.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-muted)' }}>
                      Corrections & Notes:
                    </span>
                    {evaluation.corrections.map((corr, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: 'rgba(0, 0, 0, 0.25)',
                          borderRadius: '10px',
                          padding: '10px 14px',
                          border: '1px solid rgba(255, 255, 255, 0.06)',
                          fontSize: '13px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px'
                        }}
                      >
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <span style={{ color: '#f87171', textDecoration: 'line-through' }}>{corr.original}</span>
                          <span style={{ color: 'var(--text-muted)' }}>➔</span>
                          <strong style={{ color: '#4ade80' }}>{corr.corrected}</strong>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {corr.explanation}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Grammar Tip if provided */}
                {evaluation.grammarNotes && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.25)',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                    color: '#93c5fd',
                    lineHeight: 1.5
                  }}>
                    <span style={{ fontSize: '15px' }}>💡</span>
                    <div>
                      <strong style={{ color: '#bfdbfe', marginRight: '6px' }}>Grammar Tip:</strong>
                      {evaluation.grammarNotes}
                    </div>
                  </div>
                )}

                {/* Reference translations */}
                <div style={{
                  background: 'rgba(255, 255, 255, 0.03)',
                  borderRadius: '12px',
                  padding: '12px 16px',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Ideal Reference Translations:
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ fontSize: '14px', fontWeight: '700', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>1. {evaluation.bestTranslation}</span>
                      <button
                        type="button"
                        onClick={() => speakText(evaluation.bestTranslation)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', padding: '2px 6px', color: 'var(--color-verb)' }}
                        title="Anhören"
                      >
                        🔊
                      </button>
                    </div>
                    {evaluation.alternativeTranslations && evaluation.alternativeTranslations.map((alt, idx) => (
                      <div key={idx} style={{ fontSize: '13px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>2. {alt}</span>
                        <button
                          type="button"
                          onClick={() => speakText(alt)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', padding: '2px 6px', color: 'var(--text-secondary)' }}
                          title="Anhören"
                        >
                          🔊
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom button: next exercise */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {currentExercise.lengthType === 'custom' && (
                    <button
                      type="button"
                      onClick={() => setShowCustomModal(true)}
                      className="nav-button"
                      style={{ padding: '10px 18px', fontSize: '13px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)' }}
                    >
                      ✏️ Weiteren eigenen Satz üben
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => generateNewExercise(selectedTopic, selectedLength)}
                    className="feedback-btn good"
                    style={{ padding: '10px 22px', fontSize: '13px', width: 'auto', maxWidth: 'none', minHeight: 'auto' }}
                  >
                    {exerciseQueue.length >= 1 ? 'Nächster Satz (Sofort) ⚡ ➔' : 'Nächster Satz ➔'}
                  </button>
                </div>

              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px', minHeight: '280px', textAlign: 'center', padding: '40px 20px' }}>
            <div style={{ fontSize: '48px' }}>🌐</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#fff' }}>B1 Übersetzungs-Training</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '420px', lineHeight: '1.5' }}>
                Wähle oben dein Wunsch-Thema und die Satzlänge aus, und starte die Übung per Knopfdruck.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button 
                type="button"
                onClick={() => generateNewExercise(selectedTopic, selectedLength)} 
                className="feedback-btn good" 
                style={{ padding: '12px 28px', borderRadius: '10px', fontSize: '14px', fontWeight: '700', width: 'auto', maxWidth: 'none' }}
              >
                Satz Generieren ➔
              </button>
              <button
                type="button"
                onClick={() => setShowCustomModal(true)}
                className="nav-button"
                style={{ padding: '12px 20px', borderRadius: '10px', fontSize: '13px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)' }}
              >
                ✏️ Eigenen Satz eingeben
              </button>
            </div>
          </div>
        )}

      </div>

    </div>
  );
}
