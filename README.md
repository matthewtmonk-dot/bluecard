# Blue Card Command Trainer

A radio-communication drill for the first five minutes of a structure fire.
It grades **communication, not tactics** — the tactics in these exercises are
pre-decided, and what is being evaluated is whether the officer can say them
cleanly under pressure.

**There is no build step. No npm, no node_modules, no `npm start`.**
It is plain HTML, CSS and JavaScript. Double-click `index.html` and it runs.

---

## The three ways to run it

### 1. Just open it
Double-click `index.html`. Solo practice works completely offline — no server,
no internet. Good for a lieutenant doing reps on their own.

> A browser opened from a file cannot share a link with phones. For that, use
> option 2 or 3.

### 2. On the web, so anyone can scan a QR code — **recommended**
Put this folder on GitHub Pages (five minutes, below). You get a permanent
`https://` link. The proctor opens it, clicks **Run a session**, and shows the
QR code. Everyone else scans it on their own phone, from any network.

### 3. On station wifi, with no internet
```
python serve.py
```
It prints an address like `http://10.0.1.23:8099`. Everyone on the same wifi
types that in. Nothing to install — any Python 3 will do.

---

## Putting it on GitHub Pages

This is the part that was painful before. It is just file upload — you never
touch a terminal.

1. Go to <https://github.com/new>. Name the repository `bluecard`. Make it
   **Public**. Click **Create repository**.
2. On the next page click **uploading an existing file**.
3. Drag *the contents of this folder* into the browser — `index.html`, and the
   `css`, `js`, `scenarios` and `img` folders. Click **Commit changes**.
4. Go to **Settings → Pages**. Under *Source* pick **Deploy from a branch**,
   branch **main**, folder **/ (root)**. Click **Save**.
5. Wait about a minute, then reload that page. It will show your link:
   `https://YOURNAME.github.io/bluecard/`

That link is what the QR code points at. Share it with anybody.

> **A free Pages repository is public.** Anyone can read every file in it,
> including the scenario files. Real street names are fine — running a drill on
> streets the crew actually knows is the point. See *Privacy* below for the
> short list of what genuinely should not go in.

To change anything later, edit the file on GitHub (pencil icon) or drag a new
copy over the old one. There is nothing to rebuild.

---

## The pictures change with the fire

Each scenario's Alpha view has a ladder of five stills, and the app cross-fades
between them as conditions change:

| Stage | Shown when | What you see |
|---|---|---|
| `s0` | fire is out | no flame, charred opening, wet, smoke lifting |
| `s1` | light smoke / smoke under pressure | dark opening, smoke pushing, **no flame** |
| `s2` | working fire | flame showing at the opening |
| `s3` | fully involved | full fire, heavy column |
| `s4` | lost | dark, hazy, grim |

Live smoke is drawn over the top on a canvas, so it moves. The still carries the
soot and the air quality; the canvas carries the motion.

### Regenerating them

The five stages are derived from the one photograph by
[`tools/make-stages.py`](tools/make-stages.py) — it finds the flame by colour,
builds a flame-removed version, and composites the ladder from that. Needs
`pillow` and `numpy`:

```
python tools/make-stages.py
```

Swap in a different photo for a scenario and re-run it. If you add a scenario,
add an entry to `SCENARIOS` at the top of that file giving the fire locations in
normalised coordinates — the same numbers as the view's `fx` list.

**If you would rather use real photographs for each stage**, you can: drop five
images named `<base>-s0.jpg` … `<base>-s4.jpg` (plus `-sm` versions at about
780px wide) into `img/`, and the app will use them instead. Nothing else to
change.

---

## The photo library

`img/lib/` holds 65 stills carried over from the first version of this project
(`blue_card-command`), where they were stored as nine grid contact sheets and so
could not be used individually. [`tools/slice-library.py`](tools/slice-library.py)
cuts them up:

- **Four more sites** — ranch, duplex, apartments, warehouse — each with a real
  photographed condition ladder (`-front`, `-growth`, `-out`) and two side views.
  These are genuine separate photographs, not derived.
- **Nine crew views per site** — `force`, `entry`, `attack`, `search`, `found`,
  `extension`, `roof`, `rear`, `overhaul`.
