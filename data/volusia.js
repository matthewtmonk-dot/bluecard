/* data/volusia.js — the agency pack: where the fire stations are.

   THIS IS A DRAFT. Coordinates come from OpenStreetMap (© OpenStreetMap
   contributors, ODbL) matched against the county's published station list.
   Nobody at the department has checked it yet. Treat a drive time built on it
   as an estimate for a drill, not as a run card.

   What is NOT here, on purpose:
     • Apparatus. Only the units a Station 14 officer named are filled in.
       Every other station has an empty list, and the setup screen asks the
       instructor to type the unit once. Numbers are never guessed from the
       station number — Station 17 is the proof of why.
     • Station 17 (airport). ARFF only; it does not go on a structural response.
     • Anything at all about the airport.

   To use this trainer somewhere else, copy this file, replace the stations,
   and point index.html at your copy. Nothing else is county-specific.

   ok:true   = confirmed by a member of the department
   ok:false  = taken from a public listing or inferred; confirm before relying on it */
(function (BC) {

  function S(id, agency, num, name, lat, lon, units, note) {
    return { id: id, agency: agency, num: num, name: name, lat: lat, lon: lon,
             units: units || [], note: note || '' };
  }
  function U(label, type, ok, note) { return { label: label, type: type, ok: !!ok, note: note || '' }; }

  var VC = 'Volusia County Fire Rescue';

  BC.AGENCY = {
    name: 'Volusia County, Florida',
    center: [29.07, -81.13], zoom: 10,
    credit: 'Station locations: OpenStreetMap contributors and volusia.org. Draft — not verified.',

    /* Chiefs are listed apart from stations because where they are quartered
       has not been confirmed. With no home they keep the scenario's timing. */
    chiefs: [U('Battalion 10', 'chief', true, 'Named by Station 14. Quarters not confirmed.')],

    stations: [
      /* ── Volusia County Fire Rescue ── */
      S('vc11', VC, '11', 'Halifax — Holly Hill', 29.24436, -81.07142,
        [U('Ladder 11', 'ladder', false, 'Unit confirmed; assumed to run out of Station 11.')]),
      S('vc12', VC, '12', 'Spruce Creek', 29.08293, -81.06646,
        [U('Engine 12', 'engine', false, 'Unit confirmed; assumed to run out of Station 12.')]),
      S('vc13', VC, '13', 'Halifax — Ormond Beach', 29.32878, -81.11244),
      S('vc14', VC, '14', 'North Peninsula', 29.33553, -81.06051,
        [U('Engine 14', 'engine', true), U('Rescue 14', 'rescue', false, 'Not confirmed.')]),
      S('vc15', VC, '15', 'Fire Services Training Center', 29.14665, -81.15359, [],
        'Listed by the county as a station; may not house a response unit.'),
      S('vc16', VC, '16', 'Halifax Plantation', 29.40433, -81.14484),
      S('vc18', VC, '18', 'Rima Ridge', null, null, [],
        '500 Rodeo Rd, Ormond Beach. No map position found — set one before using it.'),
      S('vc21', VC, '21', 'South Beach', 28.97947, -80.86104),
      S('vc22', VC, '22', 'Oak Hill', 28.87029, -80.85095),
      S('vc23', VC, '23', 'Turnbull', 29.01865, -80.94580),
      S('vc32', VC, '32', 'Spring Lakes', 28.97740, -81.30103),
      S('vc34', VC, '34', 'Indian Mound', 28.85589, -81.22528),
      S('vc35', VC, '35', 'Lake Helen', 28.98501, -81.24288),
      S('vc36', VC, '36', 'Osteen', 28.84716, -81.16294),
      S('vc41', VC, '41', 'DeLeon Springs', 29.11830, -81.34952),
      S('vc42', VC, '42', 'Kepler Ridge', 29.06133, -81.26254),
      S('vc43', VC, '43', 'Seville', 29.31498, -81.49224, [],
        'On the map but not on the county\'s current station list. Confirm it is staffed.'),
      S('vc44', VC, '44', 'Pierson', 29.24264, -81.46690),
      S('vc45', VC, '45', 'St. Johns', 29.02289, -81.35901),
      S('vc46', VC, '46', 'Glenwood', 29.07228, -81.32803),

      /* ── Ormond Beach ── station numbers follow the 9x scheme Engine 91
            implies; the map source calls them Station 1, 2, 93 and 4. */
      S('ob91', 'Ormond Beach Fire', '91', 'Ormond Beach — beachside', 29.29076, -81.04441,
        [U('Engine 91', 'engine', true, 'Unit confirmed. Which Ormond Beach station it runs from is assumed.')]),
      S('ob92', 'Ormond Beach Fire', '92', 'Ormond Beach — Nova Rd', 29.27532, -81.08232),
      S('ob93', 'Ormond Beach Fire', '93', 'Ormond Beach', 29.29067, -81.06866),
      S('ob94', 'Ormond Beach Fire', '94', 'Ormond Beach — west', 29.27419, -81.14603),

      /* ── Holly Hill ── */
      S('hh1', 'Holly Hill Fire', '', 'Holly Hill', 29.24354, -81.03835),

      /* ── Daytona Beach ── the map source has five of the city's stations */
      S('db1', 'Daytona Beach Fire', '1', 'Daytona Beach', 29.20829, -81.01693),
      S('db2', 'Daytona Beach Fire', '2', 'Daytona Beach', 29.20278, -80.99856),
      S('db3', 'Daytona Beach Fire', '3', 'Daytona Beach', 29.23972, -81.02128),
      S('db4', 'Daytona Beach Fire', '4', 'Daytona Beach — Mason Ave', 29.21070, -81.06789),
      S('db5', 'Daytona Beach Fire', '5', 'Daytona Beach — Nova Rd', 29.21606, -81.04571),

      /* ── South Daytona ── */
      S('sd1', 'South Daytona Fire', '1', 'South Daytona', 29.18152, -81.00698),
      S('sd2', 'South Daytona Fire', '2', 'South Daytona', 29.16668, -81.01111),

      /* ── Port Orange ── */
      S('po1', 'Port Orange Fire', '1', 'Port Orange — Ridgewood Ave', 29.14072, -80.98630),
      S('po2', 'Port Orange Fire', '2', 'Port Orange', 29.10409, -80.98779),
      S('po3', 'Port Orange Fire', '3', 'Port Orange', 29.12531, -81.02357),
      S('po4', 'Port Orange Fire', '4', 'Port Orange', 29.06813, -81.03822),
      S('po5', 'Port Orange Fire', '', 'Port Orange — Town West', 29.11159, -81.05276),

      /* ── Ponce Inlet ── */
      S('pi1', 'Ponce Inlet Fire', '', 'Ponce Inlet', 29.09864, -80.94096),

      /* ── New Smyrna Beach ── */
      S('ns52', 'New Smyrna Beach Fire', '52', 'New Smyrna Beach', 29.03714, -80.89996),
      S('ns53', 'New Smyrna Beach Fire', '53', 'New Smyrna Beach', 29.04832, -80.93581),
      S('nsw', 'New Smyrna Beach Fire', '', 'New Smyrna Beach — Williamson Blvd', 29.01569, -80.99513),

      /* ── Edgewater ── */
      S('ed1', 'Edgewater Fire', '1', 'Edgewater', 28.97594, -80.89725),
      S('ed2', 'Edgewater Fire', '2', 'Edgewater', 28.95398, -80.89585),

      /* ── DeLand ── */
      S('dl1', 'DeLand Fire', '', 'DeLand — Howry Ave', 29.02659, -81.30865),
      S('dl2', 'DeLand Fire', '', 'DeLand — east', 29.00054, -81.26312),

      /* ── Orange City ── */
      S('oc1', 'Orange City Fire', '', 'Orange City', 28.95013, -81.29810),

      /* ── Deltona ── */
      S('dt1', 'Deltona Fire', '1', 'Deltona — Providence Blvd', 28.90630, -81.22591),
      S('dt2', 'Deltona Fire', '2', 'Deltona', 28.90123, -81.25561),
      S('dt3', 'Deltona Fire', '3', 'Deltona', 28.92381, -81.18938),
      S('dt4', 'Deltona Fire', '4', 'Deltona', 28.87986, -81.17483),
      S('dt5', 'Deltona Fire', '', 'Deltona — north', 28.94726, -81.23256)

      /* Not found in the map source: DeBary, and Daytona Beach stations 6 and 7.
         Add them here when somebody has the addresses. */
    ]
  };

})(window.BC = window.BC || {});
