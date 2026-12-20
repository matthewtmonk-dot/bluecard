/* scenarios.js — shared radio vocabulary + the scenario registry.
   Everything the dropdowns offer comes from here, so scenario files and the
   Order Model always speak the same language. Edit freely. */
(function (BC) {

  /* ── Board vocabulary ───────────────────────────────────────────────
     Source: Engine Company / Battalion Chief Incident Command Boards.
     If your boards word something differently, change it HERE — the whole
     app reads these lists.                                              */

  BC.VOCAB = {
    size:        ['small', 'medium', 'large', 'mega'],
    height:      ['1 story', '2 story', '3 story', '4 story', '5 story'],
    occupancy:   [
      'single-family residential', 'multi-family residential', 'manufactured home',
      'commercial', 'mercantile', 'industrial', 'educational', 'assembly',
      'institutional', 'storage'
    ],
    problem:     ['nothing showing', 'light smoke', 'working fire', 'defensive fire conditions'],

    /* initial action plan tasks */
    task: [
      'stretch an attack line', 'supply line', 'quick hit', 'defensive operations',
      'primary search', 'secondary search', 'back up line', 'on deck as the RIT',
      'open up the attic', 'vertical ventilation', 'horizontal ventilation',
      'throw ladders', 'conduct a 360', 'give a roof report', 'booster back-up',
      'laddering the Charlie side', 'establish water supply'
    ],

    location: [
      'the Alpha side', 'the Bravo side', 'the Charlie side', 'the Delta side',
      'the Alpha/Bravo corner', 'the Alpha/Delta corner', 'the Bravo/Charlie corner',
      'the Charlie/Delta corner', 'the interior', 'the first floor', 'the second floor',
      'the attic', 'the garage', 'the roof', 'the basement', 'Level One staging'
    ],

    /* the five objective codes from the board */
    objective: [
      { code: 'F/C', label: 'fire control' },
      { code: 'P/S', label: 'primary search' },
      { code: 'W/S', label: 'water supply' },
      { code: 'L/C', label: 'loss control' },
      { code: 'O/D', label: 'on deck' }
    ],

    strategy:  ['Offensive', 'Defensive', 'Investigating'],
    resource:  ['Cancel additional units', 'Level One staging', 'Upgrade to a second alarm'],
    accountability: ['Alpha', 'Bravo', 'Charlie', 'Delta'],

    /* tactical priorities, in board order */
    benchmarks: [
      { id: 'water',     label: 'Water on the fire' },
      { id: 'allclear',  label: 'Primary all clear' },
      { id: 'knockdown', label: 'Fire knocked down' },
      { id: 'control',   label: 'Fire control' },
      { id: 'secondary', label: 'Secondary all clear' },
      { id: 'loss',      label: 'Loss stopped' }
    ]
  };

  /* How each task reads in a sentence.
     ger  — "Engine 14 is <ger> …"      (the initial radio report)
     prep — "<Task> <prep> the Alpha side"  (an order)                 */
  BC.TASK_FORM = {
    'stretch an attack line':   { ger: 'stretching an attack line',      prep: 'to' },
    'supply line':              { ger: 'establishing a supply line',     prep: 'from' },
    'quick hit':                { ger: 'making a quick hit',             prep: 'on' },
    'defensive operations':     { ger: 'going defensive',                prep: 'on' },
    'primary search':           { ger: 'conducting a primary search',    prep: 'of' },
    'secondary search':         { ger: 'conducting a secondary search',  prep: 'of' },
    'back up line':             { ger: 'stretching a back-up line',      prep: 'to' },
    'on deck as the RIT':       { ger: 'going on deck as the RIT',       prep: 'on' },
    'open up the attic':        { ger: 'opening up the attic',           prep: 'over' },
    'vertical ventilation':     { ger: 'performing vertical ventilation', prep: 'over' },
    'horizontal ventilation':   { ger: 'performing horizontal ventilation', prep: 'on' },
    'throw ladders':            { ger: 'throwing ladders',               prep: 'to' },
    'conduct a 360':            { ger: 'conducting a 360',               prep: 'of' },
    'give a roof report':       { ger: 'getting a roof report',          prep: 'from' },
    'booster back-up':          { ger: 'providing booster back-up',      prep: 'on' },
    'laddering the Charlie side': { ger: 'laddering the Charlie side',   prep: 'from' },
    'establish water supply':   { ger: 'establishing water supply',      prep: 'from' },
    'set up rehab':             { ger: 'setting up rehab',               prep: 'on' },
    'patient care':             { ger: 'taking patient care',            prep: 'on' }
  };
  BC.taskGer  = function (t) { return (BC.TASK_FORM[t] || {}).ger || t; };
  BC.taskPrep = function (t) { return (BC.TASK_FORM[t] || {}).prep || 'on'; };

  /* Resource determination, said the way the board says it. */
  BC.RESOURCE_PHRASE = {
    'Cancel additional units':   'Cancel all additional units.',
    'Level One staging':         'All units continue in, Level One staging.',
    'Upgrade to a second alarm': 'Upgrade this to a second alarm.'
  };

  BC.objLabel = function (code) {
    var o = BC.VOCAB.objective.filter(function (x) { return x.code === code; })[0];
    /* the medic unit's two jobs are not board objectives, so they are kept
       out of the board's own list */
    return o ? o.label : ({ 'RH': 'rehab', 'PC': 'patient care', 'RR': 'roof report' })[code] || code;
  };

  /* ── The 19-line scoring sheet ──────────────────────────────────────
     From the command boards. `auto` lines the app can judge on its own;
     the rest the proctor ticks by ear. Keep the wording as your board
     has it — this is the part that gets argued about in a debrief.      */
  BC.RUBRIC = [
    { stage: 'Initial radio report', id: 'irr.onscene',  text: 'Unit on scene, size, height, occupancy', auto: true },
    { stage: 'Initial radio report', id: 'irr.problem',  text: 'Problem AND the location of the problem', auto: true },
    { stage: 'Initial radio report', id: 'irr.plan',     text: 'Plan: task, location, objective', auto: true },
    { stage: 'Initial radio report', id: 'irr.crew',     text: 'Plan fits the crew size and Two-In Two-Out', auto: true },
    { stage: 'Initial radio report', id: 'irr.strategy', text: 'Strategy stated as its own beat', auto: true },
    { stage: 'Initial radio report', id: 'irr.resource', text: 'Resource determination made', auto: true },
    { stage: 'Initial radio report', id: 'irr.command',  text: 'Command assumed AND named off the street', auto: true },

    { stage: 'Follow-up report', id: 'fu.360',      text: '360 result, basement, safety concerns', auto: true },
    { stage: 'Follow-up report', id: 'fu.account',  text: 'Strategy confirmed, accountability LOCATION (a letter)', auto: true },

    { stage: 'Assignments', id: 'as.order',   text: 'Order Model used, with task, location, objective', auto: true },
    { stage: 'Assignments', id: 'as.repeat',  text: 'Repeat-back heard, and a wrong repeat-back corrected', auto: true },

    { stage: 'Reports', id: 'rp.can',       text: 'CAN given as conditions, actions, needs', auto: false },
    { stage: 'Reports', id: 'rp.priority',  text: 'Priority traffic labelled and acknowledged', auto: true },
    { stage: 'Reports', id: 'rp.bench',     text: 'Benchmarks announced as they are reached', auto: true },

    { stage: 'Command transfer', id: 'ct.rundown',  text: 'Rundown checked and corrected before "affirmative"', auto: true },
    { stage: 'Command transfer', id: 'ct.can',      text: 'Command CAN given, transfer heard on the channel', auto: true },

    { stage: 'Mayday', id: 'md.format',  text: 'Who, what, where, needs', auto: true },
    { stage: 'Mayday', id: 'md.command', text: 'Command acknowledges, controls traffic, assigns help, takes PAR', auto: true },

    { stage: 'Discipline', id: 'dc.sides', text: 'Sides named Alpha to Delta, calm pace, no clipped words', auto: false }
  ];

  /* ── registry ─────────────────────────────────────────────────────── */
  BC.SCENARIOS = [];
  BC.scenario = function (def) {
    /* Fill each unit's name, type and staffing from scenarios/apparatus.js the
       moment the scenario loads, so the lobby seat list and the roster read
       the same roster the engine will. */
    if (BC.applyApparatus && def.units) def.units.forEach(BC.applyApparatus);
    def.dispatchRaw = def.dispatch;      // kept so a map-built response can rename units
    if (BC.fillUnits && def.dispatch) def.dispatch = BC.fillUnits(def.dispatch);
    BC.SCENARIOS.push(def);
    return def;
  };
  BC.getScenario = function (id) {
    return BC.SCENARIOS.filter(function (s) { return s.id === id; })[0] || BC.SCENARIOS[0];
  };

})(window.BC);
