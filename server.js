const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = 3000;
const QUEUE_DIR = path.join(__dirname, "queue");
const PENDING_DIR = path.join(QUEUE_DIR, "pending");
const COMPLETED_DIR = path.join(QUEUE_DIR, "completed");
const LOGS_DIR = path.join(__dirname, "logs");

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------------------------------------------------------------------------
// Load cases from CASES.json
// ---------------------------------------------------------------------------
let CASES = {};
try {
  const raw = fs.readFileSync(path.join(__dirname, "CASES.json"), "utf-8");
  CASES = JSON.parse(raw);
  console.log(`[INIT] Loaded ${Object.keys(CASES).length} cases from CASES.json`);
} catch (err) {
  console.error("[INIT] Failed to load CASES.json:", err.message);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// In-memory session store
// ---------------------------------------------------------------------------
const sessions = new Map();

function generateSessionId() {
  return crypto.randomBytes(8).toString("hex");
}

function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a dynamic system prompt for a suspect on every turn.
 * Incorporates: base prompt, pressure behavior, evidence summary,
 * conversation summary, cross-reference context, anti-repetition.
 */
function buildDynamicSystemPrompt(session, suspectId) {
  const caseData = session.caseData;
  const suspect = caseData.suspects.find((s) => s.id === suspectId);
  if (!suspect) return "";

  const suspectState = session.suspectStates[suspectId];
  const pressure = suspectState.pressure;

  // 1. Base character prompt
  let prompt = suspect.systemPrompt;

  // 2. Pressure-level behavioral instructions
  prompt += "\n\n";
  if (suspect.isGuilty) {
    if (pressure >= 90) {
      prompt +=
        "[PRESSURE LEVEL: CRITICAL (90+)] You are at your breaking point. You are making serious mistakes. Your lies are collapsing. Your composure is shattered — contradictions spill out, your voice cracks, you avoid eye contact. If the detective has presented strong evidence, you may begin to crack and let fragments of truth escape.";
    } else if (pressure >= 80) {
      const requiredEvidence = caseData.groundTruth.requiredEvidenceForConfession || [];
      const presentedRequired = requiredEvidence.filter((eid) =>
        suspectState.evidencePresented.has(eid)
      );
      prompt += `[PRESSURE LEVEL: VERY HIGH (80+)] You are near your breaking point. You are making mistakes. Your lies are harder to maintain. ${
        presentedRequired.length >= Math.ceil(requiredEvidence.length / 2)
          ? "The detective has presented key evidence. You may begin to crack."
          : "Hold on — the detective hasn't proven enough yet."
      }`;
    } else if (pressure >= 60) {
      prompt +=
        "[PRESSURE LEVEL: HIGH (60-79)] You are stressed and making small mistakes. Your confidence is shaken. Occasionally let anxiety show. You may stumble over details or contradict yourself slightly.";
    } else if (pressure >= 40) {
      prompt +=
        "[PRESSURE LEVEL: MODERATE (40-59)] You are somewhat uncomfortable. You're more careful with your words. You deflect more aggressively when cornered.";
    } else if (pressure >= 20) {
      prompt +=
        "[PRESSURE LEVEL: LOW (20-39)] You feel relatively safe. Stick to your story confidently. You don't see the detective as a serious threat yet.";
    } else if (pressure <= 5) {
      prompt +=
        "[PRESSURE LEVEL: ZERO] You feel untouchable. Be dismissive, cocky, and suggest the detective has nothing. Treat this as a waste of your time.";
    } else {
      prompt +=
        "[PRESSURE LEVEL: MINIMAL (6-19)] You are calm and see no reason to worry. Be cooperative but guarded.";
    }
  } else {
    // Innocent suspect
    if (pressure >= 75) {
      prompt +=
        "[PRESSURE LEVEL: VERY HIGH (75+)] You are getting extremely frustrated and angry. You are NOT guilty of murder. You may demand a lawyer, threaten to leave, or reveal your actual secret to explain your suspicious behavior — because the alternative is being accused of murder.";
    } else if (pressure >= 60) {
      prompt +=
        "[PRESSURE LEVEL: HIGH (60-74)] You are getting frustrated and angry. You may demand a lawyer, threaten to leave, or reveal your actual secret (not the murder) to explain your suspicious behavior.";
    } else if (pressure >= 40) {
      prompt +=
        "[PRESSURE LEVEL: MODERATE (40-59)] You are getting uncomfortable. You're starting to worry they think you did it. Consider dropping hints about your real secret to redirect suspicion.";
    } else if (pressure <= 10) {
      prompt +=
        "[PRESSURE LEVEL: LOW] You are relatively calm. Cooperate but protect your secret.";
    } else {
      prompt +=
        "[PRESSURE LEVEL: MILD (11-39)] You are slightly uneasy. Stick to your cover story.";
    }
  }

  // 3. Summary of evidence presented to this suspect
  if (suspectState.evidencePresented.size > 0) {
    const presentedList = [];
    for (const eid of suspectState.evidencePresented) {
      const ev = caseData.evidence.find((e) => e.id === eid);
      if (ev) presentedList.push(`- ${ev.description}`);
    }
    prompt += `\n\n[EVIDENCE THE DETECTIVE HAS SHOWN YOU SO FAR:]\n${presentedList.join("\n")}`;
  }

  // 4. Summary of key topics discussed
  if (suspectState.conversationHistory.length > 0) {
    const userMessages = suspectState.conversationHistory
      .filter((m) => m.role === "user")
      .map((m) => m.content);
    if (userMessages.length > 0) {
      // Extract last 5 user messages as context summary
      const recent = userMessages.slice(-5);
      prompt += `\n\n[SUMMARY OF RECENT DETECTIVE QUESTIONS/STATEMENTS:]\n${recent.map((m) => `- "${m.substring(0, 150)}"`).join("\n")}`;
    }
  }

  // 5. Cross-reference context (detected separately and injected)
  // This is added dynamically in the interrogate handler when cross-reference is detected

  // 6. Anti-repetition instruction
  prompt +=
    '\n\n[IMPORTANT: If the detective asks something you have already answered, show frustration and either add a new detail, redirect, or ask them a question back. NEVER repeat yourself word for word. Say things like "I already told you..." or "How many times do I have to say it?" and then add something new.]';

  // 7. Anti-stalling breadcrumb
  if (suspectState.conversationHistory.length >= 6) {
    const recentUserMsgs = suspectState.conversationHistory
      .filter((m) => m.role === "user")
      .slice(-3);
    const hasEvidence = recentUserMsgs.some(
      (m) => m.content.includes("[Detective presents evidence") || m.content.includes("[Detective claims")
    );
    if (!hasEvidence && suspectState.evidencePresented.size === 0) {
      const otherSuspects = caseData.suspects
        .filter((s) => s.id !== suspectId)
        .map((s) => s.name);
      const breadcrumbTarget =
        otherSuspects.length > 0
          ? `Maybe mention something about ${otherSuspects[0]} or bring up a detail about the night that could be a breadcrumb.`
          : "Bring up a detail about the night that could be a breadcrumb.";
      prompt += `\n\n[SYSTEM NOTE: The detective seems stuck. They haven't presented evidence or asked anything new recently. Volunteer a small piece of information or ask them a question to move the conversation forward. ${breadcrumbTarget}]`;
    }
  }

  return prompt;
}

/**
 * Build LLM messages array for a suspect conversation.
 */
function buildLLMMessages(session, suspectId, extraSystemContext) {
  const systemPrompt = buildDynamicSystemPrompt(session, suspectId);
  const fullSystemPrompt = extraSystemContext
    ? systemPrompt + "\n\n" + extraSystemContext
    : systemPrompt;

  const messages = [{ role: "system", content: fullSystemPrompt }];

  const suspectState = session.suspectStates[suspectId];
  for (const turn of suspectState.conversationHistory) {
    messages.push({ role: turn.role, content: turn.content });
  }

  return messages;
}

/**
 * Detect if the player is referencing testimony from another suspect.
 * Returns { detected: boolean, referencedSuspect: string|null }
 */
function detectCrossReference(message, caseData, currentSuspectId) {
  const msgLower = message.toLowerCase();
  const triggerWords = ["said", "told", "claims", "mentioned", "according to", "testified", "stated", "admitted", "insisted", "denies"];

  for (const suspect of caseData.suspects) {
    if (suspect.id === currentSuspectId) continue;

    const nameWords = suspect.name.toLowerCase().split(/\s+/);
    const nameFound = nameWords.some((w) => msgLower.includes(w));

    if (nameFound) {
      const hasTrigger = triggerWords.some((tw) => msgLower.includes(tw));
      if (hasTrigger) {
        return { detected: true, referencedSuspect: suspect.name };
      }
      // Also check if they're just quoting ("your wife says", "Marcus says", etc.)
      if (msgLower.includes('"') || msgLower.includes("'") || msgLower.includes("quote")) {
        return { detected: true, referencedSuspect: suspect.name };
      }
    }
  }

  return { detected: false, referencedSuspect: null };
}

/**
 * Detect if the player is pointing out a known contradiction.
 * Returns { found: boolean, contradiction: object|null }
 */
function detectContradiction(message, caseData, suspectId, foundContradictions) {
  const msgLower = message.toLowerCase();

  // Also check for "you said" as a general contradiction marker
  const hasYouSaid =
    msgLower.includes("you said") ||
    msgLower.includes("you told") ||
    msgLower.includes("you claimed") ||
    msgLower.includes("but earlier") ||
    msgLower.includes("that contradicts") ||
    msgLower.includes("doesn't match") ||
    msgLower.includes("inconsistent");

  for (const contradiction of caseData.contradictions) {
    // Skip already found contradictions
    if (foundContradictions.has(contradiction.id)) continue;

    // Check if this contradiction is relevant to the current suspect
    if (contradiction.suspectId !== suspectId) continue;

    // Check keyword matches
    const matchCount = contradiction.keywords.filter((kw) =>
      msgLower.includes(kw.toLowerCase())
    ).length;

    // Need at least 2 keyword matches, OR 1 keyword + "you said" type phrase
    if (matchCount >= 2 || (matchCount >= 1 && hasYouSaid)) {
      return { found: true, contradiction };
    }
  }

  return { found: false, contradiction: null };
}

/**
 * Check which evidence should be unlocked based on total message count.
 */
function checkEvidenceUnlocks(session) {
  const totalMessages = Object.values(session.suspectStates).reduce(
    (sum, state) => sum + state.messageCount,
    0
  );
  const newlyUnlocked = [];

  for (const evidence of session.caseData.evidence) {
    if (!evidence.unlocked && evidence.unlocksAtMessage <= totalMessages) {
      evidence.unlocked = true;
      newlyUnlocked.push(evidence);
    }
  }

  return newlyUnlocked;
}

/**
 * Calculate the final accusation grade.
 */
function calculateGrade(session, accusation) {
  const gt = session.caseData.groundTruth;
  let score = 0;
  const breakdown = {};

  // --- Correct killer identification (0-30 points) ---
  const accusedCorrectly = accusation.suspectId === gt.killerId;
  breakdown.correctKiller = accusedCorrectly ? 30 : 0;
  score += breakdown.correctKiller;

  if (!accusedCorrectly) {
    // Wrong suspect = heavy penalty, cap total score
    return {
      grade: "F",
      score: Math.min(score, 20),
      correct: false,
      breakdown,
      description: "Wrong suspect. The real killer walks free.",
    };
  }

  // --- Motive accuracy (0-15 points) ---
  const motiveText = (accusation.motive || "").toLowerCase();
  const motiveKeywords = gt.motive.toLowerCase().split(/\s+/);
  const motiveHits = motiveKeywords.filter(
    (w) => w.length > 4 && motiveText.includes(w)
  ).length;
  const motiveTotal = motiveKeywords.filter((w) => w.length > 4).length;
  breakdown.motive = Math.min(
    15,
    Math.round((motiveHits / Math.max(1, motiveTotal)) * 15)
  );
  score += breakdown.motive;

  // --- Method accuracy (0-15 points) ---
  const methodText = (accusation.method || "").toLowerCase();
  const methodKeywords = gt.method.toLowerCase().split(/\s+/);
  const methodHits = methodKeywords.filter(
    (w) => w.length > 4 && methodText.includes(w)
  ).length;
  const methodTotal = methodKeywords.filter((w) => w.length > 4).length;
  breakdown.method = Math.min(
    15,
    Math.round((methodHits / Math.max(1, methodTotal)) * 15)
  );
  score += breakdown.method;

  // --- Evidence usage across all suspects (0-15 points) ---
  const allEvidencePresented = new Set();
  for (const state of Object.values(session.suspectStates)) {
    for (const eid of state.evidencePresented) {
      allEvidencePresented.add(eid);
    }
  }
  // Also count evidence cited in the accusation
  if (accusation.evidenceIds && Array.isArray(accusation.evidenceIds)) {
    for (const eid of accusation.evidenceIds) {
      allEvidencePresented.add(eid);
    }
  }
  const totalEvidence = session.caseData.evidence.length;
  breakdown.evidence = Math.round(
    (allEvidencePresented.size / totalEvidence) * 15
  );
  score += breakdown.evidence;

  // --- Contradictions caught (0-15 points) ---
  const totalContradictions = session.caseData.contradictions.length;
  breakdown.contradictions = Math.round(
    (session.contradictionsFound.size / Math.max(1, totalContradictions)) * 15
  );
  score += breakdown.contradictions;

  // --- Killer's pressure at accusation (0-10 points) ---
  const killerPressure =
    session.suspectStates[gt.killerId]?.pressure || 0;
  if (killerPressure >= 80) breakdown.pressure = 10;
  else if (killerPressure >= 60) breakdown.pressure = 7;
  else if (killerPressure >= 40) breakdown.pressure = 4;
  else breakdown.pressure = 0;
  score += breakdown.pressure;

  // Grade thresholds
  let grade, description;
  if (score >= 90) {
    grade = "S";
    description =
      "Masterful interrogation. The suspect had no chance. Case closed.";
  } else if (score >= 75) {
    grade = "A";
    description = "Excellent work, detective. Airtight case for the jury.";
  } else if (score >= 60) {
    grade = "B";
    description = "Solid interrogation. Enough for a conviction.";
  } else if (score >= 45) {
    grade = "C";
    description =
      "Decent effort, but a good defense lawyer could poke holes.";
  } else if (score >= 35) {
    grade = "D";
    description = "Weak case. The jury might not convict.";
  } else {
    grade = "F";
    description =
      "Insufficient evidence and pressure. The suspect walks.";
  }

  return { grade, score, correct: true, breakdown, description };
}

// ---------------------------------------------------------------------------
// GET /api/cases — List available cases
// ---------------------------------------------------------------------------
app.get("/api/cases", (_req, res) => {
  const caseList = Object.values(CASES).map((c) => ({
    caseId: c.caseId,
    title: c.title,
    difficulty: c.difficulty,
    briefing: c.briefing.substring(0, 200) + "...",
    suspectCount: c.suspects.length,
    victim: c.victim.name,
  }));
  res.json(caseList);
});

// ---------------------------------------------------------------------------
// POST /api/start — Start a new game session
// ---------------------------------------------------------------------------
app.post("/api/start", (req, res) => {
  const { caseId } = req.body;

  if (!caseId || !CASES[caseId]) {
    return res.status(400).json({
      error: "Invalid caseId",
      availableCases: Object.keys(CASES),
    });
  }

  const caseTemplate = CASES[caseId];

  // Deep-clone evidence so unlock state is per-session
  const sessionEvidence = caseTemplate.evidence.map((e) => ({ ...e }));

  // Deep-clone contradictions
  const sessionContradictions = caseTemplate.contradictions.map((c) => ({
    ...c,
  }));

  // Build per-suspect state
  const suspectStates = {};
  for (const suspect of caseTemplate.suspects) {
    suspectStates[suspect.id] = {
      pressure: 10,
      conversationHistory: [],
      evidencePresented: new Set(),
      messageCount: 0,
      silenceCount: 0,
      lastMessageContent: "",
    };
  }

  const sessionId = generateSessionId();
  const session = {
    sessionId,
    caseId,
    caseData: {
      ...caseTemplate,
      evidence: sessionEvidence,
      contradictions: sessionContradictions,
    },
    suspectStates,
    contradictionsFound: new Set(),
    startTime: Date.now(),
    activeSuspectId: caseTemplate.suspects[0].id,
  };

  sessions.set(sessionId, session);
  console.log(
    `[SESSION] New session ${sessionId} started for case "${caseTemplate.title}"`
  );

  // Return only public info
  const suspects = caseTemplate.suspects.map((s) => ({
    id: s.id,
    name: s.name,
    age: s.age,
    occupation: s.occupation,
    relationshipToVictim: s.relationshipToVictim,
    personality: s.personality,
    publicInfo: s.publicInfo,
  }));

  const initialEvidence = sessionEvidence.filter((e) => e.unlocked);

  res.json({
    sessionId,
    briefing: caseTemplate.briefing,
    victim: caseTemplate.victim,
    suspects,
    initialEvidence: initialEvidence.map((e) => ({
      id: e.id,
      type: e.type,
      description: e.description,
    })),
  });
});

// ---------------------------------------------------------------------------
// GET /api/status/:sessionId — Full game state
// ---------------------------------------------------------------------------
app.get("/api/status/:sessionId", (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found." });
  }

  const suspectStatus = {};
  for (const [id, state] of Object.entries(session.suspectStates)) {
    const suspect = session.caseData.suspects.find((s) => s.id === id);
    suspectStatus[id] = {
      name: suspect?.name || id,
      pressure: state.pressure,
      messageCount: state.messageCount,
      evidencePresented: Array.from(state.evidencePresented),
    };
  }

  const unlockedEvidence = session.caseData.evidence
    .filter((e) => e.unlocked)
    .map((e) => ({ id: e.id, type: e.type, description: e.description }));

  res.json({
    sessionId: session.sessionId,
    caseId: session.caseId,
    title: session.caseData.title,
    activeSuspectId: session.activeSuspectId,
    suspects: suspectStatus,
    unlockedEvidence,
    totalEvidence: session.caseData.evidence.length,
    contradictionsFound: Array.from(session.contradictionsFound),
    timeElapsed: Math.round((Date.now() - session.startTime) / 1000),
  });
});

