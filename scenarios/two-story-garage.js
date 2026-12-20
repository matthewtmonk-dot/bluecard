/* Two-story single family, attached garage fully involved, auto-exposing
   to the second floor. Plain JS so it loads from file:// with no server.

   TO EDIT: change any string below and reload. To add a photo for a side,
   drop it in img/ and set `img` on that side. Sides with no photo draw a
   schematic with the written description, which still works fine.        */

BC.scenario({
  id: 'two-story-garage',
  title: 'Two-story SFR — garage fully involved',
  address: '4218 Palm Grove Lane',
  commandNameHint: 'Palm Grove',          // "…will be Palm Grove Command"
  difficulty: 'Standard',
  blurb: 'Garage fully involved on the Delta side with auto-exposure to the second ' +
         'floor. One occupant reported. Bravo side is fenced. Your 360 will not complete.',

  dispatch:
    '{E14}, {E91}, {L11}, {B10}, {M151}, {E92} — respond to a ' +
    'structure fire, 4218 Palm Grove Lane, cross of Palmetto. Caller advises heavy fire ' +
    'in the garage and reports one occupant may still be inside. Time out 14:31.',

  /* What is actually true. The app scores against this. */
  truth: {
    height: '2 story',
    occupancy: 'single-family residential',
    problem: 'working fire',
    problemLocation: 'the Delta side',        // attached garage, Delta side
    strategy: 'Offensive',
    resource: 'Level One staging',
    basement: false,
    basementNote: 'Slab on grade. No below-grade openings.',
    reportedOccupant: true,
    obstructedSide: 'B',
    obstructionNote: 'Six-foot privacy fence with a padlocked gate on the Bravo side.',
    safetyConcern: 'Fire is auto-exposing into the second floor and running the common attic.',
    /* Size thresholds (small/medium/large/mega) come from the Blue Card course
       document and are NOT reproduced here, so the app records the size the
       officer states and does not mark it right or wrong. See README. */
    sizeUnscored: true
  },

  /* ── Pictures ─────────────────────────────────────────────────────
     Every picture of this house is a generated photograph of the same
     building. stageBy 'spread' picks the Alpha picture from how far the fire
     has got, not just how hot the worst room is: the garage alone is s2,
     fire in a second compartment is s3, the building going is s4, and once it
     has burned a knocked-down fire shows the wet, charred s0.
     approach: the four ride-in pictures, <base>0 to <base>3. */
  stageBy: 'spread',
  approach: { base: 'img/two-story-ap' },

  /* ── What you can see, from where ──────────────────────────────── */
  views: {
    A: {
      name: 'Alpha', label: 'Alpha / front',
      img: 'img/two-story-alpha-s2.jpg', imgSm: 'img/two-story-alpha-s2-sm.jpg',
      stages: 'img/two-story-alpha',
      desc: 'Two-story single-family, stucco over frame, asphalt shingle. Attached ' +
            'two-car garage on the Delta end is fully involved, fire venting out the ' +
            'garage opening and lapping up the Delta corner. Fire is into the eave and ' +
            'showing at the second-floor windows over the garage. Front door is closed. ' +
            'Driveway is clear. No occupants visible.',
      /* where fire and smoke are painted on this photo, 0–1 of the frame */
      fx: [
        { x: 0.71, y: 0.57, r: 0.11 },                          // garage opening
        { x: 0.70, y: 0.30, r: 0.05 },                          // window over the garage
        { x: 0.72, y: 0.41, r: 0.06 },                          // eave over the garage
        { x: 0.82, y: 0.13, r: 0.12, kind: 'smoke', drift: 14 } // column
      ],
      reveals: ['problem', 'problemLocation', 'height', 'occupancy']
    },
    B: {
      name: 'Bravo', label: 'Bravo / left',
      img: 'img/two-story-bravo-s2.jpg', imgSm: 'img/two-story-bravo-s2-sm.jpg', baked: true,
      photoStages: [1, 2, 3, 4],
      fx: [{ x: 0.37, y: 0.20, r: 0.12, kind: 'smoke', drift: 10 }],
      desc: 'You get about fifteen feet down the Bravo side and stop at a six-foot ' +
            'privacy fence with a padlocked gate. You cannot see past it to Charlie. ' +
            'Nothing showing on the Bravo wall from where you are standing. ' +
            'A second-floor window on this side is open about six inches.',
      blocked: true,
      blockedTitle: 'Bravo side obstructed',
      blockedText: 'Padlocked gate. You cannot complete the 360 from this side. ' +
                   'The board has words for this: "360 not complete, Bravo side obstructed."',
      reveals: ['obstruction']
    },
    C: {
      name: 'Charlie', label: 'Charlie / rear',
      /* only the working-fire picture exists so far; at other stages the
         side falls back to words */
      img: 'img/two-story-charlie-s2.jpg', imgSm: 'img/two-story-charlie-s2-sm.jpg', baked: true,
      photoStages: [2, 3, 4],
      fx: [
        { x: 0.31, y: 0.33, r: 0.05 },                          // corner window
        { x: 0.21, y: 0.45, r: 0.05 },                          // Charlie/Delta corner
        { x: 0.22, y: 0.14, r: 0.12, kind: 'smoke', drift: 10 }
      ],
      descOut: 'Fire is knocked down at the Charlie/Delta corner. The corner window is ' +
               'burned out with soot above it. Light smoke and steam from the rear eave.',
      desc: 'Not visible from your position. Reaching Charlie means going around the ' +
            'Delta side past the fire, or having another company report it.',
      needsUnitOnSide: true,
      desc2: 'Fire is venting from the second-floor window at the Charlie/Delta corner ' +
             'and running up the corner to the eave. Heavy black smoke from the rear ' +
             'eave at that end. The rest of the Charlie side is clear: sliding glass ' +
             'door on the first floor is closed, nothing showing at the other windows. ' +
             'Fenced back yard.',
      reveals: ['charlie']
    },
    D: {
      name: 'Delta', label: 'Delta / right',
      img: 'img/two-story-delta-s2.jpg', imgSm: 'img/two-story-delta-s2-sm.jpg', baked: true,
      photoStages: [2, 3, 4],
      fx: [
        { x: 0.07, y: 0.50, r: 0.10 },                          // garage opening
        { x: 0.38, y: 0.30, r: 0.07 },                          // soffit
        { x: 0.64, y: 0.30, r: 0.12, kind: 'smoke', drift: 16 }
      ],
      descOut: 'Fire is knocked down on the Delta side. The garage opening is charred and ' +
               'the soffit is burned away. Steam and light smoke. The gas meter is on this wall.',
      desc: 'The fire side. Garage is fully involved and venting through the overhead ' +
            'door opening. Fire has taken the soffit and is into the attic. Heavy black ' +
            'smoke, low and pushing. The gas meter is on this wall, about ten feet from ' +
            'the garage opening, and is being impinged.',
      hazard: 'Gas meter being impinged on the Delta wall.',
      reveals: ['attic', 'gasmeter']
    }
  },

  /* ── Site plan geometry (viewBox 0 0 400 320) ───────────────────── */
  plan: {
    house:    { x: 120, y: 95, w: 160, h: 110 },
    garage:   { x: 230, y: 95, w: 50,  h: 70, label: 'GAR' },
    driveway: { x: 232, y: 205, w: 46, h: 70 },
    street:   { y: 285 },
    fence:    { x1: 112, y1: 90, x2: 112, y2: 215, label: 'locked gate' },
    hydrant:  { x: 58, y: 272 },
    stagingPts: [{ x: 40, y: 300 }, { x: 95, y: 302 }, { x: 150, y: 303 }, { x: 205, y: 302 }],
    /* where a unit stands for a given location string */
    spots: {
      'the Alpha side':         { x: 200, y: 232 },
      'the Bravo side':         { x: 96,  y: 150 },
      'the Charlie side':       { x: 200, y: 64 },
      'the Delta side':         { x: 304, y: 150 },
      'the Alpha/Bravo corner': { x: 104, y: 220 },
      'the Alpha/Delta corner': { x: 298, y: 220 },
      'the Bravo/Charlie corner': { x: 104, y: 80 },
      'the Charlie/Delta corner': { x: 298, y: 80 },
      'the interior':           { x: 178, y: 150 },
      'the first floor':        { x: 165, y: 165 },
      'the second floor':       { x: 165, y: 125 },
      'the attic':              { x: 200, y: 108 },
      'the garage':             { x: 255, y: 130 },
      'the roof':               { x: 200, y: 92 },
      'the basement':           { x: 178, y: 150 },
      'Level One staging':      { x: 40,  y: 300 }
    }
  },

  /* ── Fire model ──────────────────────────────────────────────────
     level 0 clear · 1 light smoke · 2 smoke under pressure · 3 working
     fire · 4 fully involved · 5 lost.
     growSec: seconds at this level before it climbs, with no water on it. */
  compartments: [
    { id: 'garage', label: 'Attached garage, Delta side', level: 4, growSec: 999,
      spreadTo: ['floor2', 'attic'], spreadAt: 4, spreadDelay: 75 },
    { id: 'floor2', label: 'Second floor, Delta end', level: 0, growSec: 70,
      spreadTo: ['attic', 'interior'], spreadAt: 3, spreadDelay: 90 },
    { id: 'attic',  label: 'Common attic', level: 0, growSec: 85,
      spreadTo: ['interior'], spreadAt: 4, spreadDelay: 110,
      collapseAt: 5, collapseNote: 'Roof over the Delta half is failing.' },
    { id: 'interior', label: 'First floor interior', level: 0, growSec: 95, spreadTo: [] }
  ],

  /* ── Victims ─────────────────────────────────────────────────────
     exposureSec: how long they survive once their compartment is burning. */
  /* each floor is searched on its own; a crew that finds someone comes out with them */
  searchAreas: [
    { id: 'floor2', label: 'the second floor', sec: 150 },
    { id: 'floor1', label: 'the first floor',  sec: 150 }
  ],

  victims: [
    { id: 'v1', label: 'Adult occupant', compartment: 'floor2',
      where: 'the second floor', side: 'B', area: 'floor2',
      known: true,          // dispatch told you — belongs in the IRR as priority traffic
      exposureSec: 420, findSec: 70,
      note: 'Reported by the caller. Second floor, Bravo side bedroom.' },
    { id: 'v2', label: 'Second occupant (unreported)', compartment: 'interior',
      where: 'the first floor', side: 'C', area: 'floor1',
      known: false,         // nobody knows until a crew finds them
      exposureSec: 600, findSec: 95,
      note: 'Not reported by dispatch. Found only if somebody searches the first floor.' }
  ],

  /* ── Responding units ────────────────────────────────────────────
     seat:true  → a human can take it (or the computer runs it in solo mode)
     script     → timed or triggered lines this unit transmits               */
  units: [
    {
      id: 'E14', arriveSec: 0, role: 'First due', seat: true, isCommand: true,
      note: 'You are the first-arriving officer. You own the initial radio report, ' +
            'the 360 and follow-up, the assignments, and the transfer.'
    },
    {
      id: 'E91', arriveSec: 115, role: 'Second due', seat: true,
      script: [
        { on: 'enroute', at: 25, text: '{E91} is responding from quarters.' },
        { on: 'arrive', text: '{E91} is on the scene, Level One staging on Alpha. {E91} is available for assignment.' },
        { on: 'idle', after: 90, once: true,
          text: '{E91} to Command, {E91} is still staged on Alpha and available.',
          hint: 'A unit sitting with no assignment should say so. That is a resource determination failure on Command, not on you.' }
      ]
    },
    {
      id: 'L11', arriveSec: 165, role: 'Third due', seat: true,
      script: [
        { on: 'arrive', text: '{L11} is on the scene, staged on Alpha behind {E91}.' },
        { on: 'assigned', objective: 'P/S', delay: 45,
          text: '{L11} to Command, we are through the front door, making the stairs. Heavy smoke to the floor on the second floor.' }
      ]
    },
    {
      id: 'E92', arriveSec: 230, role: 'Fourth due', seat: false,
      script: [
        { on: 'arrive', text: '{E92} is on the scene, Level One staging on Alpha.' }
      ]
    },
    {
      id: 'B10', arriveSec: 345, role: 'Battalion chief', seat: true, isChief: true,
      note: 'You arrive last and take the transfer of command. The board says YOU drive ' +
            'the transfer: you assume command, you confirm the strategy, you make the ' +
            'resource call. The officer owes you a unit rundown and a CAN report.',
      script: [
        { on: 'enroute', at: 120, text: '{B10} is responding, approximately six minutes out.' },
        { on: 'arrive', text: '{B10} to Command, {B10} is on the scene. Are you ready for a transfer of command?' }
      ]
    },
    {
      id: 'M151', arriveSec: 190, role: 'EMS', seat: false,
      script: [{ on: 'arrive', text: '{M151} on the scene, staging on Alpha.' }]
    }
  ],

  /* ── Proctor injects ─────────────────────────────────────────────── */
  injects: [
    { id: 'i.attic',  label: 'Fire in the attic',
      kind: 'priority', from: 'L11',
      text: 'Priority traffic — {L11} to Command. We have fire in the common attic running toward the Bravo side.',
      effect: { compartment: 'attic', level: 3 } },
    { id: 'i.victim', label: 'Victim located',
      kind: 'priority', from: 'E91',
      text: 'Priority traffic — {E91} to Command. We have one victim located, second floor, Bravo side bedroom. We are removing.',
      effect: { findVictim: 'v1' } },
    { id: 'i.mayday', label: 'MAYDAY — firefighter down',
      kind: 'mayday', from: 'L11',
      text: 'Mayday, Mayday, Mayday. {L11} Firefighter Reyes. I am through the floor at the Delta end of the second floor. I am by myself and I need a ladder to the Delta side window.',
      effect: { mayday: true } },
    { id: 'i.roof',   label: 'Roof going spongy',
      kind: 'priority', from: 'L11',
      text: 'Priority traffic — {L11} to Command. The roof over the Delta half is spongy, we are coming off it.',
      effect: { compartment: 'attic', level: 4 } },
    { id: 'i.water',  label: 'Water supply problem',
      kind: 'unit', from: 'E14',
      text: 'Engine 14 to Command, we have a problem with the supply — the hydrant on Alpha is not producing. We are on tank water.',
      effect: { waterProblem: true } },
    { id: 'i.gas',    label: 'Gas meter burning',
      kind: 'priority', from: 'E92',
      text: 'Priority traffic — {E92} to Command. The gas meter on the Delta wall is burning off. We need the gas company.',
      effect: {} },
    { id: 'i.collapse', label: 'Partial collapse',
      kind: 'priority', from: 'B10',
      text: 'Emergency traffic — we have a partial collapse of the roof over the garage. All units evaluate your position.',
      effect: { compartment: 'attic', level: 5 } },
    { id: 'i.par',    label: 'Request a PAR',
      kind: 'system', from: 'DISPATCH',
      text: 'Central to Command — you are at twenty minutes elapsed. Central is standing by for a PAR.',
      effect: { requestPAR: true } }
  ]
});
