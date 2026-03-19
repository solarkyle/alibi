---
license: apache-2.0
base_model: Qwen/Qwen3.5-4B
tags:
  - interrogation
  - roleplay
  - murder-mystery
  - game-ai
  - fine-tuned
  - gguf
  - llama-cpp
language:
  - en
pipeline_tag: text-generation
---

# Alibi Suspect — Qwen3.5-4B Fine-tuned for Interrogation Roleplay

A fine-tuned version of Qwen3.5-4B trained to play murder suspects in an interrogation game. The model maintains character, lies convincingly, shows stress under pressure, and cracks when confronted with the right evidence.

## What This Model Does

- **Plays a murder suspect** being interrogated by the player
- **Maintains consistent lies** across long conversations
- **Shows physical/emotional cues** in *asterisks* (fidgeting, sweating, voice changes)
- **Reacts to evidence** with denial, deflection, panic, or confession
- **Has distinct personality archetypes** (nervous, smooth, angry, narcissist, etc.)
- **Cracks under pressure** with dramatic confession sequences

## Training

- **Base model:** Qwen3.5-4B (Vision-Language Model used for text-only dialogue)
- **Method:** LoRA fine-tuning via Unsloth on Google Colab (A100 80GB)
- **Dataset:** 1,736 synthetic interrogation conversations covering 18 personality archetypes, 10+ crime types, and 7 confession styles
- **Format:** ChatML
- **Epochs:** 3
- **Final loss:** ~1.27

## Usage with llama.cpp

```bash
llama-server -m alibi-suspect-qwen3.5-4b.Q4_K_M.gguf --chat-template chatml
```

## System Prompt Example

```
You are playing the character of Marcus Webb, a 42-year-old nightclub owner suspected of murder. You are guilty but maintaining your alibi that you were at your club all night. You are charming but get defensive when pressed. Show stress through *asterisk actions*.
```

## Quantizations

| File | Quant | Size | Use Case |
|------|-------|------|----------|
| Q4_K_M | 4-bit | ~2.5 GB | Production / game runtime |
| Q8_0 | 8-bit | ~4.2 GB | Testing / higher quality |

## Limitations

- 4B parameter model — works best with detailed system prompts
- Trained on synthetic data — may occasionally produce generic responses
- Best suited for turn-based interrogation gameplay, not open-ended conversation
- A larger model (7B+) with these same prompts would produce better results

## Dataset

The training dataset is available at [solarkyle/alibi-interrogation-dataset](https://huggingface.co/datasets/solarkyle/alibi-interrogation-dataset)

## License

Apache 2.0 (same as base Qwen3.5 model)
