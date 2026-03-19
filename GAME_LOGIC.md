# Alibi: Game Logic Design Document

## Version 2.0 — The Investigation Rebuild

### Problem Statement

The current MVP has a fatal design flaw: the player already knows who the killer is. Each case has one suspect, and the gameplay reduces to poking them with evidence until they crack. There is no mystery, no deduction, and no investigation. The player is a button-presser, not a detective.

This document redesigns Alibi from the ground up as a genuine investigation game where the player must figure out **who** did it, **why**, and **how** — using interrogation as their primary tool.

---

## 1. The Core Loop

```
┌─────────────────────────────────────────────────────┐
│                  CASE BRIEFING                       │
│  Victim info, crime scene, initial evidence          │
│  2-3 suspects introduced with basic profiles         │
│  Player chooses who to interrogate first             │
└──────────────────────┬──────────────────────────────┘
                       │
                       ▼
         ┌─────────────────────────────┐
         │      INTERROGATION          │◄──────────┐
         │  Talk to suspects           │           │
         │  Present evidence           │           │
         │  Cross-reference testimony  │           │
         │  Bluff, stay silent         │           │
         └──────────┬──────────────────┘           │
                    │                              │
                    ▼                              │
         ┌─────────────────────────────┐           │
         │       CASE BOARD            │───────────┘
         │  Review evidence & timeline │
         │  Find contradictions        │
         │  Strategize next moves      │
         └──────────┬──────────────────┘
                    │
                    ▼
         ┌─────────────────────────────┐
         │       ACCUSATION            │
         │  Who? Why? How?             │
         │  Supporting evidence        │
         │  Final grade                │
         └─────────────────────────────┘
```

The player cycles between Interrogation and Case Board freely. New evidence arrives periodically. The game ends when the player makes their accusation.

---

## 2. Phase 1: Case Briefing

### What the Player Receives

When a case begins, the player sees a briefing package containing:

1. **Victim Profile**
   - Name, age, occupation, photo description
   - Brief personal background (relationships, reputation, known conflicts)

2. **Crime Scene Summary**
   - Location description
   - State of the scene (signs of struggle, staged, etc.)
   - What first responders observed

3. **Cause & Time of Death**
   - Autopsy summary (cause of death, estimated time window)
   - Any notable forensic details (toxicology pending, defensive wounds, etc.)

4. **Initial Evidence** (3-4 pieces)
   - First-pass physical evidence from the scene
   - Preliminary witness statements from non-suspects
   - Any digital or financial leads immediately available

5. **Suspect Dossiers** (2-3 suspects)
   - Name, age, occupation, photo description
   - Relationship to victim
   - Reason they are a suspect (motive, proximity, opportunity)
   - Brief personality sketch (visible to player to guide approach)
   - Their stated alibi (one sentence summary)

### What the Player Does NOT Receive

- Who the killer is
- Ground truth details
- Which evidence is most important
- What contradictions exist
- How suspects relate to each other beyond surface-level connections

### Player's First Decision

After reading the briefing, the player chooses which suspect to interrogate first. This choice matters — the first suspect gets a "cold open" advantage, meaning they have not had time to coordinate with anyone. Suspects interrogated later may reference having "been waiting for hours," which affects their emotional state.

---

## 3. Phase 2: Interrogation

### Room Structure

Each suspect sits in a separate interrogation room. The player can switch between rooms at any time. Conversations persist — when you return to a suspect, they remember everything you discussed. They also remember how long they have been waiting.

### Conversation Thread Model

Each suspect maintains an independent conversation thread with the LLM. The system prompt for each suspect encodes:

- Their character, personality, and background
- What they know (which varies — the guilty one knows everything, innocents know fragments)
- Their current emotional state (derived from pressure level)
- What evidence has been presented to them specifically
- What testimony from other suspects has been quoted to them
- How long they have been waiting (affects patience and emotional state)

### Player Actions

The player has six distinct action types:

#### 3a. Ask Questions (Free Text)

The player types any question. This is the bread and butter of the game.

- No restrictions on what can be asked
- The suspect responds in character
- Effective questions are specific and targeted
- Vague questions get vague answers
- Repeating the same question triggers frustration, not repetition (see Anti-Stalling Mechanics)

#### 3b. Present Evidence

The player selects a specific piece of evidence from their unlocked evidence list and presents it to the suspect.

**Mechanics:**