- **Nine shared views** — `command`, `water`, `aerial`, `ondeck`, `scba`,
  `rehab`, `victim`, `removal`, `medical`.

The shared views are wired up now: when a crew reports something you would
actually be looking at, the picture is attached to that radio transmission in
the log, and clicking it opens it full size. A supply line established shows the
hydrant; a victim located shows the victim; on deck shows the crew staged.

The four new sites are **not scenarios yet** — the images and prompts are in
place, but each still needs its compartments, units, victims and injects written.

`public/catalog.json` in the old repo also holds 209 image-generation prompts
across those sites; it is worth keeping if you ever want to extend the library.

---

## Running a session as the instructor

Open the site, choose **Instructor**, and you get one screen of choices:

| Setting | What it does |
|---|---|
| **Radio** | *Built-in* puts a push-to-talk button on every phone, plays each transmission on every other device and keeps the recordings for replay. *Department radios* removes the button everywhere: the app runs the clock, the pictures, the air and the board, and you score by ear. |
| **Phones show** | *Simple* is the picture, the pop-up cards and the transmit button — nothing else. *Everything* is the four-panel view. |
| **Prompting** | Coach shows what to say on each card. Test shows the card without the wording. |
| **You are** | Instructor only, or instructor *and* riding a unit. Riding Battalion 10 lets you take the transfer of command yourself. |
| **Air** | Minutes of work on a cylinder, and how fast the air clock runs. |
| **Where is it** | The scenario's own street and units, or a pin on the map. |

Then the room card: the QR code, everyone who has scanned it, and a seat
menu beside each name. People can pick their own seat or you can put them in
one. Seats nobody takes are run by the computer. Click the room code in the
top bar to bring the card back at any time.

### What a firefighter's phone shows

One picture, the cards that need an answer now, and the transmit button.

- **The ride in.** Each unit rides in on its own timer: the map with its
  route, the street from above, the building from down the block, then
  pulling up. The first-due unit arrives first and everyone else is behind it.
- **A line to say.** Scripted units get the line on a card when it is due.
- **An assignment.** When Command gives a unit a job by voice, the unit
  repeats it back on the radio and then taps it — fire control, primary
  search, booster back-up then primary search, back-up line, on deck, water
  supply, quick hit, ventilation — and where. That is what moves the unit on
  your site plan. If a unit forgets, click it in your Units list and set it.
- **Air.** See below.
- **A victim.** The crew that finds one gets a card telling it to send
  priority traffic.

Tapping a card does not talk for anybody. They say it on the radio; the tap
tells your board what happened and puts a line on the timeline marked
*said on the radio*. Because the app cannot hear Command's reports, the
scoring sheet leaves those lines for you: click any line to mark it.
*Heard on the radio* in your controls is where you record the command name,
strategy, accountability location, and the rundown and CAN at the transfer.

## Air

A crew working inside (fire control or search, not an exterior job) is on an
air clock from the moment it is in position.

- **50 %** — a card tells the crew to let Command know it will need relief.
- **Ten points above the alarm** — "time to come out". Leaving now puts the
  crew outside before the alarm sounds.
- **33 %** — the low-air alarm. The instructor's unit list flashes.
- **0 %** — a Mayday is declared for that crew.

A crew that leaves goes to change cylinders and its job stops being done
until Command sends somebody else, which is the point of keeping a company on
deck. After two cylinders a crew goes to rehab instead.

Where the numbers come from, and what is only a setting:

- NFPA 1404 says a crew exits the hazard area **before** its low-air alarm
  activates. The alarm on current SCBA sounds at one third of the cylinder.
  Those two are built in.
- NFPA 1584 puts a crew in rehab after two 30-minute cylinders (or one 45- or
  60-minute cylinder), with at least 20 minutes of rest. That is the default.
- **How many minutes a cylinder lasts a working crew is not in any standard**
  — a "30-minute" cylinder does not give thirty working minutes, and studies
  show it varies a good deal between firefighters. The default of 15 minutes
  is a placeholder. Set it to your department's figure.
- The air clock runs at twice real speed by default so that air comes up
  inside a ten-minute drill. Set it to real time for a long exercise.

Check all of it against the edition your department has adopted before you
teach from it.

