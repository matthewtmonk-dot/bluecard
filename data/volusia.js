/* data/volusia.js — the agency pack: where the fire stations are and what
   runs out of each one.

   STILL A DRAFT. Read the flags.

   ok:true   = the unit name was read from a current county document or named
               by a member of the department.
   ok:false  = taken from a public listing, or the radio name is in doubt.
               The setup screen shows these in amber. Check them against CAD.

   Positions: OpenStreetMap (© OpenStreetMap contributors, ODbL), matched to
   the street addresses on each department's public station list.

   Only the companies that go on a structure-fire response are listed, plus
   the chief. Brush trucks, boats and support units are left out.

   both:true on a station means its engine and its ladder are staffed apart,
   so both go on the response.

   A ladder, quint or tower is type 'ladder'. It counts as the aerial and it
   can also fill an engine's place, which is how the county plan words it
   ("Engine, or closer aerial or squad").

   NOT here, on purpose: Station 17 (airport — ARFF only, not on a structural
   response) and anything else about the airport.

   To use this trainer somewhere else, copy this file, replace the stations,
   and point index.html at your copy. Nothing else is county-specific. */
(function (BC) {

  var PUB = 'Public listing — check against CAD.';
  function U(label, type, ok, note) { return { label: label, type: type, ok: !!ok, note: note || (ok ? '' : PUB) }; }
  function E(n, ok, note) { return U('Engine ' + n, 'engine', ok, note); }
  /* opts: bc (chief's radio name), bcOk, sometimes (not always staffed), approx */
  function S(id, agency, num, name, lat, lon, units, opts) {
    var s = { id: id, agency: agency, num: num, name: name, lat: lat, lon: lon, units: units || [], note: '' };
    for (var k in (opts || {})) s[k] = opts[k];
    return s;
  }

  var VC = 'Volusia County Fire Rescue', OB = 'Ormond Beach Fire', DB = 'Daytona Beach Fire',
      PO = 'Port Orange Fire', NS = 'New Smyrna Beach Fire', ED = 'Edgewater Fire',
      DL = 'DeLand Fire', DT = 'Deltona Fire', OC = 'Orange City Fire', SD = 'South Daytona Fire';
  var B10 = { bc: 'Battalion 10', bcOk: true }, B20 = { bc: 'Battalion 20', bcOk: true },
      B30 = { bc: 'Battalion 30', bcOk: true }, B40 = { bc: 'Battalion 40', bcOk: true };
  var B90 = { bc: 'Battalion 90' }, B50 = { bc: 'Battalion 50' }, B55 = { bc: 'Battalion 55' },
      B80 = { bc: 'Battalion 80' }, B61 = { bc: 'Battalion 61' }, B67 = { bc: 'Battalion 67' },
      B98 = { bc: 'Battalion 98' };

  BC.AGENCY = {
    name: 'Volusia County, Florida',
    center: [29.07, -81.13], zoom: 10,
    credit: 'Station locations: OpenStreetMap contributors and public station lists. Draft — not verified.',

    /* County plan, structure fire with hydrants, first alarm: the closest
       aerial goes if it is within this many minutes; otherwise another engine
       goes in its place. */
    aerialWithinMin: 10,

    /* Where a member has said who really comes, that order beats the map.
       Key = the first-due station. Everything after the list is by drive time.
       vc14: Station 14 officer, December 2026 — Engine 91 on almost everything,
       then Ladder 11 from the south. */
    runCards: { vc14: ['vc14', 'ob91', 'vc11'] },

    /* The ambulance on the first alarm. Med units float, so this is only the
       likely one: Med 151 posts at Station 14; county fire's own Med 44 and
       Med 22 cover the northwest and the southeast (Station 14 officer,
       December 2026). Anywhere else it is a Volusia County EMS unit from the
       east (110–159) or west (210–249) range. Which of those are on duty on a
       given day is not known, so one is picked from the range as a stand-in. */
    medFor: function (pin, first) {
      var west = pin[1] < -81.16, fid = first && first.id;
      if (fid === 'vc14') return { label: 'Med 151', ok: true, note: 'Usually posted at Station 14.' };
      if (fid === 'vc44' || (west && pin[0] > 29.10)) return { label: 'Med 44', ok: true, note: 'County fire, Station 44. Likely in the northwest.' };
      if (fid === 'vc22' || (!west && pin[0] < 28.93)) return { label: 'Med 22', ok: true, note: 'County fire, Station 22. Likely in the southeast.' };
      var n = west ? 210 + Math.floor(Math.random() * 40) : 110 + Math.floor(Math.random() * 50);
      if (n === 151) n = 152;
      return { label: 'Med ' + n, ok: false,
               note: 'Stand-in from the ' + (west ? 'west' : 'east') + ' range. Type the unit that is really on duty.' };
    },

    stations: [
      /* ── Volusia County Fire Rescue — Battalion 10 ── */
      S('vc11', VC, '11', 'Halifax — Holly Hill', 29.24436, -81.07142, [U('Ladder 11', 'ladder', true)], B10),
      S('vc13', VC, '13', 'Halifax — Ormond Beach', 29.32878, -81.11244, [E(13, true)], B10),
      S('vc14', VC, '14', 'North Peninsula', 29.33553, -81.06051, [E(14, true), U('Med 151', 'med', true, 'Volusia County EMS. Usually posted here; can be sent anywhere.')], B10),
      S('vc15', VC, '15', 'Fire Services Training Center', 29.14665, -81.15359, [E(15, true)], B10),
      S('vc18', VC, '18', 'Rima Ridge', 29.26569, -81.22771, [E(18, true), U('Tender 18', 'tender', false, 'Name is in ESO; not confirmed in service.')], B10),
      S('vc16', VC, '16', 'Halifax Plantation', 29.40433, -81.14484, [E(16, true)],
        { sometimes: true, note: 'County station with a Flagler County crew. Not always staffed.' }),

      /* ── Battalion 20 ── */
      S('vc12', VC, '12', 'Spruce Creek', 29.08293, -81.06646, [E(12, true), U('Tender 12', 'tender', false, 'Name is in ESO; not confirmed in service.')], B20),
      S('vc21', VC, '21', 'South Beach', 28.97947, -80.86104, [U('Ladder 21', 'ladder', true)], B20),
      S('vc22', VC, '22', 'Oak Hill', 28.87029, -80.85095,
        [E(22, true), U('Med 22', 'med', true, 'County fire transport unit.')], B20),
      S('vc23', VC, '23', 'Turnbull', 29.01865, -80.94580,
        [U('Squad 23', 'squad', true)], B20),

      /* ── Battalion 30 ── */
      S('vc32', VC, '32', 'Spring Lakes', 28.97740, -81.30103, [E(32, true)], B30),
      S('vc34', VC, '34', 'Indian Mound', 28.85589, -81.22528, [E(34, true), U('Tender 34', 'tender', false, 'Name is in ESO; not confirmed in service.')], B30),
      S('vc35', VC, '35', 'Lake Helen', 28.98501, -81.24288,
        [U('Squad 35', 'squad', true)], B30),
      S('vc36', VC, '36', 'Osteen', 28.84716, -81.16294, [E(36, true), U('Tender 36', 'tender', false, 'Name is in ESO; not confirmed in service.')], B30),

      /* ── Battalion 40 ── */
      S('vc41', VC, '41', 'DeLeon Springs', 29.11830, -81.34952,
        [E(41, true), U('Tender 41', 'tender', false, 'Name is in ESO; looks staffed.')], B40),
      S('vc42', VC, '42', 'Kepler Ridge', 29.06133, -81.26254, [U('Ladder 42', 'ladder', true), U('Tender 42', 'tender', false, 'Name is in ESO; not confirmed in service.')], B40),
      S('vc44', VC, '44', 'Pierson', 29.24264, -81.46690,
        [E(44, true), U('Med 44', 'med', true, 'County fire transport unit.')], B40),
      S('vc45', VC, '45', 'St. Johns', 29.02289, -81.35901, [E(45, true)], B40),
      S('vc46', VC, '46', 'Glenwood', 29.07228, -81.32803, [E(46, true)], B40),

      /* ── Ormond Beach ── */
      S('ob91', OB, '91', 'Ormond Beach — beachside', 29.28257, -81.03603,
        [E(91, true)], B90),
      S('ob92', OB, '92', 'Ormond Beach — Nova Rd', 29.27527, -81.08232, [E(92, false, 'Name is in ESO; not confirmed in service.')], B90),
      S('ob93', OB, '93', 'Ormond Beach — north', 29.29069, -81.06860, [U('Quint 93', 'ladder', false, 'Name is in ESO; not confirmed in service.'), E(93, false, 'Name is in ESO; not confirmed in service.')], B90),
      S('ob94', OB, '94', 'Ormond Beach — west', 29.27418, -81.14607, [E(94, false, 'Name is in ESO; not confirmed in service.'), U('Tender 94', 'tender', false, 'Name is in ESO; not confirmed in service.')], B90),

      /* ── Holly Hill ── */
      S('hh96', 'Holly Hill Fire', '96', 'Holly Hill', 29.24351, -81.03831, [E(96)]),

      /* ── Daytona Beach ── units from the city's 2026 brochure */
      S('db1', DB, '1', 'Daytona Beach — S Ridgewood Ave', 29.20406, -81.01904, [E(1), U('Rescue 1', 'rescue')],
        { bc: 'Battalion 1' }),
      S('db2', DB, '2', 'Daytona Beach — beachside', 29.20299, -80.99850, [U('Quint 2', 'ladder', false, 'Name is in ESO; not confirmed in service.')]),
      S('db3', DB, '3', 'Daytona Beach — N Halifax Ave', 29.23974, -81.02133, [E(3)]),
      S('db4', DB, '4', 'Daytona Beach — Mason Ave', 29.21070, -81.06789, [E(4)]),
      S('db5', DB, '5', 'Daytona Beach — Nova Rd', 29.21606, -81.04571, [E(5), U('Rescue 5', 'rescue')]),
      S('db6', DB, '6', 'Daytona Beach — Beville Rd', 29.16350, -81.05798,
        [E(6, false, 'From an older listing. Check against CAD.')]),
      S('db7', DB, '7', 'Daytona Beach — LPGA Blvd', 29.21514, -81.11253, [E(7), U('Rescue 7', 'rescue')],
        { bc: 'Battalion 2' }),

      /* ── Daytona Beach Shores, Ponce Inlet, South Daytona ── */
      S('dbs77', 'Daytona Beach Shores Fire', '77', 'Daytona Beach Shores', 29.16626, -80.97763,
        [U('Quint 77', 'ladder'), E(77)]),
      S('pi78', 'Ponce Inlet Fire', '78', 'Ponce Inlet', 29.09864, -80.94096, [E(78)]),
      S('sd98', SD, '98', 'South Daytona — Ridgewood Ave', 29.18152, -81.00698, [E(98)], B98),
      S('sd99', SD, '99', 'South Daytona — Brian Ave', 29.16668, -81.01111, [], B98),

      /* ── Port Orange ── */
      S('po71', PO, '71', 'Port Orange — Ridgewood Ave', 29.14072, -80.98630, [E(71)]),
      S('po72', PO, '72', 'Port Orange — Central Park Blvd', 29.09283, -80.99238, [E(72), U('Quint 72', 'ladder', false, 'Name is in ESO; not confirmed in service.')]),
      S('po73', PO, '73', 'Port Orange — City Center', 29.12531, -81.02357, [U('Ladder 73', 'ladder', false, 'Name is in ESO; not confirmed in service.')]),
      S('po74', PO, '74', 'Port Orange — Airport Rd', 29.06813, -81.03822, [E(74)]),
      S('po75', PO, '75', 'Port Orange — Town West', 29.11159, -81.05276, [E(75)]),

      /* ── New Smyrna Beach ── */
      S('ns50', NS, '50', 'New Smyrna Beach — SR 44', 29.01642, -80.93690, [E(50), U('Tower 50', 'ladder')],
        { bc: 'Battalion 50', both: true }),
      S('ns51', NS, '51', 'New Smyrna Beach — Williamson Blvd', 29.01569, -80.99513, [E(51)], B50),
      S('ns52', NS, '52', 'New Smyrna Beach — beachside', 29.02916, -80.89978, [E(52)], B50),
      S('ns53', NS, '53', 'New Smyrna Beach — Industrial Park', 29.04832, -80.93581, [E(53)], B50),

      /* ── Edgewater ── */
      S('ed55', ED, '55', 'Edgewater — Ridgewood Ave', 28.97594, -80.89725, [E(55), U('Squad 55', 'squad')], B55),
      S('ed57', ED, '57', 'Edgewater — Hibiscus Dr', 28.95398, -80.89585, [E(57), U('Tender 57', 'tender')], B55),

      /* ── DeLand ── */
      S('dl81', DL, '81', 'DeLand — Howry Ave', 29.02659, -81.30865, [E(81), U('Ladder 81', 'ladder', false, 'Name is in ESO; not confirmed in service.')],
        { bc: 'Battalion 80', both: true }),
      S('dl82', DL, '82', 'DeLand — W International Speedway Blvd', 29.05486, -81.30615, [E(82)], B80),
      S('dl83', DL, '83', 'DeLand — E Taylor Rd', 29.00054, -81.26312,
        [E(83), U('Ladder 83', 'ladder', false, 'A staffed ladder was added here in 2026. The name is a guess from ESO.')],
        { bc: 'Battalion 80', both: true }),

      /* ── Deltona ── */
      S('dt61', DT, '61', 'Deltona — Providence Blvd', 28.90630, -81.22591, [E(61)], B61),
      S('dt62', DT, '62', 'Deltona — Diamond St', 28.90014, -81.27151, [E(62), E(162)], B61),
      S('dt63', DT, '63', 'Deltona — Howland Blvd', 28.92381, -81.18938, [E(63)], B61),
      S('dt64', DT, '64', 'Deltona — Fort Smith Blvd', 28.87986, -81.17483, [E(64)], B61),
      S('dt65', DT, '65', 'Deltona — north', 28.94726, -81.23256,
        [U('Tower 65', 'ladder', false, 'Name is in ESO; not confirmed in service.'), E(165), U('Squad 65', 'squad')], B61),

      /* ── Orange City and DeBary ── */
      S('oc67', OC, '67', 'Orange City — Holly Ave', 28.95013, -81.29810, [E(67), U('Tower 67', 'ladder', false, 'Tower 67 in ESO; a public listing calls it Ladder 67.')], B67),
      S('oc68', OC, '68', 'Orange City — Harley Strickland Blvd', 28.91851, -81.29237, [E(68)], B67),
      S('deb33', 'DeBary Fire', '33', 'DeBary', 28.91174, -81.30268, [E(33), U('Tender 33', 'tender')],
        { approx: true, note: 'Position is the road, not the building.' })

      /* Left out: the old Seville station (43) is not on the county's current
         assignment list. Flagler and Seminole county units are not here. */
    ]
  };

})(window.BC = window.BC || {});
