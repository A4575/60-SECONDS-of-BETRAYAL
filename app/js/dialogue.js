// Narrative briefings, live Comms dialogues, psychological Mindset Cues, and 4 Ending evaluator
// VEX (broker) & MIRA (inside security officer)

import { ENDINGS } from './config.js';

export function getBriefingDialogue(floorIndex) {
  if (floorIndex === 0) {
    return {
      id: 'BRIEF_F1',
      speaker: 'VEX',
      speakerTitle: 'BROKER // BLACK-MARKET FIXER',
      accent: '#F97316',
      header: 'FLOOR 01 BRIEFING — THE TRUST TEST',
      body: 'Chrono, sweet gig: I slipped a 2x Fast-Bypass packet onto Terminal T1. Tap it and Vault Laser L1 drops in half a blink. Just trust my handshake — no time to read the source.',
      mindsetCue: 'MINDSET CUE: VEX rushes your clock and avoids eye contact on "handshake" — classic urgency framing hiding a backdoor.',
      choices: [
        {
          id: 'F1_TRUST_VEX',
          key: '1',
          label: 'Accept VEX Fast-Bypass (2x Hack Speed)',
          sub: 'Risky shortcut — T1 hacks twice as fast, unverified code.',
          tag: 'TRUST',
          tagColor: '#F97316',
          mindset: { trust: 18, paranoia: -10 },
        },
        {
          id: 'F1_AUDIT_VEX',
          key: '2',
          label: 'Audit & Purge VEX Payload Before Drop',
          sub: 'Strip hidden scripts — normal 2.4s hack, zero backdoor.',
          tag: 'ANALYTICAL',
          tagColor: '#38BDF8',
          mindset: { paranoia: 22, deception: 8 },
        },
        {
          id: 'F1_BLUFF_VEX',
          key: '3',
          label: 'Bluff VEX with Spoofed Guard Telemetry',
          sub: '200 IQ counter — feeds false sector ping, luring Guard G1 north.',
          tag: 'MIND-GAME',
          tagColor: '#A855F7',
          mindset: { deception: 26, ruthless: 8 },
        },
      ],
    };
  }

  if (floorIndex === 1) {
    return {
      id: 'BRIEF_F2',
      speaker: 'MIRA',
      speakerTitle: 'INSIDER // ARCHIVE SECURITY OFFICER',
      accent: '#EC4899',
      header: 'FLOOR 02 BRIEFING — THE DOUBLE-CROSS ARCHIVE',
      body: 'Listen closely. I\'ll kill Vault Laser L1 remotely and split the Archive payout 50/50. One rule: DO NOT touch my personal blackmail shard in the South Atrium. Cross me and I lock the floor down.',
      mindsetCue: 'MINDSET CUE: Steady pulse, zero sales pitch — MIRA is trading survival leverage, not bluffing. Violating her boundary guarantees instant retaliation.',
      choices: [
        {
          id: 'F2_HONOR_MIRA',
          key: '1',
          label: 'Honor MIRA\'s 50/50 Pact (Auto-Disables L1)',
          sub: 'Laser L1 starts OFF. Do NOT steal her South Atrium shard.',
          tag: 'ALLIANCE',
          tagColor: '#10B981',
          mindset: { trust: 22, solo: -5 },
        },
        {
          id: 'F2_SOLO',
          key: '2',
          label: 'Decline MIRA — Run 100% Independent',
          sub: 'Keep 100% of the cut. Hack both T1 (Exit) and T2 (Laser L1).',
          tag: 'SOLO',
          tagColor: '#A855F7',
          mindset: { solo: 28, paranoia: 14 },
        },
        {
          id: 'F2_EXTORT_MIRA',
          key: '3',
          label: 'Leverage MIRA\'s Cover for Guard Lag',
          sub: 'Forces her to dampen guard sensors (-25% detection). L1 stays armed.',
          tag: 'RUTHLESS',
          tagColor: '#FF2E63',
          mindset: { ruthless: 24, deception: 14 },
        },
      ],
    };
  }

  // Floor 3 Briefing
  return {
    id: 'BRIEF_F3',
    speaker: 'CHRONO',
    speakerTitle: 'OPERATIVE // APEX BOARDROOM DROP',
    accent: '#00F5FF',
    header: 'FLOOR 03 BRIEFING — THE APEX BOARDROOM',
    body: 'Dual-lock Exit D3 requires both Plate P1 and Terminal T1 (behind Laser L2). Both VEX and MIRA are fighting over the Boardroom Comms booth right beside spawn. Make your opening stance — or pivot live at Comms.',
    mindsetCue: 'MINDSET CUE: Two desperate insiders in a Mexican standoff = maximum leverage. Framing VEX breaks the exit lock; backing MIRA blinds G3; Solo leaves zero witnesses.',
    choices: [
      {
        id: 'F3_PREP_FRAME',
        key: '1',
        label: 'Prep Counter-Frame on VEX (Execute at Comms)',
        sub: 'Load VEX\'s spoofed ID. Trigger at Comms to divert G1 & override Exit D3.',
        tag: 'MASTERMIND',
        tagColor: '#38BDF8',
        mindset: { deception: 16, ruthless: 8 },
      },
      {
        id: 'F3_PREP_MIRA',
        key: '2',
        label: 'Open Encrypted Link to MIRA (Execute at Comms)',
        sub: 'Sync visor jammer. Trigger at Comms to stall Guard G3 at the exit.',
        tag: 'SYNDICATE',
        tagColor: '#10B981',
        mindset: { trust: 16 },
      },
      {
        id: 'F3_PREP_SOLO',
        key: '3',
        label: 'Run Dark — Zero Brokers, 100% Solo',
        sub: 'Pure synchronized clones against all 3 guards for maximum Phantom bonus.',
        tag: 'PHANTOM',
        tagColor: '#A855F7',
        mindset: { solo: 22, paranoia: 14 },
      },
    ],
  };
}