## The map, the stations and who responds

Choose **Drop a pin on the map** and click where the fire is. The trainer
works out the drive time from the nearest stations, puts them in order, and
names the first-, second-, third- and fourth-due units from them. The street
at the pin goes into the dispatch; the house is still the scenario's house,
not whatever is really there.

**Still a draft.** Read `data/volusia.js` before relying on it.

- **57 stations, county and cities.** Each one lists the companies that go on
  a structure fire. A unit shown in green was read from a current county
  document or named by a member. A unit shown in amber came from a public
  listing, or its radio name is in doubt: check it against CAD. Type over any
  name and this device remembers it.
- **The order is drive time, then two corrections.** Where a member has said
  who really comes (only Station 14 so far: Engine 91, then Ladder 11), that
  order wins. And if no ladder is among the first units, the closest aerial
  within ten minutes takes the last place, which is what the county's
  first-alarm plan does.
- **You can still overrule it.** Untick a station that is not coming, and use
  ▲ to move one up. Station 16 starts unticked because it is not always
  staffed.
- **Engine and ladder together.** New Smyrna Beach 50 and DeLand 81 and 83
  staff both, so both come.
- **The med unit** is a guess at who is likely: Med 151 around Station 14,
  Med 44 in the northwest, Med 22 in the southeast, and otherwise a stand-in
  number from the Volusia County EMS east or west range. Type the real one.
  You can also make it arrive five or ten minutes late.
- **The chief** is the battalion that covers the first-due station. Which
  city chief covers which city station is from public listings.
- Drive times come from a public routing service that knows nothing about
  lights and sirens, bridges being up, or your run card. **Closest by road
  is not the same as next due.**
- DeBary's position is the road, not the building.
- Station 17 is left out. Nothing about the airport is in this project.

The map tiles and drive times are fetched from OpenStreetMap, Esri and the
public OSRM server when you use them. They receive the pin's coordinates and
nothing else. With no internet the drill still runs on the scenario's own
street and units.

### Using it in another county

`data/volusia.js` is the only file that knows where anything is. Copy it,
replace the stations with your own (name, number, latitude, longitude, and
the units if you know them), and change the one `<script>` line in
`index.html` to point at your copy.

## The command board

`docs/Incident-Command-Board.pdf` is the department's Engine Company
Incident Command Board. **Print the command board** on the first screen and
on the room card opens it. It is a public file in a public repository.

## How a session runs

- The proctor clicks **Run a session**, picks a scenario, and shows the QR code.
- Everyone else scans it and picks an apparatus.
- **Any seat nobody takes is run by the computer**, so this works with four
  people, with two, or with one.
- Units arrive on their own timing. Dispatch is automatic.
- **Only Command is unscripted.** Everyone else gets their lines on screen.
- Conditions get worse on a clock. No water and the fire grows. No search and
  the victim does not make it.

### The four graded deliverables
1. Initial radio report
2. Follow-up report after the 360
3. Tactical assignments for the first three units
4. Transfer of command to the arriving chief

---

## Prompts: coach, test, or off

Top-right button, cycles between three settings. The proctor can change it
mid-exercise.

| Setting | What the officer sees | How it is scored |
|---|---|---|
| **COACH** | Board elements listed, examples, warnings | Automatically |
| **TEST** | Same controls, no hints at all | Automatically |
| **OFF** | Nothing — they command on the radio | Proctor ticks the sheet by ear |

Use **OFF** when you are running the drill on department portables. The app
still drives the scenario, the clock, the site plan and the log; it just is not
listening.

---

## Push-to-talk is optional

Hold the button to talk. When you let go, the transmission **plays out loud on
every other device by itself**, the way a radio does — you do not have to go and
press anything. Clips play one at a time in the order they were sent, so two
people keying up at once do not talk over each other. You never hear your own
transmission played back at you.

The proctor also gets a timestamped list to replay afterwards: tap any line in
the log, or **Replay all**.

On a phone the transmit bar is **pinned to the bottom of the screen on every
tab**, so you can key up while looking at the scene, the board or your
assignment — not only while the radio tab is open.

Two things worth knowing:

- Keep a transmission under about twenty seconds. Longer than that and it is
  too big for the free relay to carry; the app will tell you rather than
  dropping it silently.
