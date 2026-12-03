// Kura's review of the crew (Dec 3, 2026): who earns their tokens, who should be merged.
// Verdicts are a proposal for the owner; nothing is deleted until they say so.

export type Verdict = "keep" | "merge" | "cut";

export const CREW_REVIEW: { name: string; verdict: Verdict; into?: string; shipped: string; why: string }[] = [
  { name: "Hikari", verdict: "keep", shipped: "Hero model, fists, painted gear, armour tiers, grim villagers", why: "Most finished art per token. Watch it: its last two reviewed jobs were sent back." },
  { name: "Yume", verdict: "keep", shipped: "New HUD and icon set, new key layout", why: "Biggest burn after the Commander, mostly from restarts after limits. The work it finished is the clearest visual win." },
  { name: "Sora", verdict: "keep", into: undefined, shipped: "Grim world pass: village light, bridge, landmarks, crypt", why: "Only crew member to finish its whole job this round. Cheap for what it shipped." },
  { name: "Hayate", verdict: "keep", shipped: "Full move set for warrior, mage and scythe fighter", why: "Shipped every clip. Should also take over sound." },
  { name: "Tetsu", verdict: "keep", shipped: "Class system, skills, effects; most approved bug work", why: "Core engineer. Should also take over the engine work." },
  { name: "Kiyomi", verdict: "merge", into: "Kura", shipped: "Research reports, skill clean-up, fact checks", why: "Good value for very few tokens, but checking work and counting cost is one job." },
  { name: "Ren", verdict: "merge", into: "Sora", shipped: "Gold and balance findings in the Council", why: "Useful numbers, nothing shipped on its own. Balance belongs with world design." },
  { name: "Daichi", verdict: "merge", into: "Tetsu", shipped: "Picture sharpness work, unfinished after three tries", why: "The WebGPU move is not a priority now; engine and gameplay code overlap." },
  { name: "Kanon", verdict: "merge", into: "Hayate", shipped: "Sound job, unfinished; one memory", why: "Too little work for a full seat. Sound sits next to hit feel and effects." },
  { name: "Ryuuji", verdict: "cut", shipped: "Ran Council sessions", why: "The Commander already plans and assigns work. Two chiefs doubles the talk, not the output." },
];

export const KURA_NOTES = [
  "The Commander (the main chat) burns more than any crew member: more than 40% of fresh tokens and about three quarters of all tokens. A long chat re-reads its whole history every turn, so start a fresh session for each big job.",
  "Eight helpers at once used up the 5-hour limit in about an hour, three times, and each restart re-read everything. Two at a time finishes sooner overall.",
  "Over 95% of tokens are cheap cache re-reads. The ones that cost are fresh tokens: new input, output and cache writes.",
  "The station's own Claude API has no credit, so crew members cannot work by themselves. Every job so far ran inside Claude Code.",
  "Dec 3: the crew went from 10 to 6. Kura took over Kiyomi's checks and Ryuuji's Station Chief seat; Sora took Ren's balance, Tetsu took Daichi's engine, Hayate took Kanon's sound.",
  "Higgsfield is nearly empty: the scythe fighter needs 14 credits to finish.",
];
