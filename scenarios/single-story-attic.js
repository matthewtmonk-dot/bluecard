/* One-story single family, garage involved, fire through the roof and
   running the common attic. This is the worked example on the boards. */

BC.scenario({
  id: 'single-story-attic',
  title: 'One-story SFR — fire through the roof, common attic',
  address: '1420 Seaside Drive',
  commandNameHint: 'Seaside Drive',
  difficulty: 'Standard',
  blurb: 'Working fire in the attached garage with fire through the roof over it, ' +
         'running the common attic. No occupant reported. The attic is the whole problem.',

  dispatch:
    'Engine 14, Engine 12, Ladder 21, Engine 17, Battalion 10, Rescue 14 — structure fire, ' +
    '1420 Seaside Drive, cross of Halifax. Multiple callers reporting smoke and flames from ' +
    'the roof. No report of anyone trapped. Time out 09:12.',

  truth: {
    height: '1 story', occupancy: 'single-family residential',
    problem: 'working fire', problemLocation: 'the Delta side',
    strategy: 'Offensive', resource: 'Level One staging',
    basement: false, basementNote: 'Slab on grade.',
    reportedOccupant: false,
    obstructedSide: null,
    safetyConcern: 'Fire is in the common attic over the living space.',
    sizeUnscored: true
  },

  views: {
    A: { name: 'Alpha', label: 'Alpha / front',
         img: 'img/single-story-alpha.jpg', imgSm: 'img/single-story-alpha-sm.jpg',
         stages: 'img/single-story-alpha',
         desc: 'Small one-story single-family, stucco over frame, asphalt shingle, attached ' +
               'two-car garage on the Delta end. Working fire in the garage with fire through ' +
               'the roof directly over it. Light smoke pushing from the eaves the full length ' +
               'of the Alpha side — the attic is common. Front door closed, no occupants visible.',
         fx: [
           { x: 0.70, y: 0.52, r: 0.12 },                          // garage opening
           { x: 0.72, y: 0.27, r: 0.10 },                          // through the roof
           { x: 0.66, y: 0.10, r: 0.12, kind: 'smoke', drift: 10 } // column
         ],
         reveals: ['problem', 'problemLocation', 'height', 'occupancy', 'attic'] },
    B: { name: 'Bravo', label: 'Bravo / left', img: null,
         desc: 'Clear walk down the Bravo side. Nothing showing on the wall. Light smoke ' +
               'from the eave line the whole way, which again tells you the attic is common. ' +
               'Two bedroom windows, both closed. Air conditioner at the Bravo/Charlie corner.',
         reveals: [] },
    C: { name: 'Charlie', label: 'Charlie / rear', img: null,
         desc: 'Rear slider standing open with light smoke lazily pushing out of it. ' +
               'Chain-link fence, gate unlatched. Nothing showing from the roof on this end. ' +
               'The fire has not reached the Charlie half of the attic yet.',
         reveals: ['charlie'] },
    D: { name: 'Delta', label: 'Delta / right', img: null,
         desc: 'The fire side. Garage fully involved, fire out through the roof above it ' +
               'and laying over toward Charlie in the wind. Heavy fire in the attic at ' +
               'this end. Power service drop attaches on this wall above the fire.',
         hazard: 'Service drop over the fire on the Delta wall.',
         reveals: ['attic'] }
  },

  plan: {
    house:    { x: 118, y: 120, w: 165, h: 85 },
    garage:   { x: 235, y: 120, w: 48, h: 60, label: 'GAR' },
    driveway: { x: 238, y: 205, w: 42, h: 70 },
    street:   { y: 285 },
    hydrant:  { x: 62, y: 272 },
    stagingPts: [{ x: 40, y: 300 }, { x: 95, y: 302 }, { x: 150, y: 303 }, { x: 205, y: 302 }],
    spots: {
      'the Alpha side': { x: 195, y: 232 }, 'the Bravo side': { x: 95, y: 162 },
      'the Charlie side': { x: 195, y: 90 }, 'the Delta side': { x: 308, y: 162 },
      'the Alpha/Bravo corner': { x: 102, y: 222 }, 'the Alpha/Delta corner': { x: 300, y: 222 },
      'the Bravo/Charlie corner': { x: 102, y: 102 }, 'the Charlie/Delta corner': { x: 300, y: 102 },
      'the interior': { x: 172, y: 162 }, 'the first floor': { x: 172, y: 162 },
      'the second floor': { x: 172, y: 162 }, 'the attic': { x: 200, y: 130 },
      'the garage': { x: 259, y: 148 }, 'the roof': { x: 200, y: 115 },
      'the basement': { x: 172, y: 162 }, 'Level One staging': { x: 40, y: 300 }
    }
  },

  compartments: [
    { id: 'garage', label: 'Attached garage, Delta side', level: 4, growSec: 999,
      spreadTo: ['attic'], spreadAt: 4, spreadDelay: 40 },
    { id: 'attic', label: 'Common attic', level: 2, growSec: 70,
      spreadTo: ['interior'], spreadAt: 4, spreadDelay: 100,
      collapseAt: 5, collapseNote: 'Ceiling is coming down on the Delta half.' },
    { id: 'interior', label: 'Living space', level: 0, growSec: 90, spreadTo: [] }
  ],

  victims: [
    { id: 'v1', label: 'Unreported occupant', compartment: 'interior',
      where: 'the first floor', side: 'C', known: false,
      exposureSec: 520, findSec: 80,
      note: 'Nobody knows about this one. Found only on a primary search.' }
  ],

  units: [
    { id: 'E14', label: 'Engine 14', type: 'engine', staffing: 3, arriveSec: 0,
      role: 'First due', seat: true, isCommand: true,
      note: 'First-arriving officer. The attic is the story here — say it in the follow-up.' },
    { id: 'E12', label: 'Engine 12', type: 'engine', staffing: 3, arriveSec: 100,
      role: 'Second due', seat: true,
      script: [
        { on: 'arrive', text: 'Engine 12 is on the scene, Level One staging on Alpha, available for assignment.' },
        { on: 'idle', after: 90, once: true, text: 'Engine 12 to Command, still staged and available.' }
      ] },
    { id: 'L21', label: 'Ladder 21', type: 'ladder', staffing: 4, arriveSec: 150,
      role: 'Third due', seat: true,
      script: [{ on: 'arrive', text: 'Ladder 21 on the scene, staged on Alpha.' }] },
    { id: 'E17', label: 'Engine 17', type: 'engine', staffing: 3, arriveSec: 215,
      role: 'Fourth due', seat: false,
      script: [{ on: 'arrive', text: 'Engine 17 on the scene, Level One staging.' }] },
    { id: 'B10', label: 'Battalion 10', type: 'chief', staffing: 1, arriveSec: 320,
      role: 'Battalion chief', seat: true, isChief: true,
      note: 'You take the transfer. You own assume / confirm strategy / resource determination.',
      script: [
        { on: 'enroute', at: 110, text: 'Battalion 10 responding, about five minutes out.' },
        { on: 'arrive', text: 'Battalion 10 to Command, on the scene. Are you ready for a transfer of command?' }
      ] },
    { id: 'R14', label: 'Rescue 14', type: 'rescue', staffing: 2, arriveSec: 175,
      role: 'EMS', seat: false,
      script: [{ on: 'arrive', text: 'Rescue 14 on the scene, staging on Alpha.' }] }
  ],

  injects: [
    { id: 'i.attic', label: 'Attic running to Bravo', kind: 'priority', from: 'L21',
      text: 'Priority traffic — Ladder 21 to Command. Fire is running the attic past the halfway point toward Bravo.',
      effect: { compartment: 'attic', level: 4 } },
    { id: 'i.ceiling', label: 'Ceiling comes down', kind: 'priority', from: 'E12',
      text: 'Priority traffic — Engine 12 to Command. We just had the ceiling come down in the hallway. We are backing out to the door.',
      effect: { compartment: 'interior', level: 3 } },
    { id: 'i.victim', label: 'Victim located', kind: 'priority', from: 'L21',
      text: 'Priority traffic — Ladder 21 to Command. We have one victim, first floor, back bedroom on the Charlie side. We are removing.',
      effect: { findVictim: 'v1' } },
    { id: 'i.mayday', label: 'MAYDAY — caught in collapse', kind: 'mayday', from: 'E12',
      text: 'Mayday, Mayday, Mayday. Engine 12, Firefighter Doyle. I am in the hallway off the living room, I am pinned under ceiling material and I need help getting out.',
      effect: { mayday: true } },
    { id: 'i.power', label: 'Service drop down', kind: 'priority', from: 'E17',
      text: 'Priority traffic — Engine 17 to Command. The service drop on the Delta side is down and energized. Keep everybody off the Delta/Charlie corner.',
      effect: {} },
    { id: 'i.par', label: 'Request a PAR', kind: 'system', from: 'DISPATCH',
      text: 'Central to Command — twenty minute mark, standing by for a PAR.',
      effect: { requestPAR: true } }
  ]
});