// ---------------------------------------------------------------------------
// POST /api/interrogate — Main gameplay endpoint (SSE streaming)
// ---------------------------------------------------------------------------
app.post("/api/interrogate", async (req, res) => {
  const { sessionId, suspectId, message, action = "ask" } = req.body;

  const session = getSession(sessionId);
  if (!session) {
    return res
      .status(400)
      .json({ error: "Invalid session. Call /api/start first." });
  }

  // Validate suspect
  const suspect = session.caseData.suspects.find((s) => s.id === suspectId);
  if (!suspect) {
    return res.status(400).json({
      error: "Invalid suspectId",
      validSuspects: session.caseData.suspects.map((s) => s.id),
    });
  }

  const suspectState = session.suspectStates[suspectId];
  suspectState.messageCount++;
  session.activeSuspectId = suspectId;

  // --- Process action & adjust pressure ---
  let userContent = message || "";
  let pressureDelta = 0;
  let metaEvents = [];
  let extraSystemContext = "";

  switch (action) {
    case "present_evidence": {
      const evidenceId = req.body.evidenceId;
      if (!evidenceId) {
        return res
          .status(400)
          .json({ error: "present_evidence action requires evidenceId" });
      }
      const evidenceItem = session.caseData.evidence.find(
        (e) => e.id === evidenceId && e.unlocked
      );
      if (!evidenceItem) {
        return res
          .status(400)
          .json({ error: "Evidence not found or not yet unlocked." });
      }

      suspectState.evidencePresented.add(evidenceId);

      // Check relevance
      const isRelevant =
        evidenceItem.relevantToSuspect &&
        evidenceItem.relevantToSuspect.includes(suspectId);

      if (isRelevant && suspect.isGuilty) {
        // Relevant evidence to guilty suspect = big pressure gain
        pressureDelta = 15;
        metaEvents.push({
          type: "evidence_impact",
          impact: "strong",
          message: "The suspect visibly reacts to this evidence.",
        });
      } else if (isRelevant) {
        // Relevant to innocent suspect — moderate pressure
        pressureDelta = 8;
        metaEvents.push({
          type: "evidence_impact",
          impact: "moderate",
          message: "This evidence is relevant to this suspect.",
        });
      } else {
        // Irrelevant evidence — suspect gains confidence
        pressureDelta = -10;
        metaEvents.push({
          type: "evidence_impact",
          impact: "weak",
          message:
            "The suspect seems untroubled by this evidence. They may see you as fishing.",
        });
      }

      userContent =
        `[Detective presents evidence: ${evidenceItem.description}] ${message || ""}`.trim();
      console.log(
        `[EVIDENCE] Session ${sessionId}: presented ${evidenceId} to ${suspectId} (${isRelevant ? "RELEVANT" : "irrelevant"}, delta: ${pressureDelta})`
      );
      break;
    }

    case "silence": {
      suspectState.silenceCount++;
      if (suspectState.silenceCount <= 3) {
        pressureDelta = 5;
      } else {
        pressureDelta = Math.max(1, 5 - (suspectState.silenceCount - 3));
      }
      userContent =
        "[The detective says nothing and stares at the suspect in silence.]";
      break;
    }

    case "bluff": {
      const bluffText = req.body.bluffText || message;
      if (!bluffText) {
        return res
          .status(400)
          .json({ error: "bluff action requires bluffText or message" });
      }
      // 40% chance the suspect calls the bluff
      const bluffCalled = Math.random() < 0.4;
      if (bluffCalled) {
        pressureDelta = -15;
        userContent = `[Detective bluffs: "${bluffText}"] [SYSTEM NOTE: The suspect sees through this bluff. React with confidence and point out why it's not credible.]`;
        metaEvents.push({
          type: "bluff_result",
          called: true,
          message: "The suspect doesn't buy it.",
        });
      } else {
        pressureDelta = 10;
        userContent = `[Detective claims: "${bluffText}"] [SYSTEM NOTE: The suspect is uncertain whether this is true. React with nervousness and partial concessions.]`;
        metaEvents.push({
          type: "bluff_result",
          called: false,
          message: "The suspect seems rattled by your claim.",
        });
      }
      break;
    }

    case "use_testimony": {
      const testimonyText = req.body.text || message;
      if (!testimonyText) {
        return res
          .status(400)
          .json({ error: "use_testimony action requires text or message" });
      }
      userContent = testimonyText;
      // Cross-reference is handled below in detection
      break;
    }

    default: {
      // Normal "ask" — slight passive decay every 5 messages
      if (suspectState.messageCount % 5 === 0 && suspectState.pressure > 15) {
        pressureDelta = -2;
      }

      // Check for repeated question
      if (
        suspectState.lastMessageContent &&
        message &&
        message.toLowerCase().trim() ===
          suspectState.lastMessageContent.toLowerCase().trim()
      ) {
        pressureDelta = -5;
        metaEvents.push({
          type: "repetition",
          message:
            "You asked the same question again. The suspect notices.",
        });
      }
      break;
    }
  }

  // --- Detect cross-reference to another suspect ---
  const crossRef = detectCrossReference(
    userContent,
    session.caseData,
    suspectId
  );
  if (crossRef.detected) {
    pressureDelta += 8;
    extraSystemContext = `[The detective is referencing testimony from ${crossRef.referencedSuspect}. React according to your character — this is a powerful interrogation tactic. Show how this claim affects you and respond to what they're alleging.]`;
    metaEvents.push({
      type: "cross_reference",
      referencedSuspect: crossRef.referencedSuspect,
      message: `You referenced ${crossRef.referencedSuspect}'s testimony. The suspect reacts.`,
    });
    console.log(
      `[CROSS-REF] Session ${sessionId}: ${suspectId} reacting to testimony from ${crossRef.referencedSuspect}`
    );
  }

  // --- Detect contradictions ---
  const contradictionResult = detectContradiction(
    userContent,
    session.caseData,
    suspectId,
    session.contradictionsFound
  );
  if (contradictionResult.found) {
    pressureDelta += 20;
    session.contradictionsFound.add(contradictionResult.contradiction.id);
    metaEvents.push({
      type: "contradiction_found",
      contradictionId: contradictionResult.contradiction.id,
      topic: contradictionResult.contradiction.topic,
      message: `You caught a contradiction: ${contradictionResult.contradiction.description}`,
    });
    extraSystemContext +=
      "\n[SYSTEM NOTE: The detective has caught you in a contradiction. You must react to this — show stress, try to explain it away, or if pressure is very high, start to crack.]";
    console.log(
      `[CONTRADICTION] Session ${sessionId}: ${suspectId} caught on "${contradictionResult.contradiction.topic}"`
    );
  }

  // --- Apply pressure ---
  const oldPressure = suspectState.pressure;
  suspectState.pressure = Math.max(
    0,
    Math.min(100, suspectState.pressure + pressureDelta)
  );

  // Store last message for repetition detection
  if (message) {
    suspectState.lastMessageContent = message;
  }

  // --- Check for evidence unlocks ---
  const newlyUnlocked = checkEvidenceUnlocks(session);
  if (newlyUnlocked.length > 0) {
    for (const ev of newlyUnlocked) {
      metaEvents.push({
        type: "evidence_unlocked",
        evidence: { id: ev.id, type: ev.type, description: ev.description },
        message: `Your forensics team just sent over new results: ${ev.description}`,
      });
    }
    console.log(
      `[EVIDENCE] Session ${sessionId}: ${newlyUnlocked.length} new evidence unlocked`
    );
  }

  // --- Add user message to suspect's conversation history ---
  suspectState.conversationHistory.push({
    role: "user",
    content: userContent,
  });

  // --- Build LLM messages and stream ---
  const llmMessages = buildLLMMessages(session, suspectId, extraSystemContext);

  // Set up SSE
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  // Send meta event first
  res.write(
    `data: ${JSON.stringify({
      type: "meta",
      pressure: suspectState.pressure,
      pressureDelta,
      previousPressure: oldPressure,
      events: metaEvents,
    })}\n\n`
  );

  // Write request to queue for Claude to process
  const reqId = crypto.randomBytes(8).toString("hex");
  const requestFile = path.join(PENDING_DIR, `${reqId}.json`);
  const responseFile = path.join(COMPLETED_DIR, `${reqId}.json`);

  fs.writeFileSync(requestFile, JSON.stringify({
    id: reqId,
    sessionId,
    suspectId,
    systemPrompt: llmMessages[0]?.content || "",
    messages: llmMessages.slice(1),
    timestamp: Date.now(),
  }, null, 2));

  console.log(`[QUEUE] Request ${reqId} queued for suspect ${suspectId}`);

  // Poll for response (Claude processes the file externally)
  const pollInterval = 500; // ms
  const maxWait = 120000; // 2 minutes
  const startTime = Date.now();

  const poll = setInterval(() => {
    if (Date.now() - startTime > maxWait) {
      clearInterval(poll);
      res.write(`data: ${JSON.stringify({ type: "token", content: "*shifts uncomfortably* I... need a moment." })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "done", pressure: suspectState.pressure, messageCount: suspectState.messageCount, suspectId })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      // Clean up
      try { fs.unlinkSync(requestFile); } catch {}
      return;
    }

    if (fs.existsSync(responseFile)) {
      clearInterval(poll);
      try {
        const responseData = JSON.parse(fs.readFileSync(responseFile, "utf-8"));
        const fullResponse = responseData.response || "";

        // Send full response as tokens (simulate streaming)
        const words = fullResponse.split(" ");
        for (const word of words) {
          res.write(`data: ${JSON.stringify({ type: "token", content: word + " " })}\n\n`);
        }

        // Save to conversation history
        if (fullResponse) {
          suspectState.conversationHistory.push({
            role: "assistant",
            content: fullResponse,
          });
        }

        // Log for training data
        const logFile = path.join(LOGS_DIR, `${sessionId}_${suspectId}.jsonl`);
        const logEntry = {
          conversations: llmMessages.map(m => ({
            from: m.role === "system" ? "system" : m.role === "user" ? "human" : "gpt",
            value: m.content,
          })),
        };
        logEntry.conversations.push({ from: "gpt", value: fullResponse });
        fs.appendFileSync(logFile, JSON.stringify(logEntry) + "\n");

        res.write(`data: ${JSON.stringify({ type: "done", pressure: suspectState.pressure, messageCount: suspectState.messageCount, suspectId })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();

        // Clean up queue files
        try { fs.unlinkSync(requestFile); } catch {}
        try { fs.unlinkSync(responseFile); } catch {}
      } catch (err) {
        console.error("[QUEUE] Error reading response:", err.message);
        res.write(`data: ${JSON.stringify({ type: "error", error: "Failed to process response" })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      }
    }
  }, pollInterval);
});

// ---------------------------------------------------------------------------
// POST /api/switch-suspect — Switch to a different suspect
// ---------------------------------------------------------------------------
app.post("/api/switch-suspect", (req, res) => {
  const { sessionId, suspectId } = req.body;

  const session = getSession(sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found." });
  }

  const suspect = session.caseData.suspects.find((s) => s.id === suspectId);
  if (!suspect) {
    return res.status(400).json({
      error: "Invalid suspectId",
      validSuspects: session.caseData.suspects.map((s) => ({
        id: s.id,
        name: s.name,
      })),
    });
  }

  session.activeSuspectId = suspectId;
  const suspectState = session.suspectStates[suspectId];

  console.log(
    `[SWITCH] Session ${sessionId}: switched to ${suspect.name} (pressure: ${suspectState.pressure})`
  );

  // Return suspect info and conversation so far
  res.json({
    suspect: {
      id: suspect.id,
      name: suspect.name,
      age: suspect.age,
      occupation: suspect.occupation,
      relationshipToVictim: suspect.relationshipToVictim,
      personality: suspect.personality,
      publicInfo: suspect.publicInfo,
    },
    pressure: suspectState.pressure,
    messageCount: suspectState.messageCount,
    evidencePresented: Array.from(suspectState.evidencePresented),
    conversationHistory: suspectState.conversationHistory.map((m) => ({
      role: m.role,
      // Strip system notes from user messages for display
      content:
        m.role === "user"
          ? m.content
              .replace(/\[SYSTEM NOTE:.*?\]/g, "")
              .replace(/\[Detective presents evidence:.*?\]/g, (match) => match)
              .trim()
          : m.content,
    })),
  });
});

// ---------------------------------------------------------------------------
// POST /api/accuse — Make final accusation
// ---------------------------------------------------------------------------
app.post("/api/accuse", (req, res) => {
  const { sessionId, suspectId, motive, method, evidenceIds } = req.body;

  const session = getSession(sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found." });
  }

  if (!suspectId) {
    return res.status(400).json({
      error:
        "You must accuse a specific suspect. Provide suspectId.",
      suspects: session.caseData.suspects.map((s) => ({
        id: s.id,
        name: s.name,
      })),
    });
  }

  const suspect = session.caseData.suspects.find((s) => s.id === suspectId);
  if (!suspect) {
    return res.status(400).json({ error: "Invalid suspectId." });
  }

  if (!motive || motive.trim().length < 10) {
    return res.status(400).json({
      error: "Provide a motive (at least 10 characters).",
    });
  }

  const accusation = { suspectId, motive, method: method || "", evidenceIds: evidenceIds || [] };
  const result = calculateGrade(session, accusation);

  const gt = session.caseData.groundTruth;
  const killerSuspect = session.caseData.suspects.find(
    (s) => s.id === gt.killerId
  );

  console.log(
    `[ACCUSE] Session ${sessionId}: accused ${suspect.name} — ${result.correct ? "CORRECT" : "WRONG"} — Grade: ${result.grade} (${result.score})`
  );

  const response = {
    grade: result.grade,
    score: result.score,
    correct: result.correct,
    description: result.description,
    breakdown: result.breakdown,
    accusedSuspect: suspect.name,
    stats: {
      timeElapsed: Math.round((Date.now() - session.startTime) / 1000),
      contradictionsFound: Array.from(session.contradictionsFound),
      totalContradictions: session.caseData.contradictions.length,
      suspects: {},
    },
    truth: {
      killer: killerSuspect?.name || gt.killerId,
      whatHappened: gt.whatHappened,
      motive: gt.motive,
      method: gt.method,
    },
  };

  // Add per-suspect stats
  for (const [id, state] of Object.entries(session.suspectStates)) {
    const s = session.caseData.suspects.find((x) => x.id === id);
    response.stats.suspects[id] = {
      name: s?.name || id,
      pressure: state.pressure,
      messageCount: state.messageCount,
      evidencePresented: Array.from(state.evidencePresented),
    };
  }

  // Clean up session
  sessions.delete(sessionId);

  res.json(response);
});

// ---------------------------------------------------------------------------
// GET /api/case-board/:sessionId — Case board data
// ---------------------------------------------------------------------------
app.get("/api/case-board/:sessionId", (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found." });
  }

  const caseData = session.caseData;

  // Build suspect alibis from their public info and cover stories
  const suspectAlibis = caseData.suspects.map((s) => ({
    id: s.id,
    name: s.name,
    publicInfo: s.publicInfo,
    pressure: session.suspectStates[s.id].pressure,
    messageCount: session.suspectStates[s.id].messageCount,
  }));

  // All evidence (unlocked only)
  const evidence = caseData.evidence
    .filter((e) => e.unlocked)
    .map((e) => ({
      id: e.id,
      type: e.type,
      description: e.description,
    }));

  // Contradictions found so far
  const contradictions = caseData.contradictions
    .filter((c) => session.contradictionsFound.has(c.id))
    .map((c) => ({
      id: c.id,
      topic: c.topic,
      description: c.description,
      suspectId: c.suspectId,
    }));

  res.json({
    caseId: session.caseId,
    title: caseData.title,
    victim: caseData.victim,
    timeline: caseData.timeline,
    suspects: suspectAlibis,
    evidence,
    contradictionsFound: contradictions,
    totalContradictions: caseData.contradictions.length,
    timeElapsed: Math.round((Date.now() - session.startTime) / 1000),
  });
});

// ---------------------------------------------------------------------------
// Error handling middleware
// ---------------------------------------------------------------------------
app.use((err, _req, res, _next) => {
  console.error("[ERROR]", err.message);
  res.status(500).json({ error: "Internal server error." });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`\n  ALIBI v2 — Multi-Suspect Interrogation Game Server`);
  console.log(`  ===================================================`);
  console.log(`  Server:     http://localhost:${PORT}`);
  console.log(`  Backend:    Claude (file queue at ./queue/)`);
  console.log(`  Logs:       ./logs/`)
  console.log(`  Cases:      ${Object.keys(CASES).length} loaded`);
  console.log(
    `  Suspects:   ${Object.values(CASES).reduce((sum, c) => sum + c.suspects.length, 0)} total`
  );
  console.log(`  Static:     ./public/\n`);
});