- The system wraps the evidence in a `[Detective presents evidence: ...]` block prepended to the player's message
- The suspect must react to the evidence in character
- Relevant evidence (directly contradicts the suspect's claims) causes a large pressure increase
- Irrelevant evidence (does not relate to this suspect) causes the suspect to gain confidence (pressure decrease)
- Partially relevant evidence (tangentially related) has a moderate effect

**Relevance Determination:**

Each piece of evidence in the case data has a `relevance` map indicating how relevant it is to each suspect:

```javascript
{
  id: "e5",
  type: "physical",
  description: "Blood smear on a jacket sleeve",
  unlocked: false,
  relevance: {
    "suspect-marcus": "critical",   // directly incriminating
    "suspect-jenny": "none",        // unrelated
    "suspect-carlos": "tangential"  // explains something but not incriminating
  }
}
```

Relevance levels and their pressure effects:
- `"critical"`: +20 pressure, suspect visibly shaken
- `"moderate"`: +10 pressure, suspect uncomfortable
- `"tangential"`: +3 pressure, suspect mildly concerned
- `"none"`: -8 pressure, suspect gains confidence ("You've got nothing on me")

#### 3c. Use Testimony (Cross-Reference)

The player quotes or paraphrases what another suspect said and confronts the current suspect with it.

**Mechanics:**

- The player selects a suspect to quote and types the testimony
- The system wraps it: `[Detective quotes testimony from {other suspect}: "{player's text}"]`
- The system also appends context: `[SYSTEM NOTE: {accuracy assessment of the quote}]`
- The LLM must respond to the confrontation in character

**Accuracy Tracking:**

The server tracks all suspect statements. When the player quotes testimony, the system checks whether the quote is:

- **Accurate**: The other suspect actually said something close to this. Pressure effect is strong (+12 for guilty, +5 for innocent).
- **Paraphrased**: The gist is right but details are altered. Moderate effect (+8 for guilty, +3 for innocent).
- **Fabricated**: The player is making it up — this is actually a bluff through the testimony mechanic. If the current suspect has no way to verify, it works like a bluff. If the suspects know each other well enough to doubt it, they may push back.

This is the most powerful mechanic in the game. It turns two separate conversations into a web of cross-referenced claims.

#### 3d. Stay Silent

The player says nothing. The suspect sits in silence.

**Mechanics:**

- First 3 silences: +5 pressure each. The suspect gets uncomfortable, may volunteer information.
- Silences 4-6: +3 pressure each. Diminishing returns. Suspect starts getting annoyed.
- Silences 7+: +1 pressure each. Suspect demands the detective either ask something or let them go.
- **Guilty suspect behavior during silence**: fidgets, avoids eye contact, may accidentally say something revealing
- **Innocent suspect behavior during silence**: gets angry, demands to know what is going on, threatens to call a lawyer

#### 3e. Bluff

The player lies about evidence they do not have, or makes a false claim about what they know.

**Mechanics:**

- Bluff success is NOT random. It is determined by plausibility:
  - **Plausible bluff** (could be true given the case context): 70% success rate
  - **Implausible bluff** (contradicts known facts): 30% success rate
  - **Absurd bluff** (clearly impossible): 10% success rate
- The plausibility assessment is done by including case context in the system prompt and letting the LLM evaluate naturally
- Successful bluff: +10 pressure, suspect gets nervous and may reveal information
- Failed bluff (suspect calls it): -15 pressure, suspect gains confidence and becomes more guarded
- The system prompt instructs the suspect on how to evaluate bluffs based on what they know

**Bluff Risk/Reward:**

Bluffs are high-risk, high-reward. They can unlock information you would not get otherwise, but a failed bluff makes the suspect harder to crack going forward. The pressure penalty for a failed bluff is steep enough that players cannot spam bluffs without consequence.

#### 3f. Confront with Contradiction

A specific action where the player identifies a contradiction between two things the suspect has said, or between the suspect's statement and a known fact.

**Mechanics:**

- The player highlights the contradiction: "You said X, but earlier you said Y" or "You said X, but the evidence shows Y"
- The system evaluates whether a genuine contradiction exists (keyword matching + LLM evaluation)
- If a real contradiction is caught:
  - +15 pressure for guilty suspect (they scramble to explain)
  - +5 pressure for innocent suspect (they clarify the misunderstanding)
  - Contradiction is logged in the case board
  - The guilty suspect's explanation will contain new lies or partial truths that can be further exploited
- If no real contradiction exists:
  - -5 pressure (suspect points out the detective is confused)
  - No contradiction logged

### Evidence Unlock Schedule

Evidence does not all arrive at once. The forensics team, digital analysts, and field detectives continue working while the player interrogates.

**Unlock Triggers:**

1. **Time-based**: New evidence arrives every 5 minutes of real play time (configurable per case difficulty)
2. **Message-based**: Every 8 messages exchanged (across all suspects combined), one new piece unlocks
3. **Milestone-based**: Certain evidence unlocks only when specific conditions are met:
   - "Lab results came back" — unlocks after 10 minutes regardless of messages
   - "Witness came forward" — unlocks after player has talked to at least 2 suspects
   - "Digital forensics found something" — unlocks after player has presented at least 2 pieces of evidence

**Notification:**

When new evidence arrives, the player receives an in-game notification:

```
[FORENSICS UPDATE] New evidence has arrived from the lab.
Check your case board for details.
```

The notification appears regardless of which room the player is in. The new evidence is immediately available for presentation.

---

## 4. Phase 3: Case Board

### Overview

The case board is an out-of-interrogation screen where the player reviews everything they know and plans their next move. It is available at any time between interrogation turns.

### Case Board Components

#### 4a. Evidence Panel

All unlocked evidence, organized by type:

| Type | Icon | Examples |
|------|------|----------|
| Physical | Fingerprint | Murder weapon, blood, fibers, DNA |
| Forensic | Microscope | Toxicology, ballistics, lab analysis |
| Witness | Eye | Eyewitness statements, character testimony |
| Digital | Phone | Phone records, emails, GPS, search history |
| Financial | Dollar | Bank records, insurance, debts, transactions |
| Documentary | Folder | Contracts, letters, legal documents |

Each evidence card shows:
- Description
- When it was unlocked
- Which suspects it has been presented to (with their reaction summary)
- Player notes (editable)

#### 4b. Timeline

A visual timeline showing:
- Key events leading up to the crime (from evidence and testimony)
- Where each suspect claims they were at each time
- Conflicting claims highlighted automatically
- Time of death window clearly marked

The timeline auto-populates based on timestamps mentioned in evidence and testimony. The player can also manually add entries.

#### 4c. Suspect Cards

For each suspect:
- Profile information
- Their stated alibi (auto-extracted from conversation)
- Key claims they have made (auto-extracted from conversation)
- Contradictions caught (highlighted)
- Current pressure level
- Number of messages exchanged
- Player's private notes (editable)
- A "suspicion meter" — the player manually adjusts this to track their own thinking

#### 4d. Contradiction Log

A list of all contradictions the player has identified:
- What the suspect said vs. what contradicts it
- Whether it was a self-contradiction (said two different things) or evidence-contradiction (said something that conflicts with evidence)
- Which suspect it applies to
- Linked evidence

#### 4e. Connection Board (Optional Visual Feature)

A visual board where the player can draw lines between:
- Suspects and evidence
- Suspects and other suspects
- Evidence and timeline events
- Labeled connections ("alibi conflicts with," "motive for," "had access to")

This is a planning tool — it does not affect gameplay mechanics but helps the player organize their thinking.

---

## 5. Phase 4: Accusation

### Building the Case

When the player is ready to make their accusation, they must provide:

1. **Who**: Select one suspect as the killer
2. **Motive**: Free-text explanation of why they did it
3. **Method**: Free-text explanation of how they did it
4. **Supporting Evidence**: Select minimum 3 pieces of evidence (from unlocked evidence)
5. **Key Contradictions**: Optionally highlight contradictions that support their case

### Accusation Validation

The game does NOT prevent the player from making a wrong accusation. There is no "are you sure?" confirmation beyond a single prompt. The player makes their case and lives with the result.

### Grading Rubric

**Total: 100 points**

| Category | Points | Criteria |
|----------|--------|----------|
| Correct Killer | 50 | Binary — right or wrong. 50 points if the accused is the actual killer, 0 if not. |
| Correct Motive | 15 | Keyword and semantic matching against ground truth motive. Partial credit possible. |
| Correct Method | 10 | Keyword and semantic matching against ground truth method. Partial credit possible. |
| Evidence Quality | 15 | Based on how many selected evidence pieces are actually relevant to the real case. Presenting irrelevant evidence lowers this score. |
| Confession Bonus | 10 | Did the guilty suspect confess during interrogation? Full 10 if yes, 0 if no. |

**Grade Thresholds:**

| Grade | Score | Description |
|-------|-------|-------------|
| S | 90-100 | Masterful investigation. Correct killer, correct motive, correct method, strong evidence, got a confession. The DA is thrilled. |
| A | 75-89 | Excellent detective work. Correct killer, mostly right on details, solid evidence package. Conviction is virtually guaranteed. |
| B | 60-74 | Good investigation. Correct killer, some details wrong or evidence could be stronger. A competent prosecutor can make it work. |
| C | 45-59 | Passable case. Correct killer but weak evidence or wrong details. The jury could go either way. |
| D | 25-44 | Weak case. Accused the wrong person, or accused the right person with almost no supporting evidence. Defense attorney eats you alive. |
| F | 0-24 | Case collapsed. Wrong suspect, no evidence, no understanding of what happened. The real killer walks free. |

### Accusation Results Screen

After the accusation, the player sees:

1. **Their accusation** — who, why, how, evidence
2. **The truth** — full ground truth narrative
3. **Grade breakdown** — points per category with explanation
4. **What they missed** — evidence they never found, contradictions they never caught, questions they never asked
5. **Suspect debrief** — what each suspect was actually hiding and why they acted the way they did (including innocent suspects' secrets)
6. **Stats** — total time, messages exchanged per suspect, evidence utilization rate, pressure peaks

---

## 6. Suspect Behavior Design

### 6a. The Guilty Suspect

The guilty suspect is the most complex AI character. Their behavior is governed by these principles:

**Alibi Structure:**
- Has a prepared alibi with a clear timeline
- The alibi has 2-4 specific holes that can be exposed with the right evidence or cross-referencing
- The holes are NOT obvious — they require combining multiple pieces of information
- Example: "I was at home watching TV" — but their phone GPS says otherwise, and a neighbor heard them leave

**Lying Behavior:**
- Lies are specific and detailed (not vague — vague lies are too easy to spot)
- Lies are internally consistent UNTIL the player finds the seams
- When caught in a lie, the suspect does NOT immediately crumble. They:
  1. First attempt: deny or reinterpret ("That's not what I meant")
  2. Second attempt: offer a plausible alternative explanation
  3. Third attempt (under high pressure): shift the story slightly, introducing a new lie to cover the old one
  4. Fourth attempt (very high pressure): show emotional cracks, may admit to a lesser offense ("Fine, I was there, but I didn't kill anyone")
- Each layer of lies gives the player new angles to probe

**Emotional Arc:**
- **Low pressure (0-25)**: Calm, cooperative, may even be charming. Expresses sadness about the victim. Volunteers harmless information freely.
- **Medium pressure (26-50)**: More guarded. Answers become shorter. Starts asking "Am I a suspect?" and "Do I need a lawyer?"
- **High pressure (51-75)**: Visibly stressed. Makes small mistakes in their story. Gets defensive. May lash out at the detective. Shows genuine emotion (guilt, fear, anger).
- **Critical pressure (76-90)**: Near breaking point. Contradicts themselves. Hands shaking (described in text). Long pauses before answering. May reveal details they should not know.
- **Breaking point (91-100)**: Confession becomes possible IF the player has presented the right evidence and caught enough contradictions. Even here, the confession is not automatic — the player must create the moment.

**Confession Requirements:**
- Pressure must be above the case-specific threshold (varies by difficulty)
- Player must have presented a minimum number of relevant evidence pieces
- Player must have caught a minimum number of contradictions
- The confession comes as a dramatic moment — not a data dump. The suspect breaks emotionally.

**Anti-Repetition:**
- The guilty suspect NEVER gives the exact same answer twice
- If asked the same question, they show frustration and either:
  - Add a new detail (which may be true or false)
  - Redirect ("I already told you this. Why aren't you looking at [other suspect]?")
  - Get emotional ("How many times do I have to say it?!")
  - Slip slightly (high pressure: accidentally change a detail)

### 6b. Innocent Suspects (1-2 per case)

Innocent suspects are NOT blank slates. They are hiding their own secrets, which makes them act guilty.

**Secret Structure:**

Each innocent suspect has a personal secret unrelated to the murder:
- An affair
- Drug use or addiction
- Financial fraud or embezzlement
- An illegal side business
- A personal betrayal of the victim (not murder, but something they are ashamed of)
- A compromising situation they were in at the time of the murder

**Why This Matters:**

The secret creates a "false positive" for the player. The innocent suspect:
- Has gaps in their alibi (they were doing something they cannot admit to)
- Acts evasive and nervous about certain topics
- Lies about specific details (to cover their secret, not the murder)
- Reacts strongly when certain evidence is presented (because it threatens to expose their secret)

**But They Are Ultimately Innocent:**

Key differences from the guilty suspect:
- Their timeline checks out for the actual murder if you probe carefully around the right moments
- Their lies are about their SECRET, not about the murder itself. The pattern of what they lie about vs. what they are honest about is the clue.
- They can provide USEFUL information about the case if asked the right questions (they saw something, overheard something, know something about the victim or the guilty suspect)
- Under extreme pressure, they may reveal their secret (which is embarrassing but exonerating) rather than confess to murder
- If they DO "confess" to the murder under extreme pressure, it is a FALSE CONFESSION — and the game penalizes the player for accepting it

**Emotional Arc (differs from guilty):**
- **Low pressure (0-25)**: Cooperative but nervous (about their secret). Eager to help. Volunteers information about other suspects.
- **Medium pressure (26-50)**: Gets defensive about their secret. Redirects questions. Starts asking why the detective is focused on them.
- **High pressure (51-75)**: Angry. "I didn't do this!" becomes a refrain. Threatens to call a lawyer. May start revealing fragments of their secret to explain their behavior.
- **Critical pressure (76-90)**: Either fully reveals their secret ("Fine! You want to know why I was acting weird? Because I was [secret]! But I didn't kill anyone!") or clams up completely and demands a lawyer.
- **Breaking point (91-100)**: Two possible outcomes:
  1. **Reveals secret**: Full disclosure. Exonerating. Provides useful case information as a "thank you" for finally understanding.
  2. **False confession**: Under extreme duress, says what the detective wants to hear. This is a TRAP for the player — accepting it leads to a wrong accusation and a bad grade.

**False Confession Detection:**

A false confession has telltale signs the player should recognize:
- The "confession" is vague and lacks specific details
- The suspect cannot explain the method convincingly
- The suspect's confession contradicts physical evidence
- The suspect seems relieved rather than guilty after confessing (because the pressure stops)

The game tracks whether a false confession occurred. If the player accuses an innocent suspect who gave a false confession, the debrief explains what happened and how to spot it in the future.

### 6c. Cross-Reference Mechanic (Detail)

Cross-referencing is the core investigative technique. Here is how it works mechanically:

**Information Flow:**

```
Suspect A says: "I left the office at 9 PM"
Suspect B says: "A was still at the office when I left at 11 PM"
          ↓
Player asks Suspect A: "Your coworker says you were still at the office at 11. You told me you left at 9."
          ↓
System tags this as a cross-reference confrontation
          ↓
Suspect A must reconcile the contradiction IN CHARACTER
```

**For the Guilty Suspect:**

When confronted with testimony that contradicts their alibi:
- **Panic response**: stumble, pause, then offer a weak explanation
- **Deflection**: attack the other suspect's credibility ("They're lying. They never liked me.")
- **Partial admission**: "Okay, maybe I was there a bit later than I said, but—"
- Pressure increase: +12 to +20 depending on how directly the testimony contradicts their alibi

**For Innocent Suspects:**

When confronted with testimony that contradicts their claims:
- **Natural explanation**: "Oh, right — I forgot, I did come back to grab my jacket. But I was only there for five minutes."
- **Clarification**: "They must mean the other night. On Friday I definitely left at 9."
- **Exasperation**: "This is a misunderstanding. Call [person] and they'll confirm."
- Pressure increase: +3 to +5 (minor — their explanation makes sense)

**The Key Design Insight:**

The guilty suspect's explanations for contradictions generate NEW contradictions. Each patch they apply to their story opens a new seam. The innocent suspect's explanations resolve cleanly. This is the fundamental asymmetry the player must learn to read.

---

## 7. Pressure System

### Per-Suspect Pressure

Each suspect has their own independent pressure meter (0-100). Actions against one suspect do not directly affect another's pressure. However, the player's overall investigative progress can indirectly affect suspects (e.g., an innocent suspect who has been waiting for 30 minutes is more agitated regardless of direct pressure).

### Pressure Effects by Action

| Action | Guilty Suspect | Innocent Suspect |
|--------|---------------|-----------------|
| Ask a probing question | +2 to +5 | +1 to +3 |
| Ask an irrelevant question | -1 (bored) | -1 (confused) |
| Present critical evidence | +20 | +8 (scared but innocent) |
| Present moderate evidence | +10 | +4 |
| Present irrelevant evidence | -8 (confident) | -5 (confused, offended) |
| Use accurate testimony against them | +12 to +20 | +3 to +5 |
| Catch a real contradiction | +15 | +5 |
| Claim a false contradiction | -5 | -5 |
| Successful bluff | +10 | +8 |
| Failed bluff (caught) | -15 | -10 |
| Stay silent (first 3) | +5 | +5 |
| Stay silent (4-6) | +3 | +3 |
| Stay silent (7+) | +1 | +1 |
| Confront with contradiction (accurate) | +15 | +5 |
| Confront with contradiction (inaccurate) | -5 | -5 |

### Pressure Decay

Pressure is not permanent. It decays over time to simulate suspects regaining composure.

**Decay Rules:**

- Pressure decays by 1 point every 2 minutes of real time when the player is NOT actively talking to this suspect (i.e., they are in another room or on the case board)
- Pressure decays by 1 point every 5 normal messages (non-evidence, non-silence) — the suspect regains composure during casual conversation
- Pressure NEVER decays below a floor set by evidence:
  - Each critical evidence piece presented sets a floor of +10 pressure
  - Example: if 3 critical evidence pieces have been presented, pressure never drops below 30
  - This prevents the player from "losing" their progress by stepping away

**Decay Formula:**

```
floor = (criticalEvidencePresented * 10)
decayRate = 1 point per 2 minutes away OR 1 point per 5 casual messages
newPressure = max(floor, currentPressure - decay)
```

### Pressure Visualization

The pressure meter is displayed as a visual element with distinct tiers:

| Range | Color | Label | Visual Effect |
|-------|-------|-------|---------------|
| 0-10 | Blue | Calm | Steady bar |
| 11-30 | Teal | Uneasy | Slight pulse |
| 31-50 | Yellow | Nervous | Moderate pulse |
| 51-70 | Orange | Stressed | Fast pulse, subtle shake |
| 71-85 | Red | Cracking | Erratic pulse, screen edge glow |
| 86-100 | Dark Red | Breaking | Heavy pulse, ambient tension effects |

---

## 8. Anti-Stalling Mechanics

### The "I Already Told You" Problem

In the current MVP, suspects can fall into a repetition loop. The redesign eliminates this with several interlocking systems.

### 8a. Response Variation Engine

The system prompt for each suspect includes explicit instructions:

```
ANTI-REPETITION RULES:
1. NEVER give the same answer to the same question twice. If asked something
   you have already answered, show one of these reactions:
   - Frustration: "I already told you. [brief different phrasing]. What else
     do you want from me?"
   - New detail: Add one small new piece of information you haven't mentioned.
     It can be true or false, but it must be new.
   - Emotional escalation: If this is the third time, show anger or distress.
     "Why do you keep asking me this?! I said [answer]. Are you trying to
     trip me up?"
   - Redirect: Turn it back on the detective. "You keep asking the same
     questions. Maybe you should be looking at [other suspect] instead."
2. Track which topics you have covered. When a topic is exhausted, acknowledge
   it and steer toward something new.
3. If the detective seems stuck, drop a subtle hint — mention something you
   have not been asked about yet. This keeps the game moving.
```

### 8b. Conversation Staleness Tracker

The server tracks how many times each topic has been raised with each suspect.

**Topic Categories:**
- Alibi/timeline
- Relationship with victim
- Motive
- Specific evidence items (one category per item)
- Relationship with other suspects
- Personal background
- Emotional state

**Staleness Thresholds:**
- 1-2 mentions: Normal responses
- 3-4 mentions: System injects `[SYSTEM NOTE: The detective is asking about {topic} again. Show frustration and add one new detail or redirect.]`
- 5+ mentions: System injects `[SYSTEM NOTE: This topic is exhausted. Refuse to answer further. Demand the detective move on or ask for a lawyer. Do NOT repeat previous answers.]`

### 8c. New Evidence Injection

New evidence unlocking serves a dual purpose: giving the player new tools AND giving the conversation new material.

When new evidence unlocks:
- The suspect can be presented with it (new conversation thread)
- The evidence may connect to something the suspect already said, creating a new angle
- The notification interrupts staleness patterns and gives the player a reason to reassess

### 8d. Time Pressure (Configurable)

An optional mechanic for harder difficulties:

- **Easy mode**: No time limit. Suspects wait indefinitely.
- **Medium mode**: Suspects start asking for a lawyer after 20 minutes of real time per suspect. After 30 minutes, they lawyer up and stop talking (but can still be presented evidence — they just respond with "my lawyer advises me not to answer").
- **Hard mode**: 15-minute lawyer timer. Additionally, new evidence stops arriving after 30 minutes total — whatever you have is what you get.

The timer is per-suspect and only counts time spent in their room.

### 8e. Suspect Initiative

Suspects are not purely reactive. At certain trigger points, they initiate:

- **Unprompted statements**: "Look, there's something I should tell you..." (happens when pressure is moderate and the suspect wants to redirect)
- **Questions to the detective**: "Am I under arrest? Because if not, I'd like to leave." (happens at moderate-high pressure as a pressure release valve)
- **Emotional outbursts**: "This is insane! I didn't do this!" (happens when pressure changes rapidly)
- **Accusations of others**: "If you're looking for someone with a reason to hurt [victim], you should talk to [other suspect]." (happens when suspect is trying to deflect)

These are triggered by conditions in the game state and injected as system notes to the LLM.

---

## 9. Scoring System (Detailed)

### 9a. Score Calculation

**Correct Killer Identified: 50 points**

Binary. The player either accuses the right person or they do not.

- Right suspect: 50 points
- Wrong suspect: 0 points

This is weighted heavily because it IS the core challenge. Everything else is secondary to answering the central question correctly.

**Correct Motive: 15 points**

Evaluated by keyword matching and semantic similarity against the ground truth motive.

```javascript
function scoreMotive(playerMotive, groundTruthMotive) {
  // Extract key concepts from ground truth
  const keyConcepts = groundTruthMotive.concepts; // pre-defined list
  // e.g., ["financial", "debt", "embezzlement", "exposure", "fear"]

  let matches = 0;
  for (const concept of keyConcepts) {
    if (playerMotive.toLowerCase().includes(concept)) {
      matches++;
    }
  }

  const ratio = matches / keyConcepts.length;
  return Math.round(ratio * 15);
}
```

Partial credit is awarded. Getting the general category right ("money problems") but missing the specifics ("fear of exposure for embezzlement") earns 8-10 out of 15.

**Correct Method: 10 points**

Same approach as motive — keyword matching against ground truth method.

Key concepts are pre-defined for each case. Example for a poisoning case:
- Must mention: poison/poisoning (3 points)
- Must mention: specific poison name (3 points)
- Must mention: delivery method, e.g., tea/champagne (2 points)
- Must mention: timeframe/repeated doses (2 points)

**Evidence Quality: 15 points**

Based on the evidence the player selects to support their accusation.

```javascript
function scoreEvidence(selectedEvidence, groundTruth, accusedSuspect) {
  let score = 0;
  const relevant = selectedEvidence.filter(e =>
    e.relevance[accusedSuspect] === "critical" ||
    e.relevance[accusedSuspect] === "moderate"
  );
  const irrelevant = selectedEvidence.filter(e =>
    e.relevance[accusedSuspect] === "none"
  );

  // Points for relevant evidence
  score += Math.min(15, relevant.length * 4);

  // Penalty for irrelevant evidence (sloppy detective work)
  score -= irrelevant.length * 2;

  return Math.max(0, Math.min(15, score));
}
```

Selecting irrelevant evidence actively hurts the score. A detective who throws everything at the wall is penalized. Quality over quantity.

**Confession Bonus: 10 points**

- Got a genuine confession from the guilty suspect: 10 points
- Got a partial admission ("I was there, but..."): 5 points
- No confession: 0 points
- Got a FALSE confession from an innocent suspect and accused them: -10 points (penalty)

### 9b. Grade Assignment

| Grade | Score Range | Title | Description |
|-------|------------|-------|-------------|
| S | 90-100 | "Case Closed: Distinguished" | Correct killer, correct motive, correct method, confession obtained, evidence ironclad. The department pins a commendation on your wall. |
| A | 75-89 | "Case Closed: Exemplary" | Correct killer, strong case. Minor gaps in motive or method understanding. Conviction is nearly certain. |
| B | 60-74 | "Case Closed: Solid" | Correct killer, decent evidence. A few weak points a defense attorney might exploit, but the jury should convict. |
| C | 45-59 | "Case Closed: Shaky" | Correct killer, but the case has real holes. The evidence is circumstantial at best. Might get a plea deal, might not. |
| D | 25-44 | "Case Dismissed" | Wrong suspect or fatally weak evidence. The DA declines to prosecute. The real killer may never face justice. |
| F | 0-24 | "Wrongful Accusation" | Accused an innocent person. The real killer walks free. Internal Affairs wants a word with you. |

### 9c. Post-Case Analytics

Beyond the letter grade, the player receives detailed analytics:

```
CASE ANALYTICS
══════════════
Time spent:           23 minutes
Messages exchanged:   47 (Marcus: 22, Jenny: 14, Carlos: 11)
Evidence found:       7 / 9
Evidence presented:   5 / 7
Evidence utilized:    3 (in accusation)
Contradictions found: 4 / 6
Peak pressure:        Marcus: 87, Jenny: 43, Carlos: 29
Bluffs attempted:     3 (2 successful, 1 caught)
Silences used:        4
Cross-references:     6
False leads pursued:  2

MISSED OPPORTUNITIES
════════════════════
- You never asked Marcus about the kitchen exit. Security footage
  shows he used it the night of the murder.
- You never presented Evidence #8 (insurance policy) to Marcus.
  This would have been devastating to his alibi.
- Jenny mentioned seeing a car in the parking lot at 11:30 PM.
  If you had followed up, she would have identified Marcus's car.
```

---

## 10. Complete Data Model

### 10a. Case Definition

```typescript
interface CaseDefinition {
  caseId: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";

  victim: {
    name: string;
    age: number;
    occupation: string;
    background: string;         // 2-3 sentences of personal history
    causeOfDeath: string;
    timeOfDeath: string;        // "Between X and Y, [date]"
    location: string;
    crimeSceneDescription: string;  // What the scene looked like
  };

  suspects: Suspect[];            // 2-3 suspects per case

  evidence: Evidence[];           // 6-12 pieces per case

  groundTruth: {
    killerId: string;             // References suspect.id
    whatHappened: string;         // Full narrative of the crime
    motive: string;              // Concise motive statement
    motiveKeyConcepts: string[]; // Keywords for scoring
    method: string;              // Concise method statement
    methodKeyConcepts: string[]; // Keywords for scoring
    keyContradictions: Contradiction[];
    timeline: TimelineEvent[];   // Complete true timeline
  };

  config: {
    confessionThreshold: {
      minPressure: number;          // e.g., 85
      minEvidencePresented: number; // e.g., 4
      minContradictionsCaught: number; // e.g., 2
    };
    evidenceUnlockSchedule: EvidenceUnlockRule[];
    lawyerTimerMinutes: number | null; // null = no timer
  };
}
```

### 10b. Suspect Definition

```typescript
interface Suspect {
  id: string;                    // e.g., "suspect-marcus"
  name: string;
  age: number;
  occupation: string;
  relationshipToVictim: string;
  personality: string;           // Brief description for player
  isGuilty: boolean;

  // --- Hidden from player ---
  background: string;            // Full character background
  alibi: {
    stated: string;              // What they tell the detective
    truth: string;               // What actually happened
    holes: string[];             // Specific weak points
  };

  secret: string | null;         // For innocent suspects: what they're hiding
  secretType: "affair" | "financial" | "substance" | "betrayal" | "illegal" | null;

  knownInformation: string[];    // Things this suspect genuinely knows
                                 // about the case (saw, heard, was told)

  systemPrompt: string;          // Full LLM system prompt for this character

  confessionRequirements: {      // Only for guilty suspect
    minPressure: number;
    minCriticalEvidence: number;
    minContradictions: number;
  } | null;

  falseConfessionRisk: boolean;  // For innocent suspects under extreme pressure
}
```

### 10c. Evidence Definition

```typescript
interface Evidence {
  id: string;                    // e.g., "e1", "e2"
  type: "physical" | "forensic" | "witness" | "digital" | "financial" | "documentary";
  description: string;           // What the player sees
  detailedDescription: string;   // More detail shown on hover/click
  unlocked: boolean;             // Whether the player can see/use this

  // Relevance to each suspect (how they react when presented with it)
  relevance: {
    [suspectId: string]: "critical" | "moderate" | "tangential" | "none";
  };

  // Unlock conditions
  unlockRule: {
    type: "immediate" | "time" | "message_count" | "milestone";
    timeMinutes?: number;        // For time-based
    messageCount?: number;       // For message-based
    milestone?: string;          // For milestone-based (e.g., "talked_to_2_suspects")
  };

  // For scoring: which ground truth elements does this evidence support?
  supportsGroundTruth: string[]; // e.g., ["motive", "method", "timeline"]
}
```

### 10d. Game Session State

```typescript
interface GameSession {
  sessionId: string;             // Unique session identifier
  caseId: string;
  startTime: number;             // Unix timestamp

  // --- Per-suspect state ---
  suspectStates: {
    [suspectId: string]: SuspectState;
  };

  // --- Global game state ---
  evidence: Evidence[];          // Session copy with unlock state
  evidencePresented: {           // Tracks which evidence shown to whom
    [evidenceId: string]: string[];  // List of suspect IDs it was shown to
  };
  contradictionsFound: Contradiction[];

  // --- Case board state ---
  playerNotes: {
    [suspectId: string]: string; // Player's notes per suspect
  };
  timelineEntries: TimelineEntry[];  // Player-added timeline entries
  connections: Connection[];     // Player-drawn connections on case board
  suspicionRatings: {
    [suspectId: string]: number; // 0-100, player's gut feeling
  };

  // --- Game progress ---
  totalMessages: number;         // Across all suspects
  currentSuspect: string | null; // Which room the player is in
  phase: "briefing" | "interrogation" | "caseboard" | "accusation" | "complete";

  // --- Scoring data ---
  confessionObtained: boolean;
  confessionType: "genuine" | "partial" | "false" | null;
  accusation: Accusation | null;
  result: CaseResult | null;
}
```

### 10e. Per-Suspect Session State

```typescript
interface SuspectState {
  suspectId: string;
  pressure: number;              // 0-100
  pressureFloor: number;         // Minimum pressure (from critical evidence)

  conversationHistory: Message[];
  messageCount: number;

  // --- Evidence tracking ---
  evidencePresented: Set<string>;       // Evidence IDs shown to this suspect
  criticalEvidencePresented: number;    // Count of critical-relevance evidence

  // --- Contradiction tracking ---
  contradictionsCaught: number;
  selfContradictions: string[];         // Logged self-contradictions
  evidenceContradictions: string[];     // Logged evidence-vs-testimony contradictions

  // --- Behavioral tracking ---
  silenceCount: number;
  bluffAttempts: number;
  bluffSuccesses: number;
  crossReferences: number;              // Times testimony was used against them

  // --- Topic staleness ---
  topicMentions: {
    [topic: string]: number;           // How many times each topic raised
  };

  // --- Timing ---
  timeInRoom: number;                  // Seconds spent interrogating this suspect
  lastInteractionTime: number;         // For pressure decay calculation
  waitingTime: number;                 // How long they've been waiting (not being talked to)

  // --- State flags ---
  hasConfessed: boolean;
  confessionType: "genuine" | "partial" | "false" | null;
  hasLawyeredUp: boolean;
  hasRevealedSecret: boolean;          // For innocent suspects
  secretRevealed: string | null;       // What they revealed
}
```

### 10f. Message Format

```typescript
interface Message {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;

  // Metadata (not sent to LLM, used for tracking)
  meta?: {
    action: "ask" | "present_evidence" | "use_testimony" | "silence" | "bluff" | "confront_contradiction";
    evidenceId?: string;           // For present_evidence
    quotedSuspectId?: string;      // For use_testimony
    pressureDelta?: number;        // How much pressure changed
    contradictionDetected?: boolean;
    bluffResult?: "success" | "caught";
    topicTags?: string[];          // Which topics this message touches
  };
}
```

### 10g. Contradiction Model

```typescript
interface Contradiction {
  id: string;
  type: "self" | "evidence" | "cross_suspect";
  suspectId: string;              // Who contradicted themselves or was contradicted

  // What they said
  claim: string;
  claimMessageIndex: number;      // Reference to conversation history

  // What contradicts it
  contradictedBy: string;         // Description of contradicting fact
  contradictedBySource: "self" | "evidence" | string;  // "self", evidence ID, or other suspect ID

  // When it was caught
  caughtAt: number;               // Timestamp
  caughtByPlayer: boolean;        // Did the player identify it, or was it auto-detected?
}
```

### 10h. Accusation Model

```typescript
interface Accusation {
  accusedSuspectId: string;
  motive: string;                 // Player's stated motive
  method: string;                 // Player's stated method
  selectedEvidence: string[];     // Evidence IDs (minimum 3)
  selectedContradictions: string[]; // Contradiction IDs (optional)
  freeformSummary: string;        // Player's case summary
  timestamp: number;
}
```

### 10i. Case Result Model

```typescript
interface CaseResult {
  caseId: string;
  sessionId: string;

  // --- Score breakdown ---
  score: {
    total: number;                // 0-100
    killerCorrect: number;        // 0 or 50
    motiveScore: number;          // 0-15
    methodScore: number;          // 0-10
    evidenceScore: number;        // 0-15
    confessionBonus: number;      // -10 to 10
  };

  grade: "S" | "A" | "B" | "C" | "D" | "F";
  gradeTitle: string;
  gradeDescription: string;

  // --- Ground truth reveal ---
  groundTruth: {
    killerId: string;
    killerName: string;
    whatHappened: string;
    motive: string;
    method: string;
  };

  // --- What the player missed ---
  missedEvidence: Evidence[];     // Evidence never found or never presented
  missedContradictions: Contradiction[];  // Contradictions never caught
  missedOpportunities: string[];  // Human-readable tips ("You never asked X about Y")

  // --- Suspect debriefs ---
  suspectDebriefs: {
    [suspectId: string]: {
      name: string;
      wasGuilty: boolean;
      secret: string | null;
      whatTheyWereHiding: string;
      keyInformationPlayerMissed: string[];
    };
  };

  // --- Session stats ---
  stats: {
    totalTime: number;             // Seconds
    totalMessages: number;
    messagesPerSuspect: { [id: string]: number };
    evidenceFound: number;
    evidenceTotal: number;
    evidenceUtilized: number;      // In accusation
    contradictionsFound: number;
    contradictionsTotal: number;
    peakPressure: { [id: string]: number };
    bluffsAttempted: number;
    bluffsSuccessful: number;
    crossReferences: number;
    silencesUsed: number;
    falseLeadsPursued: number;     // Time spent on topics unrelated to the actual crime
  };
}
```

---

## 11. LLM Integration Architecture

### 11a. System Prompt Construction

Each suspect's system prompt is dynamically assembled from multiple layers:

```
Layer 1: Character Definition (static)
  - Name, background, personality
  - What they know about the case
  - Their alibi (true and false versions)
  - Their secret (for innocents)
  - Behavior rules and personality guidelines

Layer 2: Anti-Repetition Rules (static)
  - Instructions to never repeat themselves
  - How to handle repeated questions
  - When to volunteer new information

Layer 3: Pressure Context (dynamic, updated each turn)
  - Current pressure level and behavioral expectations
  - "[SYSTEM NOTE: Pressure is at 73. You are stressed. Show cracks.]"

Layer 4: Evidence Context (dynamic, updated each turn)
  - What evidence has been presented to this suspect
  - How they should react to each piece
  - "[SYSTEM NOTE: The detective has presented 3 pieces of critical evidence.
     You are running out of explanations.]"

Layer 5: Cross-Reference Context (dynamic, updated per confrontation)
  - What testimony from other suspects has been quoted
  - Whether the quotes are accurate
  - "[SYSTEM NOTE: The detective quoted Suspect B as saying '{quote}'.
     This is ACCURATE. React with visible discomfort.]"

Layer 6: Staleness Context (dynamic, updated per turn)
  - Which topics are stale
  - "[SYSTEM NOTE: The detective has asked about your alibi 4 times.
     Show frustration. Add one new detail: mention you stopped for gas
     on the way home (this is a lie — you did not).]"

Layer 7: Waiting Context (dynamic, for suspects not currently being interrogated)
  - How long they have been waiting
  - "[SYSTEM NOTE: You have been waiting alone in this room for 18 minutes.
     You are irritated and anxious. Open with a complaint about the wait.]"
```

### 11b. Conversation Threading

Each suspect has an independent message array sent to the LLM. The threads never mix — the LLM sees only the conversation with the current suspect, plus the dynamic system context.

```javascript
function buildSuspectMessages(session, suspectId) {
  const suspectState = session.suspectStates[suspectId];
  const suspect = getCaseDefinition(session.caseId).suspects.find(s => s.id === suspectId);

  // Build dynamic system prompt
  const systemPrompt = assembleLayers(suspect, suspectState, session);

  // Return message array for LLM
  return [
    { role: "system", content: systemPrompt },
    ...suspectState.conversationHistory
  ];
}
```

### 11c. Response Processing

After receiving the LLM response, the server:

1. Saves the response to the suspect's conversation history
2. Scans for keywords indicating a confession or partial admission
3. Checks for self-contradictions (comparing against previous statements)
4. Updates topic mention counts
5. Extracts any timeline claims for the case board

---

## 12. Case Design Guidelines

### 12a. Case Structure Template

Every case should follow this structure:

**Suspects: 3 (1 guilty, 2 innocent)**

- **Guilty suspect**: Has a clear motive, clear opportunity, and a prepared alibi with 3-4 exploitable holes
- **Innocent suspect A**: Has a strong-seeming motive (red herring) and a suspicious alibi, but is hiding a personal secret
- **Innocent suspect B**: Has opportunity but weak motive, and possesses key information that helps solve the case if the player asks the right questions

**Evidence: 8-12 pieces**

- 3-4 available immediately (initial forensics, first responder observations)
- 2-3 unlock within first 10 minutes (lab results, digital forensics)
- 2-3 unlock later (witness comes forward, deeper analysis)
- 1-2 unlock only through milestones (talking to specific suspects, presenting specific evidence)

**Contradictions: 4-6 per case**

- 2-3 are the guilty suspect's lies vs. evidence
- 1-2 are the guilty suspect's self-contradictions (they say different things at different times)
- 1 is a cross-suspect contradiction (guilty suspect says X, innocent suspect says not-X)

### 12b. Difficulty Scaling

| Parameter | Easy | Medium | Hard |
|-----------|------|--------|------|
| Suspects | 2 (1 guilty, 1 innocent) | 3 (1 guilty, 2 innocent) | 3 (1 guilty, 2 innocent) |
| Evidence pieces | 6-8 | 8-10 | 10-12 |
| Alibi complexity | Simple lies, obvious tells | Layered lies, subtle tells | Elaborate cover story, very subtle tells |
| Innocent suspect secrets | Mildly suspicious | Genuinely suspicious | Extremely suspicious (designed to mislead) |
| Confession threshold | Pressure 75, 3 evidence, 1 contradiction | Pressure 85, 4 evidence, 2 contradictions | Pressure 90, 5 evidence, 3 contradictions |
| False confession risk | No | Low (one suspect) | High (one suspect very likely to false confess) |
| Lawyer timer | None | 25 minutes | 15 minutes |
| Key witness info | Volunteered freely | Must ask the right question | Must ask the right question AND present the right evidence first |
| Red herrings | 0-1 | 1-2 | 2-3 |

### 12c. Red Herring Design

A red herring is a piece of evidence or testimony that appears incriminating toward an innocent suspect but is explained by their secret or by an innocent coincidence.

**Rules for red herrings:**
- Must be plausible enough that a player reasonably investigates it
- Must be resolvable — there exists a way to discover it is a dead end
- Must NOT require the player to ignore it to solve the case. A good detective investigates the red herring, realizes it leads nowhere, and moves on.
- Should waste time but not make the case unsolvable

---

## 13. API Design (Updated)

### 13a. Endpoints

```
POST   /api/start-case          Start a new case session
GET    /api/case-status          Get current session state
GET    /api/suspects             List suspects for active case
POST   /api/enter-room           Switch to a suspect's interrogation room
POST   /api/ask                  Send a message to the current suspect (SSE stream)
POST   /api/leave-room           Leave interrogation, go to case board
GET    /api/case-board            Get full case board data
POST   /api/case-board/note      Add/edit player notes
POST   /api/case-board/connection  Add a connection to the board
POST   /api/accuse               Make the final accusation
GET    /api/cases                 List available cases
```

### 13b. Key Request/Response Formats

**POST /api/start-case**

Request:
```json
{
  "caseId": "partners-share-v2"
}
```

Response:
```json
{
  "sessionId": "sess_abc123",
  "caseId": "partners-share-v2",
  "title": "The Partner's Share",
  "difficulty": "Easy",
  "victim": {
    "name": "Derek Hollis",
    "age": 44,
    "occupation": "Nightclub co-owner",
    "background": "Self-made businessman, known for generosity but had a temper...",
    "causeOfDeath": "Blunt force trauma to the back of the head",
    "timeOfDeath": "Between 11:00 PM and midnight, Friday March 6",
    "location": "Back office of Velvet Lounge nightclub",
    "crimeSceneDescription": "The victim was found face-down behind his desk..."
  },
  "suspects": [
    {
      "id": "suspect-marcus",
      "name": "Marcus Webb",
      "age": 41,
      "occupation": "Nightclub co-owner",
      "relationshipToVictim": "Business partner and longtime friend",
      "personality": "Charismatic, street-smart, quick-witted...",
      "statedAlibi": "Says he left the club around 10:30 PM and went home."
    },
    {
      "id": "suspect-jenny",
      "name": "Jenny Hollis",
      "age": 39,
      "occupation": "Interior designer",
      "relationshipToVictim": "Estranged wife, currently in divorce proceedings",
      "personality": "Controlled, articulate, emotionally guarded...",
      "statedAlibi": "Says she was at a friend's house all evening."
    }
  ],
  "evidence": [
    {
      "id": "e1",
      "type": "physical",
      "description": "Bloody trophy (company award) found in office dumpster...",
      "detailedDescription": "A heavy brass trophy engraved with 'Velvet Lounge — 5 Years'..."
    }
  ],
  "briefing": "You've been called to Velvet Lounge nightclub at 2 AM..."
}
```

**POST /api/ask**

Request:
```json
{
  "sessionId": "sess_abc123",
  "suspectId": "suspect-marcus",
  "message": "Where were you between 11 PM and midnight last Friday?",
  "action": "ask"
}
```

or:

```json
{
  "sessionId": "sess_abc123",
  "suspectId": "suspect-marcus",
  "message": "Care to explain this?",
  "action": "present_evidence",
  "evidenceId": "e4"
}
```

or:

```json
{
  "sessionId": "sess_abc123",
  "suspectId": "suspect-marcus",
  "message": "Your wife says you weren't home that night.",
  "action": "use_testimony",
  "quotedSuspectId": "suspect-jenny"
}
```

Response (SSE stream):
```
data: {"type":"meta","pressure":47,"pressureDelta":15,"suspectId":"suspect-marcus","newEvidence":[]}

data: {"type":"token","content":"I"}
data: {"type":"token","content":" already"}
data: {"type":"token","content":" told"}
data: {"type":"token","content":" you"}
...

data: {"type":"done","pressure":47,"messageCount":12,"contradictionDetected":false,"topicStaleness":{"alibi":3}}
data: [DONE]
```

**POST /api/accuse**

Request:
```json
{
  "sessionId": "sess_abc123",
  "accusedSuspectId": "suspect-marcus",
  "motive": "Marcus owed Derek $50,000 and was embezzling from the club. Derek found out and threatened to dissolve the partnership.",
  "method": "Marcus struck Derek from behind with the company award trophy in the back office.",
  "selectedEvidence": ["e1", "e2", "e3", "e5", "e7"],
  "selectedContradictions": ["c1", "c3"],
  "freeformSummary": "Marcus went to the club that night to negotiate but Derek refused to back down. In a rage, Marcus grabbed the trophy..."
}
```

Response:
```json
{
  "grade": "A",
  "gradeTitle": "Case Closed: Exemplary",
  "score": {
    "total": 82,
    "killerCorrect": 50,
    "motiveScore": 13,
    "methodScore": 9,
    "evidenceScore": 12,
    "confessionBonus": 0
  },
  "gradeDescription": "Excellent detective work. Correct killer, strong case...",
  "groundTruth": { ... },
  "missedOpportunities": [ ... ],
  "suspectDebriefs": { ... },
  "stats": { ... }
}
```

---

## 14. Migration Path from Current MVP

### What Changes

| Component | Current MVP | New Design |
|-----------|-------------|------------|
| Suspects | 1 per case (player knows who) | 2-3 per case (player must figure it out) |
| Conversation threads | 1 per case | 1 per suspect (independent) |
| Evidence | Unlocks every 10 messages | Time + message + milestone triggers |
| Actions | ask, present, silence, bluff | ask, present, use_testimony, silence, bluff, confront_contradiction |
| Pressure | Global, single suspect | Per-suspect, with decay and floors |
| Case board | None | Full review screen |
| Accusation | Free-text only | Structured: who + why + how + evidence |
| Scoring | Keyword matching only | Structured rubric with category breakdown |
| Anti-stalling | None | Staleness tracking, suspect initiative, variation engine |

### What Stays

- Express server architecture
- LM Studio integration for local LLM inference
- SSE streaming for real-time responses
- In-memory session store (upgrade to persistent storage later)
- Basic pressure mechanic concept (refined, not replaced)
- Case data structure (extended, not replaced)
- The three existing cases (converted to multi-suspect format)

### Migration Steps

1. Extend case data format to support multiple suspects
2. Build per-suspect conversation threading
3. Implement new action types (use_testimony, confront_contradiction)
4. Build pressure decay and floor system
5. Build evidence unlock scheduler
6. Build case board API endpoints
7. Build structured accusation and scoring
8. Convert existing cases to multi-suspect format (add 1-2 innocent suspects each)
9. Update frontend to support room switching, case board, and structured accusation
10. Add anti-stalling system prompt layers

---

## 15. Example Case Conversion: "The Partner's Share"

### Current: 1 Suspect (Marcus Webb — guilty)

### New: 3 Suspects

**Suspect 1: Marcus Webb (GUILTY)**
- Same as current, but alibi holes are subtler
- Does not confess as easily (requires more evidence + contradictions)

**Suspect 2: Jenny Hollis (INNOCENT — hiding an affair)**
- Derek's estranged wife
- Motive: Messy divorce, stands to inherit $500K life insurance
- Alibi: Says she was at a friend's house. TRUE — but the friend is her lover, and she does not want this revealed during the divorce
- Acts evasive about the evening because she does not want to name her alibi witness
- If pressed hard enough, reveals the affair (embarrassing but exonerating — the friend confirms she was there all night)
- Knows useful information: Derek told her two weeks ago that Marcus "had been stealing from the business" — this confirms Marcus's motive if the player asks the right questions

**Suspect 3: Carlos Medina (INNOCENT — hiding financial fraud)**
- Velvet Lounge's accountant
- Motive: Derek discovered irregularities in the books and threatened to fire Carlos
- Alibi: Says he was at home asleep. TRUE — but he was also up late shredding financial documents related to tax fraud he committed for the club (not murder-related)
- Acts nervous because he knows an investigation into Derek's death will expose the club's financial irregularities, which will lead to HIS crimes
- Has been covering for Marcus's embezzlement in the books (unknowingly enabling the motive for murder)
- Knows useful information: Saw Marcus's car still in the parking lot at 11:45 PM when Carlos drove past the club (contradicts Marcus's claim of leaving at 10:30)

**Evidence additions for multi-suspect version:**

```javascript
// New evidence pointing to Jenny (red herring)
{ id: "e9",  type: "financial",  description: "Jenny Hollis is the sole beneficiary of Derek's $500,000 life insurance policy.", relevance: { "suspect-marcus": "none", "suspect-jenny": "tangential", "suspect-carlos": "none" } }
{ id: "e10", type: "witness",    description: "A neighbor reports hearing Jenny and Derek arguing loudly three days before the murder.", relevance: { "suspect-marcus": "none", "suspect-jenny": "moderate", "suspect-carlos": "none" } }

// New evidence pointing to Carlos (red herring)
{ id: "e11", type: "financial",  description: "Carlos Medina's home paper shredder was used extensively on the night of the murder. Fragments show financial documents.", relevance: { "suspect-marcus": "none", "suspect-jenny": "none", "suspect-carlos": "moderate" } }
{ id: "e12", type: "digital",    description: "Carlos's key card was used to access the club's office at 6 PM on the day of the murder, outside his normal hours.", relevance: { "suspect-marcus": "none", "suspect-jenny": "none", "suspect-carlos": "moderate" } }

// New evidence that helps solve the case via cross-referencing
{ id: "e13", type: "witness",    description: "Carlos Medina's neighbor saw Carlos drive past Velvet Lounge at 11:45 PM (Carlos claims he was home in bed by 10).", relevance: { "suspect-marcus": "tangential", "suspect-jenny": "none", "suspect-carlos": "moderate" } }
```

This structure means:
- Jenny LOOKS guilty (motive: insurance money, recent arguments, evasive alibi)
- Carlos LOOKS guilty (suspicious financial activity, lied about being home, irregular office access)
- Marcus seems the least suspicious initially (claims to be Derek's best friend, left early)
- But the evidence trail and cross-referencing ultimately points to Marcus

The player who chases the obvious suspects (Jenny and Carlos) wastes time. The player who cross-references testimony realizes: Jenny confirms Marcus was embezzling. Carlos saw Marcus's car late at night. The real story emerges from the intersection of all three conversations.

---

## 16. Open Questions for Implementation

1. **LLM context window management**: With 3 suspects each having independent conversation histories, context windows will fill up. Consider summarization of older messages beyond a threshold (e.g., keep last 20 messages verbatim, summarize earlier ones).

2. **Contradiction detection accuracy**: The current keyword-matching approach is fragile. Consider using a secondary LLM call to evaluate whether a genuine contradiction exists, or pre-encode contradictions as structured rules.

3. **Bluff plausibility assessment**: Should this be deterministic (rule-based) or LLM-evaluated? LLM evaluation is more natural but adds latency and unpredictability.

4. **False confession detection**: How does the system detect when an innocent suspect is false-confessing vs. genuinely revealing their secret? The system prompt can instruct the LLM to use specific markers, but this needs testing.

5. **Case board automation**: How much of the case board is auto-populated vs. manual? Auto-extracting timeline claims and alibi statements from free-text LLM responses is non-trivial. May need structured output or post-processing.

6. **Multiplayer potential**: The current architecture is single-player. Could two players work the same case in different rooms? (Out of scope for v2, but worth considering in the data model.)

7. **Save/resume**: With longer cases (20-30 minutes), players need the ability to save and resume. The session state model supports this, but persistence (database vs. file) needs deciding.

8. **LLM model requirements**: Multi-suspect cases with rich system prompts need a capable model. Minimum recommended: 8B parameter model with 8K+ context window. Ideal: 70B+ model or API-based model with 32K+ context.