export function getMidHeistCommsDialogue(floorIndex, runFlags) {
  if (floorIndex === 0) {
    const betrayed = Boolean(runFlags.vexBetrayed);
    return {
      id: 'COMMS_F1_VEX',
      speaker: 'VEX',
      speakerTitle: betrayed ? 'BROKER // SIGNAL TRACED' : 'BROKER // LIVE COMMS',
      accent: '#F97316',
      header: betrayed ? 'VEX BACKDOOR DETECTED!' : 'COMMS BOOTH — VEX CHANNEL',
      body: betrayed
        ? 'Whoa, relax Chrono! That alarm was just a "telemetry sync" — okay fine, I sold your signature to clear my own exit. Cut me in and I\'ll unlock L1, or keep sweating.'
        : 'Still breathing? Good. Need me to rattle Guard G1\'s pager or scrub my bypass signature before you touch Terminal T1?',
      mindsetCue: betrayed
        ? 'MINDSET CUE: Rapid pitch shift and nervous deflection — he\'s bluffing about holding the keys. You can purge his backdoor yourself right here.'
        : 'MINDSET CUE: VEX never gives favors free. Purging his daemon now neutralizes the T1 trap cleanly.',
      choices: [
        {
          id: 'F1_COMMS_PURGE',
          key: '1',
          label: 'Purge VEX Backdoor from Terminal T1',
          sub: 'Permanently cleans T1 so hacking disables L1 cleanly with zero alarm.',
          tag: 'COUNTER-TRAP',
          tagColor: '#38BDF8',
          mindset: { paranoia: 15, deception: 10 },
        },
        {
          id: 'F1_COMMS_SPOOF_G1',
          key: '2',
          label: 'Ping G1\'s Radio Using VEX\'s Spoofer',
          sub: 'Diverts Guard G1 to the North maintenance corridor immediately.',
          tag: '200 IQ',
          tagColor: '#A855F7',
          mindset: { deception: 18 },
        },
        {
          id: 'F1_COMMS_CLOSE',
          key: '3',
          label: 'Cut Line & Return to Heist',
          sub: 'Keep moving — clock is ticking.',
          tag: 'CLOSE',
          tagColor: '#94A3B8',
          mindset: {},
        },
      ],
    };
  }

  if (floorIndex === 1) {
    const retaliated = Boolean(runFlags.miraRetaliated);
    return {
      id: 'COMMS_F2_MIRA',
      speaker: 'MIRA',
      speakerTitle: retaliated ? 'INSIDER // HOSTILE LOCKDOWN' : 'INSIDER // ENCRYPTED LINE',
      accent: retaliated ? '#FF2E63' : '#EC4899',
      header: retaliated ? 'MIRA RETALIATION PROTOCOL' : 'COMMS BOOTH — MIRA CHANNEL',
      body: retaliated
        ? 'You stole my insurance shard. You think I wouldn\'t re-arm Laser L1 and flood the Atrium with wardens? Good luck walking out alive.'
        : runFlags.miraDeal === 'honor'
          ? 'Laser L1 is down as promised. Leave my South Atrium shard alone, hack T1 for Exit D2, and we both walk away clean.'
          : 'You skipped my deal, so L1 stays hot. Last chance: take my 50/50 pact now and I\'ll drop L1 remotely — just keep hands off my South Atrium shard.',
      mindsetCue: retaliated
        ? 'MINDSET CUE: Pure cold fury — negotiation is dead. Hack T2 manually or jam her feed to survive.'
        : 'MINDSET CUE: Eyes locked on the exit feed — she genuinely wants a clean extraction with zero casualties.',
      choices: retaliated
        ? [
            {
              id: 'F2_COMMS_SCRAMBLE',
              key: '1',
              label: 'Burn MIRA\'s Uplink (Reset Guard Alert)',
              sub: 'Forces G1/G2 back to patrol so you can reach Terminal T2.',
              tag: 'RUTHLESS',
              tagColor: '#FF2E63',
              mindset: { ruthless: 18, deception: 10 },
            },
            {
              id: 'F2_COMMS_CLOSE',
              key: '2',
              label: 'Cut Line & Hack T2 Manually',
              sub: 'Outrun her lockdown on your own terms.',
              tag: 'CLOSE',
              tagColor: '#94A3B8',
              mindset: { solo: 10 },
            },
          ]
        : [
            {
              id: 'F2_COMMS_ACCEPT_DEAL',
              key: '1',
              label: runFlags.miraDeal === 'honor' ? 'Reaffirm 50/50 Pact (Confirm L1 Off)' : 'Take MIRA\'s 50/50 Pact (Drop L1 Now)',
              sub: 'Disables Vault Laser L1 immediately. Don\'t touch her South Atrium shard.',
              tag: 'HONOR',
              tagColor: '#10B981',
              mindset: { trust: 14 },
            },
            {
              id: 'F2_COMMS_CLOSE',
              key: '2',
              label: 'Stay Dark & Close Channel',
              sub: 'No strings attached.',
              tag: 'SOLO',
              tagColor: '#A855F7',
              mindset: { solo: 8 },
            },
          ],
    };
  }

  // Floor 3 Comms Standoff
  return {
    id: 'COMMS_F3_STANDOFF',
    speaker: 'VEX',
    speakerTitle: 'APEX STANDOFF // VEX vs MIRA',
    accent: '#00F5FF',
    header: 'BOARDROOM COMMS STANDOFF',
    body: 'VEX: "Pin the breach on MIRA and take the penthouse!" — MIRA: "Don\'t listen to him, Chrono! Back me and I\'ll freeze Guard G3 at the helipad!" Both feeds are live in your console. Who gets burned?',
    mindsetCue: 'MINDSET CUE: VEX\'s spoof key is still signed to Exit D3\'s override relay. Framing him diverts G1 AND blows D3 wide open. Backing MIRA stalls G3. Cutting both seals the Phantom path.',
    choices: [
      {
        id: 'F3_FRAME_VEX',
        key: '1',
        label: 'FRAME VEX (Diverts G1 + Overrides Exit D3)',
        sub: '200 IQ counter-betrayal: lures G1 to far corner & unlocks Exit D3 immediately!',
        tag: 'COUNTER-TRAP',
        tagColor: '#38BDF8',
        mindset: { deception: 34, ruthless: 16 },
      },
      {
        id: 'F3_ALLY_MIRA',
        key: '2',
        label: 'ALLY WITH MIRA (Stalls Guard G3)',
        sub: 'MIRA jams G3\'s optical visor permanently, clearing the East approach.',
        tag: 'SYNDICATE',
        tagColor: '#10B981',
        mindset: { trust: 30, paranoia: -6 },
      },
      {
        id: 'F3_GO_SOLO',
        key: '3',
        label: 'CUT BOTH — 100% SOLO OPERATOR',
        sub: 'No overrides, no allies, +1500 Phantom Bonus on extraction.',
        tag: '100% SOLO',
        tagColor: '#A855F7',
        mindset: { solo: 40, paranoia: 22 },
      },
    ],
  };
}