- Somebody joining late gets the written transcript of what they missed, but
  not the audio from before they arrived — those lines say so. The proctor's
  device still has all of it.

If you are using real radios, ignore the button entirely. Nothing depends on it.
If a phone refuses microphone access, that person can still type.

---

## Changing the apparatus

Unit names live in **one file**: `scenarios/apparatus.js`. Change a name there
and it changes in every scenario, every scripted line, every inject and the
seat list at once.

```js
E14: { label: 'Engine 14',    type: 'engine', staffing: 3 },
E91: { label: 'Engine 91',    type: 'engine', staffing: 3, mutualAid: true },
L11: { label: 'Ladder 11',    type: 'ladder', staffing: 4 },
B10: { label: 'Battalion 10', type: 'chief',  staffing: 1 },
E92: { label: 'Engine 92',    type: 'engine', staffing: 3, mutualAid: true },
M151: { label: 'Med 151',     type: 'rescue', staffing: 2 },
```

Scenario text never spells a unit name out. It writes the id in braces:

```js
{ on: 'arrive', text: '{E91} is on the scene, Level One staging on Alpha.' }
```

which is spoken as *"Engine 91 is on the scene, Level One staging on Alpha."*

The **order of arrival** is per scenario, not here — each scenario gives each
unit an `arriveSec`. As shipped: Engine 14 first due, then Engine 91, Ladder 11,
Med 151, Engine 92, and Battalion 10 last for the transfer of command.

> **Check this against your own run cards before you use it to grade anyone.**
> Engine 91, Ladder 11 and Battalion 10 came from a Station 14 officer.
> **Engine 92 as fourth due has not been confirmed** — it is from a public
> listing and is one of the next closest by road. Med 151 usually posts at
> Station 14 but can be anywhere.

---

## Writing your own scenarios

A scenario is a plain file in `scenarios/`. Copy `singlewide.js`, rename it,
change the id, and add one line to `index.html` next to the others:

```html
<script src="scenarios/my-scenario.js?v=1"></script>
```

Everything is editable: the building, what is visible from each side, where the
fire starts, how fast it spreads, who is trapped and how long they have, which
units respond and when, their scripted lines, and the proctor's inject buttons.
The comments in `two-story-garage.js` explain each field.

**If you edit a file and nothing changes**, bump `?v=1` to `?v=2` in
`index.html` — that is the browser holding the old copy. `serve.py` already
prevents this locally.

### Adding photographs
Only the Alpha side has a photo in each scenario. Sides with no photo show the
written description instead, which works fine. To add one, drop a JPEG in `img/`
and set it on that side:

```js
B: { name: 'Bravo', label: 'Bravo / left',
     img: 'img/my-house-bravo.jpg',
     desc: 'What the officer sees from here…' }
```

Keep them around 1600px wide and under 400 KB. The `fx` array on a view places
animated fire and smoke on the photo, in fractions of the frame
(`{x: 0.69, y: 0.56, r: 0.11}` is centre-right, a bit low).

### Changing the radio vocabulary
Every dropdown in the app is built from `js/scenarios.js` — tasks, locations,
objectives, strategies, resource determinations, benchmarks. If your boards word
something differently, change it there and it changes everywhere.

---

## Before you grade anybody with this

**The nineteen-line scoring sheet in `js/scenarios.js` was built from
descriptions of the command boards, not transcribed from them.** Check it
against your own Engine Company and Battalion Chief boards before using it to
evaluate a firefighter. A confidently wrong line here gets trained into people.

Known gaps, left deliberately open rather than guessed at:

- **Building size.** The small / medium / large / mega thresholds come from the
  Blue Card course material. The app records the size the officer states and
  **does not mark it right or wrong**. Fill the thresholds in yourself if you
  want it scored.
