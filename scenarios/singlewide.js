/* Single-wide manufactured home, fire venting from an Alpha-side window.
   Short, fast, and unforgiving — good for a first rep or a quick drill.

   Note the board language: "manufactured home", not "trailer". And skirting
   over a crawl space is NOT a basement — answer the board's question "no",
   then describe what is actually under there. */

BC.scenario({
  id: 'singlewide',
  title: 'Single-wide manufactured home — fire from an Alpha window',
  address: '77 Lot 12, Pine Haven Mobile Estates',
  commandNameHint: 'Pine Haven',
  difficulty: 'Short rep',
  blurb: 'Fire venting from one window on the Alpha side. Fast-moving lightweight ' +
         'construction, a neighbouring exposure eight feet away, and a resident ' +
         'outside saying somebody is still in the back bedroom.',

  dispatch:
    'Engine 14, Engine 12, Ladder 21, Battalion 10, Rescue 14 — structure fire, ' +
    'Pine Haven Mobile Estates, Lot 12. Caller is outside, advises her husband may ' +
    'still be in the back bedroom. Time out 22:47.',

  truth: {
    height: '1 story', occupancy: 'manufactured home',
    problem: 'working fire', problemLocation: 'the Alpha side',
    strategy: 'Offensive', resource: 'Level One staging',
    basement: false,
    basementNote: 'No basement. Pier and skirting over a crawl space — that is not a basement.',
    reportedOccupant: true,
    obstructedSide: null,
    safetyConcern: 'Exposure within eight feet on the Delta side, and lightweight ' +
                   'construction with a known collapse history.',
    sizeUnscored: true
  },

  views: {
    A: { name: 'Alpha', label: 'Alpha / front',
         img: 'img/singlewide-alpha.jpg', imgSm: 'img/singlewide-alpha-sm.jpg',
         stages: 'img/singlewide-alpha',
         desc: 'Single-wide manufactured home, metal skirting, pier set. Working fire ' +
               'venting from a window about one third of the way down the Alpha side, ' +
               'with smoke pushing the length of the unit under the roof line. Entry ' +
               'door on Alpha with wooden steps toward the Delta end. The caller met you ' +
               'at the road and is pointing at the Charlie end, shouting.',
         fx: [
           { x: 0.33, y: 0.30, r: 0.09 },                          // window, fully venting
           { x: 0.36, y: 0.12, r: 0.11, kind: 'smoke', drift: 16 } // column
         ],
         reveals: ['problem', 'problemLocation', 'height', 'occupancy'] },
    B: { name: 'Bravo', label: 'Bravo / left', img: null,
         desc: 'Narrow gap, maybe four feet, to the next lot. Nothing showing on the ' +
               'Bravo wall. The hitch end is here. Skirting is intact.',
         reveals: [] },
    C: { name: 'Charlie', label: 'Charlie / rear', img: null,
         desc: 'Back bedroom window on this end, smoke pushing out of it under pressure ' +
               'but no fire showing yet. A window air conditioner blocks most of the ' +
               'opening. This is where the resident is pointing.',
         reveals: ['charlie', 'victimHint'] },
    D: { name: 'Delta', label: 'Delta / right', img: null,
         desc: 'Eight feet to the next manufactured home, which is occupied and has ' +
               'vinyl siding already starting to shine and run from the radiant heat.',
         hazard: 'Exposure eight feet off the Delta side, already being affected.',
         reveals: ['exposure'] }
  },

  plan: {
    house:   { x: 95, y: 130, w: 210, h: 58 },
    exposure:{ x: 95, y: 58, w: 210, h: 48, label: 'EXPOSURE' },
    street:  { y: 285 },
    hydrant: { x: 52, y: 272 },
    stagingPts: [{ x: 40, y: 300 }, { x: 95, y: 302 }, { x: 150, y: 303 }, { x: 205, y: 302 }],
    spots: {
      'the Alpha side': { x: 190, y: 212 }, 'the Bravo side': { x: 72, y: 159 },
      'the Charlie side': { x: 190, y: 118 }, 'the Delta side': { x: 328, y: 159 },
      'the Alpha/Bravo corner': { x: 80, y: 205 }, 'the Alpha/Delta corner': { x: 320, y: 205 },
      'the Bravo/Charlie corner': { x: 80, y: 115 }, 'the Charlie/Delta corner': { x: 320, y: 115 },
      'the interior': { x: 170, y: 159 }, 'the first floor': { x: 170, y: 159 },
      'the second floor': { x: 170, y: 159 }, 'the attic': { x: 200, y: 140 },
      'the garage': { x: 170, y: 159 }, 'the roof': { x: 200, y: 126 },
      'the basement': { x: 170, y: 159 }, 'Level One staging': { x: 40, y: 300 }
    }
  },

  compartments: [
    { id: 'origin', label: 'Room of origin, Alpha side', level: 3, growSec: 55,
      spreadTo: ['hallway'], spreadAt: 3, spreadDelay: 45 },
    { id: 'hallway', label: 'Centre hallway', level: 0, growSec: 50,
      spreadTo: ['bedroom', 'exposure'], spreadAt: 3, spreadDelay: 55,
      collapseAt: 5, collapseNote: 'Lightweight roof assembly is failing.' },
    { id: 'bedroom', label: 'Back bedroom, Charlie end', level: 0, growSec: 60, spreadTo: [] },
    { id: 'exposure', label: 'Exposure, Delta side', level: 0, growSec: 75, spreadTo: [] }
  ],

  victims: [
    { id: 'v1', label: 'Adult male occupant', compartment: 'bedroom',
      where: 'the Charlie end', side: 'C', known: true,
      exposureSec: 300, findSec: 55,
      note: 'The wife told you on arrival. Back bedroom, Charlie end. This belongs in ' +
            'your initial radio report as priority traffic.' }
  ],

  units: [
    { id: 'E14', label: 'Engine 14', type: 'engine', staffing: 3, arriveSec: 0,
      role: 'First due', seat: true, isCommand: true,
      note: 'Three people, a reported occupant and an exposure. Your plan has to be ' +
            'something three people can actually do, and it has to satisfy Two-In Two-Out.' },
    { id: 'E12', label: 'Engine 12', type: 'engine', staffing: 3, arriveSec: 95,
      role: 'Second due', seat: true,
      script: [
        { on: 'arrive', text: 'Engine 12 on the scene, Level One staging, available for assignment.' },
        { on: 'idle', after: 75, once: true, text: 'Engine 12 to Command, still staged and available.' }
      ] },
    { id: 'L21', label: 'Ladder 21', type: 'ladder', staffing: 4, arriveSec: 145,
      role: 'Third due', seat: true,
      script: [{ on: 'arrive', text: 'Ladder 21 on the scene, staged on Alpha.' }] },
    { id: 'B10', label: 'Battalion 10', type: 'chief', staffing: 1, arriveSec: 300,
      role: 'Battalion chief', seat: true, isChief: true,
      note: 'You take the transfer. Verify the positions match the conditions before you accept it.',
      script: [
        { on: 'enroute', at: 100, text: 'Battalion 10 responding, five minutes out.' },
        { on: 'arrive', text: 'Battalion 10 to Command, on the scene. Are you ready for a transfer of command?' }
      ] },
    { id: 'R14', label: 'Rescue 14', type: 'rescue', staffing: 2, arriveSec: 160,
      role: 'EMS', seat: false,
      script: [{ on: 'arrive', text: 'Rescue 14 on the scene, staging on Alpha.' }] }
  ],

  injects: [
    { id: 'i.victim', label: 'Victim located', kind: 'priority', from: 'E12',
      text: 'Priority traffic — Engine 12 to Command. We have the victim, back bedroom Charlie end, we are removing him now.',
      effect: { findVictim: 'v1' } },
    { id: 'i.exposure', label: 'Exposure ignites', kind: 'priority', from: 'L21',
      text: 'Priority traffic — Ladder 21 to Command. The exposure on Delta has ignited at the eave.',
      effect: { compartment: 'exposure', level: 3 } },
    { id: 'i.collapse', label: 'Roof failing', kind: 'priority', from: 'L21',
      text: 'Emergency traffic — the roof assembly is sagging over the centre of the unit.',
      effect: { compartment: 'hallway', level: 5 } },
    { id: 'i.mayday', label: 'MAYDAY — through the floor', kind: 'mayday', from: 'E14',
      text: 'Mayday, Mayday, Mayday. Engine 14, Firefighter Boyd. I am in the hallway and I went through the floor to my waist. I am stuck and I need help.',
      effect: { mayday: true } },
    { id: 'i.par', label: 'Request a PAR', kind: 'system', from: 'DISPATCH',
      text: 'Central to Command — standing by for a PAR.',
      effect: { requestPAR: true } }
  ]
});
