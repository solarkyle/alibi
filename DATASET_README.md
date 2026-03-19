---
license: apache-2.0
tags:
  - interrogation
  - roleplay
  - murder-mystery
  - synthetic
  - game-ai
  - dialogue
language:
  - en
size_categories:
  - 1K<n<10K
---

# Alibi Interrogation Dataset

1,736 synthetic multi-turn interrogation conversations for fine-tuning LLMs to play murder suspects. Built for the "Alibi" interrogation game concept.

## Format

ShareGPT-style JSONL. Each line is a conversation:

```json
{"conversations": [{"from": "system", "value": "Character card..."}, {"from": "human", "value": "Detective question"}, {"from": "gpt", "value": "Suspect response with *physical cues*"}, ...]}
```

Compatible with Unsloth, Axolotl, and any trainer that accepts ShareGPT format.

## Dataset Stats

- **1,736 conversations** across 70 source files
- **~12 turns average** per conversation (8-16 range)
- **~60% guilty / 40% innocent** suspects
- **8.5 MB** total
- **ChatML** compatible

## Coverage

### Personality Archetypes (18)
Nervous Wreck, Smooth Operator, Angry/Hostile, Grief-Stricken, Corporate Stonewall, Calculating Narcissist, Reluctant Witness, Young/Scared, Ex-Con/Street-Smart, Comedian/Deflector, Burned-Out Professional, Victim Complex, Cold Fish, Zealot/Ideologue, Compartmentalizer, Protector, People Pleaser, Elderly

### Crime Types (10+)
Poisoning, stabbing, blunt force, staged accident, strangulation, gunshot, arson, hit-and-run, negligence, hired killer, mercy killing, domestic violence, drug-related

### Game Mechanics
- Confession sequences (7 types: slow crack, explosive, negotiated, quiet, defiant, misdirection, denial-to-instant)
- Evidence confrontation (physical, digital, forensic, financial, witness testimony)
- Jailbreak resistance (40 conversations of prompt injection defense)
- Silence/bluffing responses
- Lawyer demands and shutdowns
- Multi-suspect cross-referencing
- Repeated question consistency
- Alibi detail probing
- Pressure escalation arcs (full sessions from opening to resolution)
- False confessions (for moral weight / DPO training)

### Special Scenarios
- Self-defense claims
- Love triangle / affair cases
- Witness-to-suspect transitions
- Second interrogation sessions (follow-ups)
- Legally savvy suspects who know interrogation techniques
- Mercy killing / euthanasia
- Cover-up murders
- Accidental death cover-ups
- Hired killer conspiracies
- Rural / small town cases
- High society / wealthy suspects

### Detective Approaches
- Empathetic (kind, patient)
- Aggressive (confrontational)
- Evidence-based (logical, methodical)
- Silence (letting suspects fill the void)
- Tone switching mid-session
- Bluffing about evidence

## How It Was Made

Generated using Claude Opus 4.6 with 75 parallel agents, each producing 20-40 conversations for specific scenarios. Every conversation includes:
- Detailed system prompts with character profiles, alibis, and behavior rules
- Physical/emotional cues in *asterisks*
- Escalating tension and pressure dynamics
- Distinct character voices and speech patterns

## Usage

```python
from datasets import load_dataset
dataset = load_dataset("solarkyle/alibi-interrogation-dataset", split="train")
```

## License

Apache 2.0