- **"Booster back-up"** appears as a task but is not defined anywhere here.
- **Sender-first vs receiver-first** ("Command to Ladder 21" vs "Ladder 21 from
  Command"). Evidence points both ways inside the department. The app uses
  sender-first and does not score it.
- **Fast attack vs mobile command** is not modelled.
- Whether **entry points** and **water supply** are separately required
  follow-up elements here.

---

## Privacy and what not to put in it

A hosted session relays through a **free public message broker**. It is fine for
training traffic, but it is not private.

Real street names are fine, and useful — drilling on Ormond Beach streets the
crew drives every day beats a made-up address. What should stay out:

- **Nothing from the airport emergency plan, or derived from it.** That is
  Sensitive Security Information under 49 CFR 1520, and a public repository is
  the wrong place for it. None of this project touches it.
- **No pre-plan data files** — hydrant, gate or fence locations.
- **No real incident details** tied to a real household: an address where a real
  fire happened, with the real occupants and what became of them.
- **No Blue Card course text** pasted into a scenario — it is proprietary.

The three addresses that ship with it are invented, but only because they had to
be something. Swap in real streets whenever you like.

Solo practice and `serve.py` on station wifi send nothing anywhere.

---

## What is in the box

```
index.html              the whole app shell
css/style.css           all styling
js/util.js              helpers + a QR encoder (no library, works offline)
js/scenarios.js         radio vocabulary + the 19-line scoring sheet
js/engine.js            clock, fire spread, victims, the Order Model, scoring
js/ai.js                runs any apparatus nobody is sitting in
js/radio.js             push-to-talk, playback, text-to-speech
js/board.js             the 2-D site plan
js/firefx.js            animated smoke and flame over the photos
js/net.js               multiplayer (MQTT over WebSocket, no server)
js/ui.js                everything drawn during an exercise
js/app.js               lobby, seating, the action loop
scenarios/apparatus.js  THE UNIT ROSTER — change apparatus names here
scenarios/*.js          the three scenarios — edit these
img/*.jpg               fireground photographs
serve.py                local network server, no dependencies
```

### How multiplayer works, briefly
The proctor's browser is authoritative: it runs the clock and the fire, and
broadcasts state. Everyone else sends intents and renders what comes back.
There is no server to run and no account to create.

The consequence is that **the exercise lives in the proctor's browser tab**. If
they close it, the exercise ends. Keep that tab open.

---

## Troubleshooting

**A blank screen.** Almost always one missing or misnamed file. Open the
browser console (F12) and look for a red 404.

**"Could not reach the relay."** The public broker was unreachable — a station
firewall will often block it. Solo practice still works, and `serve.py` on the
station wifi still works.

**Nobody can join by QR.** If the address in the QR code starts with
`file://` or `localhost`, it only works on that one computer. Use GitHub Pages
or `serve.py`.

**Someone's phone will not record.** Browsers only allow microphone access over
`https://` or on `localhost`. GitHub Pages is https, so it works there. On
`serve.py` (plain http) push-to-talk will be refused — type, or use real radios.

## Pictures of each house

The two-story house has its own photographs: six of the front (clean, smoke
only, garage fire, extended, building lost, fire out), one each of the other
three sides at the garage-fire stage, and four ride-in pictures (aerial, three
blocks out, half a block out, pulling up).

Files are named `img/<house>-<side>-s<stage>.jpg`, with a `-sm` copy for phones,
and `img/<house>-ap0.jpg` to `-ap3.jpg` for the ride-in. To add a batch, put the
names in `tools/import-pictures.py` and run it on the folder holding the
originals; it only reads them.

Where a side has no picture for the stage the fire is at, the app shows the
written description instead. The other two houses still use pictures derived
from one photograph (`tools/make-stages.py`).

## How a session runs with one to four people

Seats fill in a fixed order as people scan the code: **Command** (first due),
then the **battalion chief**, then **second due**, then **third due**. The
instructor can move anyone from the room card. Every seat without a person is
run by the computer, so the same drill works with one trainee or a full crew.

Whoever is in charge works by voice and taps to keep the board in step:

1. **Step 1, initial radio report.** Say it, then record the command name, the
   strategy and what your own crew is doing, and tap *Initial report given*.
2. **Step 2, follow-up report.** Say it, tap the accountability side, tap
   *Follow-up given*.
3. **Your companies.** Each unit shows as it arrives. Tap it, pick the tactic
   and the place. A computer-run crew repeats the order back, goes to work and
   reports on its own: water on the fire, knocked down, fire out, all clear,
   low air. A crew with a person in it just has its phone updated.
4. **Benchmarks** come up as cards when they are reached.
5. **Transfer.** When the chief is on scene, tap *Rundown given* and *CAN
   given*. A person in the chief's seat taps *I have assumed command*; a
   computer-run chief takes it on its own.

## How the fire behaves

- Nothing changes until the first unit is on scene.
- Water on a compartment knocks it back and stops it spreading. A fire-control
  crew follows the fire to whatever is still burning.
- A fire that has been knocked right down stays down. One left at "smoke under
  pressure" comes back.
- A **quick hit** takes about forty seconds, knocks the main fire back two
  levels and holds everything for about four minutes. It does not put it out.
- **Fire pace** on the setup screen: Relaxed (the default) loses the two-story
  house about sixteen minutes after arrival if nobody does anything; Standard
  about ten.

## Air, recycle and rehab

A cylinder is 15 minutes of work by default, on a clock that runs twice as
fast. Recycle is set at 10 minutes of real time (5 in the drill) and rehab at
20 (10 in the drill). The recycle figure is an estimate, not a standard: change
`recycleMin` in `js/engine.js` if your department times it differently.

## Live radio

With the built-in radio, a transmission is heard on every other device while
the button is held, about half a second behind, at telephone quality. The
recording still arrives afterwards for the log and replay; a device that heard
it live does not play it twice, and one that could not play it live gets the
recording instead. Department-radio mode sends no audio at all.

## Knowing when a report is due

Every phone has a **Coming up** card. For whoever is in charge it counts down
to water on the fire, fire knocked down, fire control and the primary all
clear, or says why one is not coming ("nobody is on fire control yet"). When
one is reached, an *Announce it* card appears: that is the moment to say it.
A crew sees how long until it is in position and a picture of what it is doing.
The times are estimates from the state of the fire right now and move if crews
are late, pulled off or run low on air.

## Recycle and the medic unit

Whoever is in charge can tap any company and choose **Send to recycle**. The
medic unit has two jobs instead of the fire tactics: **Set up rehab** and
**Patient care**. As soon as a victim is brought out, the medic unit on scene
takes patient care on its own, whatever it was doing.

## Primary search, floor by floor

Each house is split into search areas (`searchAreas` in the scenario file; the
two-story has a second floor and a first floor). A victim belongs to one area.

- A crew sent to a floor searches that floor only. "Primary search, the
  interior" or a side sends it to a floor nobody is on yet.
- A crew that finds a victim brings that one victim out, hands over to the
  medic unit and is then outside and available. It reports that the search of
  that floor is not complete.
- The next crew sent to that floor carries on from where the search stopped.
  If the victim was found and left, that crew deals with the victim first.
- A floor is reported complete when it has been searched to the end. The
  primary all clear comes when every floor is complete.
- A crew sent to a floor that is already clear says so and is available again.

Areas hold a list of `elements`. Victims are the only kind today; the list is
there so other things a crew must deal with can be added to a floor later.

## What this trainer is for

The first five minutes, for the person in command: initial report, follow-up,
assigning the next two companies, keeping track of them, and the transfer to
the chief. It is not a tactics simulator. The tactics are a short fixed list:
fire control, primary search, on deck, quick hit, booster back-up, water
supply, roof report, ventilation, plus recycle. No divisions, no overhaul.

The drill ends on its own when the fire is under control, every floor is all
clear and the chief has command.

## Coach and Test

- **Coach** shows Command where things stand: countdowns to each benchmark,
  which floors are searched, what each company is doing and its air.
- **Test** hides all of that. Command gets the buttons to assign companies and
  the benchmark cards, and has to keep track from the radio and the board.

## What is really happening (instructor only)

The instructor screen has a table of the truth: fire control, each floor's
search (not started, in progress, interrupted, complete), each victim, water
supply, on deck, who is recycling and for how long, who is standing around
with no assignment, and who has command. Compare it with what Command says in
the rundown and the CAN.

## Roof report and ventilation

Both are timed jobs: the crew goes, does it, reports and is available. The
roof report describes the roof from the state of the attic. Ventilation makes
every search 50% faster once it is complete; that figure is a game setting,
not a standard (`stepVictims` in `js/engine.js`).
