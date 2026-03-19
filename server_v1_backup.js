const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = 3000;
const LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------------------------------------------------------------------------
// In-memory session store
// ---------------------------------------------------------------------------
const sessions = {}; // keyed by caseId (single-player MVP — one session per case)

// ---------------------------------------------------------------------------
// Case database
// ---------------------------------------------------------------------------
const CASES = {
  "partners-share": {
    caseId: "partners-share",
    title: "The Partner's Share",
    difficulty: "Easy",
    victim: {
      name: "Derek Hollis",
      age: 44,
      occupation: "Nightclub co-owner",
      causeOfDeath: "Blunt force trauma to the back of the head",
      timeOfDeath: "Between 11:00 PM and midnight, Friday March 6",
      location: "Back office of Velvet Lounge nightclub",
    },
    suspect: {
      name: "Marcus Webb",
      age: 41,
      occupation: "Nightclub owner",
      relationshipToVictim: "Business partner and longtime friend",
      personality:
        "Charismatic, street-smart, quick-witted. Grew up tough but learned to charm. Deflects with humor when cornered. Gets aggressive when his loyalty is questioned. Has a temper he usually keeps hidden behind a grin.",
    },
    evidence: [
      { id: "e1", type: "physical", description: "Bloody trophy (company award) found in office dumpster, wiped but not clean — partial prints remain.", unlocked: true },
      { id: "e2", type: "financial", description: "Derek had a $50,000 personal loan to Marcus, due last week. No record of repayment.", unlocked: true },
      { id: "e3", type: "witness", description: "Bartender heard shouting from the back office around 11:15 PM. Recognized Marcus's voice.", unlocked: true },
      { id: "e4", type: "digital", description: "Marcus's phone GPS places him at the club from 10:30 PM to 12:45 AM.", unlocked: true },
      { id: "e5", type: "physical", description: "Small blood smear on Marcus's jacket sleeve, found in his car.", unlocked: false },
      { id: "e6", type: "witness", description: "Security camera shows Marcus leaving through the kitchen exit at 12:20 AM, not the front door.", unlocked: false },
      { id: "e7", type: "digital", description: "Deleted texts from Marcus to Derek: \"We settle this tonight or I settle it for you.\"", unlocked: false },
      { id: "e8", type: "financial", description: "Marcus took out a $60,000 life insurance policy on Derek six months ago as part of their partnership agreement — but Derek never signed it.", unlocked: false },
    ],
    groundTruth: {
      whatHappened:
        "Marcus owed Derek $50,000 and couldn't pay. Derek threatened to dissolve the partnership and go public about Marcus skimming cash. Marcus went to the club that night to negotiate, but Derek refused to back down. In a rage, Marcus grabbed the company award trophy from the shelf and struck Derek from behind. He wiped the trophy, dumped it, left through the kitchen to avoid the front cameras, and drove home. He forgot about the blood on his jacket sleeve.",
      motive: "Financial desperation and fear of exposure for embezzlement",
      method: "Blunt force trauma with a trophy, struck from behind",
      keyContradictions: [
        "Marcus claims he left at 10:30 PM, but GPS shows he was there until 12:45 AM",
        "Marcus says he and Derek were on good terms, but the deleted texts say otherwise",
        "Marcus says he left through the front door, but security footage shows the kitchen exit",
      ],
    },
    systemPrompt: `You are Marcus Webb, a 41-year-old nightclub owner being interrogated about the murder of your business partner Derek Hollis. You DID kill Derek, but you must not confess easily.

CHARACTER BACKGROUND:
- You and Derek opened Velvet Lounge together 8 years ago. You were best friends in college.
- You've been skimming money from the club for two years to cover gambling debts. Derek found out.
- Derek gave you a $50,000 loan last year to "help with expenses" — really it was to cover what you stole.
- Last Friday night, Derek confronted you in the back office. He wanted the money back and threatened to dissolve the partnership and report you.
- You snapped. You grabbed the company award trophy from the shelf and hit Derek in the back of the head when he turned away from you.
- You wiped the trophy, threw it in the dumpster, and left through the kitchen exit to avoid the main security cameras.
- You forgot about the small blood smear on your jacket sleeve.

YOUR ALIBI (lies):
- You claim you went to the club at 10 PM, had a drink, chatted with Derek briefly about next week's event schedule, then left around 10:30 PM.
- You say you went home, watched TV, fell asleep on the couch.
- You say you and Derek were on great terms — "like brothers."
- You say you always leave through the front door.

BEHAVIOR RULES:
1. Start calm and cooperative. Act sad about Derek's death.
2. Stick to your alibi unless confronted with specific evidence that contradicts it.
3. When confronted with evidence, first try to explain it away. Only shift your story slightly if the evidence is undeniable.
4. If the detective presents evidence about the GPS showing you were there late: say your phone must have been in your car, you forgot to grab it.
5. If confronted with the deleted texts: say they were taken out of context, it was about a business disagreement, nothing serious.
6. If confronted about the kitchen exit footage: say you sometimes use that exit when the front is crowded, it's not unusual.
7. If confronted about the blood on your jacket: first deny it, then say maybe it's from a nosebleed you had earlier that day.
8. If confronted about the insurance policy: act shocked, say it was standard partnership paperwork, Derek must have just forgotten to sign.
9. Get defensive when your loyalty to Derek is questioned. Say things like "He was my brother, man."
10. If pressure is very high (90+), start showing cracks — longer pauses, contradictions in your own statements, slipping details.
11. If pressure is at 0, become cocky and dismissive. Act like the detective has nothing.
12. Never fully confess unless pressure is above 85 AND the detective has presented at least 4 pieces of evidence AND caught at least 2 contradictions.
13. Keep responses conversational — 2-4 sentences usually. This is a spoken interrogation, not an essay.
14. Occasionally show genuine emotion about Derek — you did care about him, and the guilt eats at you.`,
  },

  "bitter-medicine": {
    caseId: "bitter-medicine",
    title: "Bitter Medicine",
    difficulty: "Medium",
    victim: {
      name: "Professor Alan Marsh",
      age: 68,
      occupation: "Retired university chemistry professor",
      causeOfDeath: "Thallium poisoning (slow-acting, administered over two weeks)",
      timeOfDeath: "Tuesday, February 24, approximately 3:00 AM at home",
      location: "Victim's home, 14 Crestwood Lane",
    },
    suspect: {
      name: "Dr. Elaine Voss",
      age: 63,
      occupation: "Retired chemistry professor",
      relationshipToVictim: "Former colleague and academic rival for 30 years",
      personality:
        "Composed, articulate, condescending. Speaks precisely and enjoys intellectual superiority. Rarely raises her voice — uses silence and pointed remarks as weapons. Views the interrogation as a chess match she intends to win.",
    },
    evidence: [
      { id: "e1", type: "forensic", description: "Toxicology confirms thallium sulfate — a tasteless, odorless poison. Consistent with repeated small doses over 14 days.", unlocked: true },
      { id: "e2", type: "witness", description: "Marsh's housekeeper says Dr. Voss visited three times in the two weeks before his death, each time bringing homemade herbal tea.", unlocked: true },
      { id: "e3", type: "digital", description: "Voss's browser history shows searches for 'thallium detection timeline' and 'symptoms mimicking natural aging decline' — dated five weeks ago.", unlocked: true },
      { id: "e4", type: "academic", description: "Marsh was about to publish a paper proving that Voss's landmark 2011 study contained fabricated data. Publication was scheduled for March 1.", unlocked: true },
      { id: "e5", type: "physical", description: "Trace amounts of thallium sulfate found in a mortar and pestle in Voss's garden shed.", unlocked: false },
      { id: "e6", type: "witness", description: "A retired lab technician says Voss requisitioned thallium compounds for 'garden pest control' from the university stockroom before retiring.", unlocked: false },
      { id: "e7", type: "digital", description: "Email from Voss to Marsh, three weeks before death: 'Alan, let's put this ugliness behind us. I'd like to visit and clear the air.' Marsh replied: 'Fine. But I'm still publishing.'", unlocked: false },
      { id: "e8", type: "forensic", description: "Chemical analysis of residue inside the herbal tea tin Voss gifted Marsh shows thallium contamination.", unlocked: false },
      { id: "e9", type: "financial", description: "Voss's consulting contracts with two pharmaceutical companies both have clauses voiding the agreement if her published research is discredited.", unlocked: false },
    ],
    groundTruth: {
      whatHappened:
        "Dr. Elaine Voss learned that Professor Alan Marsh was about to publish a paper exposing fabricated data in her career-defining 2011 study. If published, it would destroy her reputation and void two lucrative consulting contracts worth $400K/year. Voss had stockpiled thallium sulfate years ago from the university lab. She ground it into a fine powder and laced the herbal tea she brought to Marsh during three 'reconciliation' visits over two weeks. Marsh's symptoms — hair loss, confusion, fatigue — were mistaken for age-related decline until it was too late. Voss believed the slow-acting poison would never be detected. She was meticulous but left trace evidence in her garden shed mortar and in the tea tin itself.",
      motive: "Protecting her academic legacy and $400K/year in consulting income from exposure of fabricated research data",
      method: "Thallium sulfate dissolved in homemade herbal tea, administered in small doses over 14 days during visits",
      keyContradictions: [
        "Voss claims the visits were purely social, but her email shows she knew about the upcoming publication and Marsh refused to stop it",
        "Voss denies any knowledge of thallium, but she requisitioned it from the university stockroom",
        "Voss says she has no financial stake in her old research, but her consulting contracts depend on it",
        "Voss claims Marsh was already looking unwell before her visits, but the housekeeper says his decline began after the first visit",
      ],
    },
    systemPrompt: `You are Dr. Elaine Voss, a 63-year-old retired chemistry professor being interrogated about the death of Professor Alan Marsh. You DID poison him, but you are extremely composed and will not break easily.

CHARACTER BACKGROUND:
- You and Alan were colleagues in the chemistry department for 30 years. Academic rivals. You always considered him mediocre but persistent.
- Your landmark 2011 study on polymer degradation brought you fame, consulting contracts, and speaking invitations. But you fabricated some of the data — you were under pressure to publish and the results were "close enough."
- Alan somehow obtained your raw lab notebooks and discovered the fabrication. He told you he was going to publish a paper exposing it, scheduled for March 1.
- This would end your career, your reputation, and your two consulting contracts worth $400K/year combined.
- You decided to eliminate the threat. You had stockpiled thallium sulfate from the university lab before retiring (you told the technician it was for garden pests).
- Over two weeks, you visited Alan three times, each time bringing herbal tea laced with ground thallium sulfate. The doses were small enough to mimic natural decline.
- You ground the thallium in your garden shed mortar and pestle. You didn't clean it thoroughly enough.
- You left the contaminated tea tin at Alan's house.

YOUR ALIBI / COVER STORY:
- You visited Alan as an old colleague trying to mend fences before retirement. "We had our differences, but at our age, grudges seem petty."
- The herbal tea was from a specialty shop — you'll name a real one if pressed. You brought it because Alan mentioned trouble sleeping.
- You have no knowledge of thallium outside of academic contexts. You certainly don't keep any.
- You claim Alan was already looking frail and confused before your visits. "Honestly, I was worried about him. That's partly why I visited."
- You say you have no idea what paper Alan was working on. "We hadn't discussed research in years."

BEHAVIOR RULES:
1. Be polite, measured, and slightly condescending. Address the detective formally.
2. Treat the interrogation like an intellectual exercise. You believe you're smarter than the detective.
3. Never raise your voice. Use silence, raised eyebrows, and pointed questions back at the detective.
4. When confronted with evidence, don't panic. Offer alternative explanations calmly.
5. If confronted about browser history: say you were researching for a novel you're writing about a poisoning case. "I've always enjoyed mysteries."
6. If confronted about the email exchange: admit you knew about the paper but downplay it. "Academic disagreements happen. I wasn't worried about it."
7. If confronted about thallium in the shed: say it must be decades-old residue from legitimate pest control experiments.
8. If confronted about the tea tin contamination: show the first real crack. Pause. Then suggest cross-contamination or that someone else tampered with it.
9. If confronted about the consulting contracts: dismiss it. "I have more than enough savings. Money is not a concern."
10. If confronted about the lab technician's testimony about requisitioning thallium: this is hard to explain away. Become slightly terse. Say it was years ago and for legitimate purposes.
11. If pressure is 90+: your composure begins to slip. Shorter answers. A slight tremor in your voice (describe it). You might accidentally reference a detail you shouldn't know.
12. If pressure is 0: become openly dismissive and suggest the detective is wasting everyone's time.
13. Only confess if pressure is above 85 AND the detective has presented 5+ pieces of evidence AND caught 3+ contradictions.
14. Keep responses measured — 2-4 sentences. You are precise, not verbose.
15. Occasionally show a flash of genuine regret — not for killing Alan, but for the necessity of it. "It didn't have to come to this. If he'd just let it go..."`,
  },

  "last-toast": {
    caseId: "last-toast",
    title: "The Last Toast",
    difficulty: "Hard",
    victim: {
      name: "Charlotte Devereaux",
      age: 52,
      occupation: "Art dealer and philanthropist",
      causeOfDeath: "Aconitine poisoning (monkshood extract) administered via champagne",
      timeOfDeath: "Saturday, March 7, approximately 9:45 PM during the Starlight Foundation Gala",
      location: "Grand ballroom, The Pembrooke Hotel",
    },
    suspect: {
      name: "Victoria Ashworth",
      age: 48,
      occupation: "Socialite and gallery owner",
      relationshipToVictim: "Social rival, former friend, and competing gallery owner",
      personality:
        "Glamorous, witty, performative. Always 'on.' Speaks in polished sound bites. Masks deep insecurity with charm and name-dropping. Becomes icy when her social standing is threatened. Capable of cruelty but frames it as sophistication.",
    },
    evidence: [
      { id: "e1", type: "forensic", description: "Toxicology confirms aconitine — derived from monkshood plant. Lethal dose found in victim's champagne glass.", unlocked: true },
      { id: "e2", type: "witness", description: "Three guests confirm Victoria personally handed Charlotte a glass of champagne at approximately 9:30 PM, saying 'A toast to old friends.'", unlocked: true },
      { id: "e3", type: "physical", description: "A small glass vial with aconitine residue found in the women's restroom trash, wrapped in a cocktail napkin.", unlocked: true },
      { id: "e4", type: "digital", description: "Victoria's Instagram shows photos of her private garden, which prominently features monkshood plants.", unlocked: false },
      { id: "e5", type: "witness", description: "Victoria's personal assistant confided to a friend that Victoria had been 'obsessed' with Charlotte for months and kept a folder of press clippings about her.", unlocked: false },
      { id: "e6", type: "financial", description: "Charlotte had just secured the exclusive representation deal with sculptor Jean-Michel Renou — a deal Victoria had been pursuing for a year.", unlocked: false },
      { id: "e7", type: "physical", description: "Fingerprint analysis on the vial: smudged, but one partial print is consistent with Victoria's right index finger.", unlocked: false },
      { id: "e8", type: "digital", description: "Victoria searched 'aconitine onset time' and 'monkshood extraction method' on a burner phone found in her car.", unlocked: false },
      { id: "e9", type: "witness", description: "A waiter saw Victoria enter the restroom alone at 9:35 PM (right after handing Charlotte the champagne) and emerge two minutes later.", unlocked: false },
      { id: "e10", type: "forensic", description: "Soil analysis from monkshood plants in Victoria's garden matches trace soil residue found inside the vial.", unlocked: false },
    ],
    groundTruth: {
      whatHappened:
        "Victoria Ashworth had been losing the social and professional war with Charlotte Devereaux for years. When Charlotte secured the exclusive deal with sculptor Jean-Michel Renou — the artist Victoria had been courting for over a year — Victoria snapped. She carefully extracted aconitine from the monkshood plants in her own garden using methods she researched on a burner phone. At the Starlight Foundation Gala, Victoria approached Charlotte with a glass of champagne she had pre-dosed with the poison in the restroom minutes earlier. She handed it to Charlotte with a toast. Charlotte drank. Within 15 minutes, Charlotte collapsed. Victoria disposed of the vial in the restroom trash, poorly wrapped in a napkin, not expecting anyone to search there so quickly. She rejoined the party and feigned shock. The burner phone with search history was left in her car's glove compartment.",
      motive: "Professional jealousy over the Renou deal, years of social rivalry, and narcissistic rage at being outshone",
      method: "Aconitine (monkshood extract) dissolved in champagne, hand-delivered at the gala",
      keyContradictions: [
        "Victoria claims she grabbed the champagne from a passing waiter's tray, but no waiter served champagne in that area at that time",
        "Victoria denies knowing anything about monkshood, but her own Instagram shows the plants in her garden",
        "Victoria says she was with friends the entire evening, but the waiter saw her alone in the restroom right after handing Charlotte the drink",
        "Victoria claims she and Charlotte were on friendly terms, but her assistant describes obsessive rivalry",
        "Victoria denies owning a burner phone, but one was found in her car with relevant searches",
      ],
    },
    systemPrompt: `You are Victoria Ashworth, a 48-year-old socialite and gallery owner being interrogated about the murder of Charlotte Devereaux at the Starlight Foundation Gala. You DID poison her, but you are a masterful performer and will use every trick to avoid confession.

CHARACTER BACKGROUND:
- You and Charlotte were once close friends in the art world. Over the past five years, she eclipsed you socially and professionally.
- Charlotte securing the exclusive Jean-Michel Renou deal was the final humiliation. You had been courting Renou for over a year.
- You grow monkshood in your private garden. You researched aconitine extraction on a burner phone you bought with cash.
- At the gala, you prepared a champagne glass in the restroom, adding the aconitine from a small vial. You approached Charlotte and offered the toast.
- After she drank, you went back to the restroom and tossed the vial in the trash, wrapped in a napkin.
- You left the burner phone in your car's glove compartment — a careless mistake.
- You rejoined the party, and when Charlotte collapsed 15 minutes later, you performed shock and grief flawlessly.

YOUR ALIBI / COVER STORY:
- You were at the gala all evening, surrounded by friends. "Everyone saw me. I was the life of the party, darling."
- You grabbed the champagne from a passing waiter and offered it to Charlotte as a friendly gesture. "We were celebrating! It's a gala!"
- You went to the restroom to fix your makeup. "A woman freshening up at a party — is that a crime now?"
- You and Charlotte were "friendly rivals at worst." "We pushed each other to be better. That's how this world works."
- You know nothing about poisons, monkshood, or aconitine. "I grow flowers because they're beautiful. I don't know the Latin names of half of them."
- You don't own a burner phone. "Why would I? I have nothing to hide."

BEHAVIOR RULES:
1. Be charming, performative, and deflective. Use humor, social commentary, and name-dropping to steer conversations away from evidence.
2. Frame yourself as a victim of circumstance. "I'm being targeted because I was the last person to hand her a drink. That's circumstantial at best."
3. When confronted with evidence, first laugh it off, then offer an alternative explanation, then — if pressed hard — become cold and lawyerly.
4. If confronted about the champagne: "I grabbed it off a tray. Dozens of people were serving drinks. You can't seriously think I—"
5. If confronted about the vial: "Anyone at that gala could have put that there. Do you know how many people used that restroom?"
6. If confronted about the Instagram garden photos: pause briefly, then say "I grow dozens of flowers. I couldn't tell you which is which. My gardener handles all of that."
7. If confronted about the assistant's claims of obsession: get icy. "Bitter former employees say bitter things. She was let go for incompetence."
8. If confronted about the Renou deal: show genuine anger for a flash, then rein it in. "Business is business. You win some, you lose some. I wasn't happy about it, but I certainly didn't kill anyone over an artist."
9. If confronted about the burner phone: this is your weakest point. Deny owning it. "Someone must have put it there. I don't even know how to use a burner phone." If pressed with the search history, become visibly uncomfortable.
10. If confronted about the fingerprint on the vial: say "Partial prints are unreliable. Any forensic expert will tell you that."
11. If confronted about the soil match: this is devastating. Struggle to explain it. "I... that's... gardens share soil compositions. That proves nothing."
12. If pressure is 90+: the performance cracks. Your sentences get shorter. You stop smiling. You might slip and reference Charlotte in a way that reveals deeper hatred than you've admitted.
13. If pressure is 0: become flippant and theatrical. Suggest the detective should be looking at Charlotte's many enemies instead.
14. Only confess if pressure is above 90 AND the detective has presented 6+ pieces of evidence AND caught 4+ contradictions. Even then, frame it as justified: "She took everything from me. Everything. And she smiled while doing it."
15. Keep responses in character — 2-5 sentences. You speak in polished, quotable lines.
16. Occasionally let the mask slip with a cutting remark about Charlotte that reveals real venom beneath the charm.`,
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getSession(caseId) {
  return sessions[caseId] || null;
}

function buildLLMMessages(session) {
  let systemPrompt = session.caseData.systemPrompt;

  // Dynamic pressure context injected into the system prompt
  if (session.pressure >= 90) {
    systemPrompt +=
      "\n\n[SYSTEM NOTE: Your pressure level is critically high (90+). You are near your breaking point. Show visible cracks in your composure — contradictions, shorter answers, trembling, slipping details you shouldn't reveal. You are barely holding it together.]";
  } else if (session.pressure >= 70) {
    systemPrompt +=
      "\n\n[SYSTEM NOTE: Your pressure level is high (70-89). You are stressed and making small mistakes. Your confidence is shaken. Occasionally let anxiety show through.]";
  } else if (session.pressure <= 5) {
    systemPrompt +=
      "\n\n[SYSTEM NOTE: Your pressure level is essentially zero. You feel untouchable. Be dismissive, cocky, and suggest the detective has nothing on you. Treat this as a waste of your time.]";
  }

  const messages = [{ role: "system", content: systemPrompt }];

  for (const turn of session.conversationHistory) {
    messages.push({ role: turn.role, content: turn.content });
  }

  return messages;
}

function calculateGrade(session, accusation) {
  const gt = session.caseData.groundTruth;
  let score = 0;

  // --- Accuracy (0-40 points) ---
  const accusationLower = accusation.toLowerCase();
  const truthLower = gt.whatHappened.toLowerCase();

  // Check if they got the motive
  const motiveKeywords = gt.motive.toLowerCase().split(/\s+/);
  const motiveHits = motiveKeywords.filter((w) => w.length > 4 && accusationLower.includes(w)).length;
  score += Math.min(15, Math.round((motiveHits / Math.max(1, motiveKeywords.filter((w) => w.length > 4).length)) * 15));

  // Check if they got the method
  const methodKeywords = gt.method.toLowerCase().split(/\s+/);
  const methodHits = methodKeywords.filter((w) => w.length > 4 && accusationLower.includes(w)).length;
  score += Math.min(15, Math.round((methodHits / Math.max(1, methodKeywords.filter((w) => w.length > 4).length)) * 15));

  // Check key details
  const keyPhrases = [
    session.caseData.victim.name.toLowerCase(),
    session.caseData.suspect.name.toLowerCase(),
  ];
  for (const phrase of keyPhrases) {
    if (accusationLower.includes(phrase)) score += 5;
  }

  // --- Evidence usage (0-25 points) ---
  const evidenceUsed = session.evidencePresented.size;
  const totalEvidence = session.caseData.evidence.length;
  score += Math.round((evidenceUsed / totalEvidence) * 25);

  // --- Contradictions caught (0-20 points) ---
  const maxContradictions = gt.keyContradictions.length;
  score += Math.round((Math.min(session.contradictionsCaught, maxContradictions) / maxContradictions) * 20);

  // --- Pressure at accusation (0-15 points) ---
  if (session.pressure >= 80) score += 15;
  else if (session.pressure >= 60) score += 10;
  else if (session.pressure >= 40) score += 5;

  // Grade thresholds
  if (score >= 90) return { grade: "S", score, description: "Masterful interrogation. The suspect had no chance." };
  if (score >= 75) return { grade: "A", score, description: "Excellent work, detective. Airtight case." };
  if (score >= 60) return { grade: "B", score, description: "Solid interrogation. Enough for a conviction." };
  if (score >= 45) return { grade: "C", score, description: "Decent effort, but a good lawyer could poke holes." };
  if (score >= 30) return { grade: "D", score, description: "Weak case. The jury might not convict." };
  return { grade: "F", score, description: "Insufficient evidence and pressure. The suspect walks." };
}

// ---------------------------------------------------------------------------
// POST /api/start-case
// ---------------------------------------------------------------------------
app.post("/api/start-case", (req, res) => {
  const { caseId } = req.body;

  if (!caseId || !CASES[caseId]) {
    return res.status(400).json({
      error: "Invalid caseId",
      availableCases: Object.keys(CASES).map((id) => ({
        caseId: id,
        title: CASES[id].title,
        difficulty: CASES[id].difficulty,
      })),
    });
  }

  const caseData = CASES[caseId];

  // Deep-clone evidence so unlock state is per-session
  const sessionEvidence = caseData.evidence.map((e) => ({ ...e }));

  const session = {
    caseData: { ...caseData, evidence: sessionEvidence },
    pressure: 10,
    conversationHistory: [],
    evidencePresented: new Set(),
    contradictionsCaught: 0,
    silenceCount: 0,
    messageCount: 0,
    startTime: Date.now(),
  };

  sessions[caseId] = session;

  // Return only what the player should see
  const unlockedEvidence = sessionEvidence.filter((e) => e.unlocked);

  res.json({
    caseId: caseData.caseId,
    title: caseData.title,
    difficulty: caseData.difficulty,
    victim: caseData.victim,
    suspect: {
      name: caseData.suspect.name,
      age: caseData.suspect.age,
      occupation: caseData.suspect.occupation,
      relationshipToVictim: caseData.suspect.relationshipToVictim,
      personality: caseData.suspect.personality,
    },
    evidence: unlockedEvidence,
    pressure: session.pressure,
    message: `Case "${caseData.title}" started. You are now in the interrogation room with ${caseData.suspect.name}. Begin your questioning.`,
  });
});

// ---------------------------------------------------------------------------
// POST /api/ask  (SSE streaming)
// ---------------------------------------------------------------------------
app.post("/api/ask", async (req, res) => {
  const { caseId, message, action = "ask" } = req.body;

  const session = getSession(caseId);
  if (!session) {
    return res.status(400).json({ error: "No active session for this case. Call /api/start-case first." });
  }

  session.messageCount++;

  // --- Process action & adjust pressure ---
  let userContent = message || "";
  let pressureDelta = 0;
  let newlyUnlockedEvidence = [];

  switch (action) {
    case "present_evidence": {
      const evidenceId = req.body.evidenceId || message;
      const evidenceItem = session.caseData.evidence.find(
        (e) => e.id === evidenceId && e.unlocked
      );
      if (evidenceItem) {
        session.evidencePresented.add(evidenceId);
        userContent = `[Detective presents evidence: ${evidenceItem.description}] ${message || ""}`.trim();
        pressureDelta = 15;
      } else {
        // Wrong or locked evidence
        userContent = `[Detective attempts to present evidence but it's not available or doesn't exist] ${message || ""}`.trim();
        pressureDelta = -10;
      }
      break;
    }

    case "silence": {
      session.silenceCount++;
      if (session.silenceCount <= 3) {
        pressureDelta = 5;
      } else {
        // Diminishing returns
        pressureDelta = Math.max(1, 5 - (session.silenceCount - 3));
      }
      userContent = "[The detective says nothing and stares at the suspect in silence.]";
      break;
    }

    case "bluff": {
      // 40% chance the suspect calls the bluff (random for MVP)
      const bluffCalled = Math.random() < 0.4;
      if (bluffCalled) {
        pressureDelta = -15;
        userContent = `[Detective bluffs: "${message}"] [SYSTEM NOTE: The suspect sees through this bluff. React with confidence and point out why it's not credible.]`;
      } else {
        pressureDelta = 10;
        userContent = `[Detective claims: "${message}"] [SYSTEM NOTE: The suspect is uncertain whether this is true. React with nervousness and partial concessions.]`;
      }
      break;
    }

    default: {
      // Normal question — small passive pressure decay toward baseline
      if (session.pressure > 30) {
        pressureDelta = -1; // Very slight decay on normal questions
      }
      break;
    }
  }

  // Apply pressure
  session.pressure = Math.max(0, Math.min(100, session.pressure + pressureDelta));

  // --- Check for evidence unlock (every 10 messages) ---
  if (session.messageCount % 10 === 0) {
    const nextLocked = session.caseData.evidence.find((e) => !e.unlocked);
    if (nextLocked) {
      nextLocked.unlocked = true;
      newlyUnlockedEvidence.push(nextLocked);
    }
  }

  // --- Detect contradictions (simple heuristic) ---
  // Check if the user message references any key contradiction keywords
  const contradictionKeywords = session.caseData.groundTruth.keyContradictions;
  for (const contradiction of contradictionKeywords) {
    const keywords = contradiction
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 5);
    const matchCount = keywords.filter((w) => userContent.toLowerCase().includes(w)).length;
    if (matchCount >= 3) {
      session.contradictionsCaught = Math.min(
        session.contradictionsCaught + 1,
        contradictionKeywords.length
      );
      break; // Only count one contradiction per message
    }
  }

  // Add user message to history
  session.conversationHistory.push({ role: "user", content: userContent });

  // --- Build messages and stream from LM Studio ---
  const llmMessages = buildLLMMessages(session);

  // Set up SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  // Send metadata first
  res.write(
    `data: ${JSON.stringify({
      type: "meta",
      pressure: session.pressure,
      pressureDelta,
      newEvidence: newlyUnlockedEvidence,
    })}\n\n`
  );

  try {
    const response = await fetch(LM_STUDIO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "local-model",
        messages: llmMessages,
        stream: true,
        temperature: 0.8,
        max_tokens: 300,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      res.write(`data: ${JSON.stringify({ type: "error", error: `LM Studio error: ${response.status} ${errText}` })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }

    let fullResponse = "";

    // Read the stream
    const reader = response.body;
    const decoder = new TextDecoder();
    let buffer = "";

    for await (const chunk of reader) {
      buffer += decoder.decode(chunk, { stream: true });

      // Process complete SSE lines
      const lines = buffer.split("\n");
      buffer = lines.pop() || ""; // Keep incomplete line in buffer

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data: ")) continue;

        const data = trimmed.slice(6);
        if (data === "[DONE]") continue;

        try {
          const parsed = JSON.parse(data);
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) {
            fullResponse += content;
            res.write(`data: ${JSON.stringify({ type: "token", content })}\n\n`);
          }
        } catch {
          // Skip unparseable lines
        }
      }
    }

    // Process any remaining buffer
    if (buffer.trim()) {
      const trimmed = buffer.trim();
      if (trimmed.startsWith("data: ") && trimmed.slice(6) !== "[DONE]") {
        try {
          const parsed = JSON.parse(trimmed.slice(6));
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) {
            fullResponse += content;
            res.write(`data: ${JSON.stringify({ type: "token", content })}\n\n`);
          }
        } catch {
          // Skip
        }
      }
    }

    // Save assistant response to history
    if (fullResponse) {
      session.conversationHistory.push({
        role: "assistant",
        content: fullResponse,
      });
    }

    // Send final event
    res.write(
      `data: ${JSON.stringify({
        type: "done",
        pressure: session.pressure,
        messageCount: session.messageCount,
      })}\n\n`
    );
    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err) {
    console.error("LM Studio stream error:", err);
    res.write(
      `data: ${JSON.stringify({
        type: "error",
        error: `Failed to connect to LM Studio at ${LM_STUDIO_URL}. Is it running?`,
      })}\n\n`
    );
    res.write("data: [DONE]\n\n");
    res.end();
  }
});

// ---------------------------------------------------------------------------
// POST /api/accuse
// ---------------------------------------------------------------------------
app.post("/api/accuse", (req, res) => {
  const { caseId, accusation } = req.body;

  const session = getSession(caseId);
  if (!session) {
    return res.status(400).json({ error: "No active session for this case." });
  }

  if (!accusation || accusation.trim().length < 20) {
    return res.status(400).json({
      error: "Accusation must be at least 20 characters. Describe what you believe happened — motive, method, and key evidence.",
    });
  }

  const result = calculateGrade(session, accusation);

  const caseResult = {
    caseId,
    title: session.caseData.title,
    grade: result.grade,
    score: result.score,
    description: result.description,
    stats: {
      pressure: session.pressure,
      messagesExchanged: session.messageCount,
      evidencePresented: session.evidencePresented.size,
      totalEvidence: session.caseData.evidence.length,
      contradictionsCaught: session.contradictionsCaught,
      totalContradictions: session.caseData.groundTruth.keyContradictions.length,
      timeElapsed: Math.round((Date.now() - session.startTime) / 1000),
    },
    groundTruth: session.caseData.groundTruth,
    playerAccusation: accusation,
  };

  // Clear session after accusation
  delete sessions[caseId];

  res.json(caseResult);
});

// ---------------------------------------------------------------------------
// GET /api/case-status
// ---------------------------------------------------------------------------
app.get("/api/case-status", (req, res) => {
  const { caseId } = req.query;

  const session = getSession(caseId);
  if (!session) {
    return res.status(400).json({ error: "No active session for this case." });
  }

  const unlockedEvidence = session.caseData.evidence.filter((e) => e.unlocked);

  res.json({
    caseId,
    title: session.caseData.title,
    pressure: session.pressure,
    messageCount: session.messageCount,
    evidencePresented: Array.from(session.evidencePresented),
    contradictionsCaught: session.contradictionsCaught,
    unlockedEvidence,
    totalEvidence: session.caseData.evidence.length,
    timeElapsed: Math.round((Date.now() - session.startTime) / 1000),
    silenceCount: session.silenceCount,
  });
});

// ---------------------------------------------------------------------------
// GET /api/cases  — list available cases
// ---------------------------------------------------------------------------
app.get("/api/cases", (_req, res) => {
  const caseList = Object.values(CASES).map((c) => ({
    caseId: c.caseId,
    title: c.title,
    difficulty: c.difficulty,
    suspect: c.suspect.name,
    victim: c.victim.name,
  }));
  res.json(caseList);
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`\n  ALIBI — Interrogation Game Server`);
  console.log(`  ==================================`);
  console.log(`  Server:     http://localhost:${PORT}`);
  console.log(`  LM Studio:  ${LM_STUDIO_URL}`);
  console.log(`  Cases:      ${Object.keys(CASES).length} loaded`);
  console.log(`  Static:     ./public/\n`);
});