// Determines which of the 4 endings the player earned based on run choices & mindset profile
export function evaluateEnding(mindset, runFlags) {
  if (runFlags.miraRetaliated || (mindset.ruthless >= 28 && mindset.ruthless >= mindset.deception && mindset.ruthless >= mindset.solo)) {
    return ENDINGS.RUTHLESS_OPERATOR;
  }
  if (runFlags.standoffChoice === 'SOLO' || (mindset.solo >= 30 && mindset.solo >= mindset.deception && mindset.solo >= mindset.trust)) {
    return ENDINGS.PHANTOM_ARCHITECT;
  }
  if (
    runFlags.standoffChoice === 'FRAME_VEX' ||
    runFlags.vexBluffed ||
    runFlags.vexAudited ||
    (mindset.deception + mindset.paranoia >= mindset.trust + 10)
  ) {
    return ENDINGS.COLD_MASTERMIND;
  }
  if (runFlags.standoffChoice === 'ALLY_MIRA' || (runFlags.miraDeal === 'honor' && !runFlags.miraRetaliated) || mindset.trust >= 18) {
    return ENDINGS.GHOST_SYNDICATE;
  }
  return ENDINGS.COLD_MASTERMIND;
}

export function buildMindsetBars(mindset) {
  const clampPct = (v) => Math.max(8, Math.min(100, Math.round(v)));
  return [
    {
      label: 'TRUST / ALLIANCE',
      pct: clampPct(38 + (mindset.trust || 0) * 1.4 - (mindset.paranoia || 0) * 0.4),
      color: '#10B981',
    },
    {
      label: 'COUNTER-DECEPTION',
      pct: clampPct(25 + (mindset.deception || 0) * 1.6 + (mindset.paranoia || 0) * 0.7),
      color: '#38BDF8',
    },
    {
      label: 'PHANTOM AUTONOMY',
      pct: clampPct(28 + (mindset.solo || 0) * 1.6 + (mindset.paranoia || 0) * 0.5),
      color: '#A855F7',
    },
    {
      label: 'RUTHLESS EDGE',
      pct: clampPct(18 + (mindset.ruthless || 0) * 1.9),
      color: '#FF2E63',
    },
  ];
}
