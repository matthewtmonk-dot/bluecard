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
E12: { label: 'Engine 12',    type: 'engine', staffing: 3 },
R14: { label: 'Rescue 14',    type: 'rescue', staffing: 2 },
```

Scenario text never spells a unit name out. It writes the id in braces:

```js
{ on: 'arrive', text: '{E91} is on the scene, Level One staging on Alpha.' }
```

which is spoken as *"Engine 91 is on the scene, Level One staging on Alpha."*

The **order of arrival** is per scenario, not here — each scenario gives each
unit an `arriveSec`. As shipped: Engine 14 first due, then Engine 91, Ladder 11,
Rescue 14, Engine 12, and Battalion 10 last for the transfer of command.

> **Check this against your own run cards before you use it to grade anyone.**
> The response order above came from one conversation, not from a dispatch
> document. **Rescue 14 in particular has not been confirmed** — it is in there
> as the station-14 EMS unit, and if that is wrong, change or delete it.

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
