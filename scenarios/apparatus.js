/* apparatus.js — THE APPARATUS ROSTER. Edit unit names here and nowhere else.
   ----------------------------------------------------------------------------
   Every scenario refers to a unit by its short id (E14, E91 …). The name that
   gets spoken on the radio, the type and the staffing all come from this one
   table, so renaming a unit is a single edit here and it changes every
   scenario, every script line and every inject at once.

   In scenario text, write the id in braces and it is replaced by the name:
       '{E91} is on the scene, Level One staging.'
   becomes
       'Engine 91 is on the scene, Level One staging.'

   type: engine | ladder | chief | rescue | squad
   ---------------------------------------------------------------------------- */
(function (BC) {

  BC.APPARATUS = {
    /* Station 14 — first due on these scenarios */
    E14: { label: 'Engine 14',    type: 'engine', staffing: 3,
           home: 'Station 14' },

    /* Who runs with Engine 14, from a Station 14 officer: Engine 91 on almost
       everything, then Ladder 11 from the south, and Battalion 10. */
    E91: { label: 'Engine 91',    type: 'engine', staffing: 3,
           home: 'Ormond Beach', mutualAid: true },
    L11: { label: 'Ladder 11',    type: 'ladder', staffing: 4 },
    B10: { label: 'Battalion 10', type: 'chief',  staffing: 1 },

    /* Fourth due is NOT confirmed. Engine 92 is from a public listing and is
       one of the next-closest by road. Change it here if the run card differs. */
    E92: { label: 'Engine 92',    type: 'engine', staffing: 3,
           home: 'Ormond Beach', mutualAid: true },

    /* The ambulance. Volusia County EMS; Med 151 usually posts at Station 14. */
    M151: { label: 'Med 151',     type: 'rescue', staffing: 2 }
  };

  /* The name to speak for an id. An unknown id is returned unchanged rather
     than silently becoming blank, so a typo in a scenario is visible. */
  /* BC.BIND is set per session when the response was built from the map: the
     scenario still calls its second-due engine {E91}, and the binding says who
     that is tonight. */
  BC.BIND = null;
  function nameOf(id) {
    var b = BC.BIND && BC.BIND[id];
    if (b && b.label) return b.label;
    var a = BC.APPARATUS[id];
    return a ? a.label : null;
  }
  BC.unitLabel = function (id) { return nameOf(id) || id; };

  /* Replace every {ID} in a line of radio traffic with that unit's name. */
  BC.fillUnits = function (text) {
    if (!text || text.indexOf('{') < 0) return text;
    return String(text).replace(/\{([A-Z]{1,2}\d{1,3})\}/g, function (m, id) {
      return nameOf(id) || m;
    });
  };

  /* Fill in label / type / staffing for a scenario unit that only gives an id. */
  BC.applyApparatus = function (u) {
    var a = BC.APPARATUS[u.id];
    if (!a) return u;
    if (u.label == null)    u.label = a.label;
    if (u.type == null)     u.type = a.type;
    if (u.staffing == null) u.staffing = a.staffing;
    return u;
  };

})(window.BC);
